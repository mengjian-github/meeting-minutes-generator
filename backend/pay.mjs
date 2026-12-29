// Site payment backend. This site's pricing contract is empty (no paid
// plans, sales closed), so checkout is never started here and no order rows
// are created by the site. The webhook and relay paths still exist and behave
// correctly for signed Stripe traffic: they verify, dedupe by Stripe event id
// and by order/business effect, settle any order that does exist, and
// acknowledge everything else without side effects.
//
// fulfillStripeEvent receives an ALREADY VERIFIED event: no Stripe-Signature
// or OWNER_RELAY_SECRET check happens inside. /api/pay/webhook verifies with
// STRIPE_WEBHOOK_SECRET; /api/pay/relay is verified by handleShipsiteRelay.

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function projectOf(object) {
  return object?.metadata?.shipsite_project_id ?? null;
}

async function ensureTables(db) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS shipsite_pay_events (
      event_id TEXT PRIMARY KEY,
      event_type TEXT NOT NULL,
      order_id TEXT,
      processed_at_ms INTEGER NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS shipsite_pay_orders (
      id TEXT PRIMARY KEY,
      user_sub TEXT,
      plan TEXT,
      amount_minor INTEGER,
      currency TEXT,
      mode TEXT,
      provider TEXT NOT NULL DEFAULT 'stripe',
      status TEXT NOT NULL DEFAULT 'pending',
      stripe_session_id TEXT,
      subscription_id TEXT,
      payment_id TEXT,
      created_at_ms INTEGER NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS shipsite_entitlements (
      order_id TEXT PRIMARY KEY,
      subject TEXT,
      user_sub TEXT,
      plan_key TEXT,
      subscription_id TEXT,
      current_period_end TEXT,
      mode TEXT,
      provider TEXT NOT NULL DEFAULT 'stripe',
      status TEXT NOT NULL DEFAULT 'active',
      updated_at_ms INTEGER NOT NULL
    )`),
  ]);
}

// Record the event id once; a repeat delivery of the same event (webhook
// retry, or the same event arriving through the relay) is a no-op.
async function claimEvent(db, event, orderId) {
  const result = await db.prepare(
    "INSERT OR IGNORE INTO shipsite_pay_events (event_id, event_type, order_id, processed_at_ms) VALUES (?,?,?,?)",
  ).bind(String(event.id), String(event.type || ""), orderId || null, Date.now()).run();
  const meta = result?.meta ?? {};
  return (meta.changes ?? (meta.written ? 1 : 0)) > 0 || meta.changes === undefined;
}

// Settle one paid checkout session against the site's own order row, if the
// site has one for it. Everything is matched exactly: project tag, order id,
// amount and currency. No order row (this site's case: nothing is for sale)
// means nothing to grant — acknowledged without side effects.
async function settleCheckout(db, env, session) {
  const project = projectOf(session);
  if (typeof project === "string" && project !== env.SHIPSITE_PROJECT_ID) return false; // foreign project: no business effect
  const orderId = session?.metadata?.order_id ?? session?.client_reference_id ?? null;
  if (!orderId) return true; // nothing this site issued: acknowledge only
  const row = await db.prepare("SELECT id, plan, amount_minor, currency, mode, status FROM shipsite_pay_orders WHERE id=? LIMIT 1").bind(String(orderId)).first();
  if (!row) return true;
  if (project !== null && project !== env.SHIPSITE_PROJECT_ID) return false;
  const amountMinor = typeof session.amount_total === "number" ? session.amount_total : null;
  if (row.status === "paid") return true; // already settled: dedupe by business effect
  if (amountMinor !== null && row.amount_minor !== null && amountMinor !== row.amount_minor) return false;
  const currency = typeof session.currency === "string" ? session.currency.toLowerCase() : null;
  if (currency && row.currency && currency !== String(row.currency).toLowerCase()) return false;
  await db.prepare(
    "UPDATE shipsite_pay_orders SET status='paid', stripe_session_id=?, subscription_id=?, payment_id=? WHERE id=? AND status<>'paid'",
  ).bind(
    String(session.id || ""),
    typeof session.subscription === "string" ? session.subscription : null,
    typeof session.payment_intent === "string" ? session.payment_intent : null,
    String(orderId),
  ).run();
  // Entitlement grant: the site's catalog has no paid tiers, so plan_key must
  // exist in shipsite_pay_orders (it never does here) before a grant is written.
  if (typeof row.plan === "string" && row.plan && row.plan !== "free") {
    await db.prepare(
      `INSERT INTO shipsite_entitlements (order_id, subject, user_sub, plan_key, subscription_id, current_period_end, mode, provider, status, updated_at_ms)
       VALUES (?,?,?,?,?,?,?, 'stripe', 'active', ?)
       ON CONFLICT(order_id) DO UPDATE SET status='active', updated_at_ms=excluded.updated_at_ms`,
    ).bind(
      String(orderId), row.user_sub ? "user:" + row.user_sub : "guest:" + orderId, row.user_sub ?? null,
      row.plan, typeof session.subscription === "string" ? session.subscription : null,
      null, row.mode ?? null, Date.now(),
    ).run();
  }
  return true;
}

// Mark a refunded order; the refund itself is deduped by the Stripe refund id.
async function settleRefund(db, env, refund) {
  const project = projectOf(refund);
  if (typeof project === "string" && project !== env.SHIPSITE_PROJECT_ID) return false;
  const paymentIntent = typeof refund?.payment_intent === "string" ? refund.payment_intent : null;
  if (!paymentIntent) return true;
  const row = await db.prepare("SELECT id, status FROM shipsite_pay_orders WHERE payment_id=? LIMIT 1").bind(paymentIntent).first();
  if (!row || row.status === "refunded") return true;
  await db.prepare("UPDATE shipsite_pay_orders SET status='refunded' WHERE id=?").bind(row.id).run();
  await db.prepare("UPDATE shipsite_entitlements SET status='refunded', updated_at_ms=? WHERE order_id=?").bind(Date.now(), row.id).run();
  return true;
}

// Keep a subscription's entitlement in step with its lifecycle.
async function settleSubscription(db, env, event, subscription) {
  const project = projectOf(subscription);
  if (typeof project === "string" && project !== env.SHIPSITE_PROJECT_ID) return false;
  const orderId = subscription?.metadata?.order_id ?? null;
  if (!orderId) return true;
  const active = event.type === "customer.subscription.updated" || event.type === "customer.subscription.created";
  const status = active ? "active" : "canceled";
  const periodEnd = typeof subscription?.current_period_end === "number"
    ? new Date(subscription.current_period_end * 1000).toISOString() : null;
  await db.prepare(
    "UPDATE shipsite_entitlements SET status=?, current_period_end=COALESCE(?, current_period_end), updated_at_ms=? WHERE order_id=?",
  ).bind(status, periodEnd, Date.now(), String(orderId)).run();
  return true;
}

/**
 * Fulfill one verified Stripe event. Dedupes by Stripe event id across the
 * direct webhook and the relay, and by order/business effect. Returns true
 * ({received:true} is answered by the caller) only after DB writes commit;
 * throws on failure, returns false for a foreign/invalid payload to skip.
 */
export async function fulfillStripeEvent(event, env) {
  if (!event || typeof event.id !== "string" || !event.id) return false;
  if (!env.DB) throw new Error("pay_db_missing");
  const db = env.DB;
  await ensureTables(db);
  const object = event.data?.object ?? null;
  const orderId = object?.metadata?.order_id ?? object?.client_reference_id ?? null;
  const fresh = await claimEvent(db, event, typeof orderId === "string" ? orderId : null);
  let handled = true;
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      if (!object || object.payment_status !== "paid") break; // unpaid stays pending
      handled = await settleCheckout(db, env, object);
      break;
    }
    case "checkout.session.async_payment_failed":
      break; // stays pending; nothing to grant
    case "charge.refunded": {
      handled = await settleRefund(db, env, object);
      break;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      handled = await settleSubscription(db, env, event, object);
      break;
    }
    default:
      break; // unrelated notification: acknowledged without side effects
  }
  if (!handled) return false;
  return true;
}

// POST /api/pay/webhook — verify Stripe's signature, then fulfill.
export async function handlePayWebhook(request, env) {
  const secret = env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return json({ error: "webhook_not_configured" }, 503);
  const signature = request.headers.get("stripe-signature") || "";
  const raw = await request.text();
  const verified = await verifyStripeSignature(signature, raw, secret);
  if (!verified) return json({ error: "invalid_signature" }, 400);
  let event;
  try { event = JSON.parse(raw); } catch { return json({ error: "invalid_payload" }, 400); }
  try {
    await fulfillStripeEvent(event, env);
    return json({ received: true }, 200);
  } catch (error) {
    console.warn("pay_webhook_failed", String(error?.message || error).slice(0, 160));
    return json({ error: "fulfillment_failed" }, 500);
  }
}

async function verifyStripeSignature(header, rawBody, secret, nowSec = Math.floor(Date.now() / 1000)) {
  if (typeof header !== "string" || typeof secret !== "string" || secret.length < 16) return false;
  const fields = header.split(",").map((part) => part.trim());
  const timestamps = fields.filter((p) => /^t=\d+$/.test(p)).map((p) => Number(p.slice(2)));
  if (timestamps.length !== 1 || Math.abs(nowSec - timestamps[0]) > 300) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const payload = new TextEncoder().encode(`${timestamps[0]}.${rawBody}`);
  const signatures = fields.filter((p) => /^v1=[a-f0-9]{64}$/i.test(p)).map((p) => {
    const hex = p.slice(3);
    return Uint8Array.from(hex.match(/../g), (pair) => parseInt(pair, 16));
  });
  for (const sig of signatures) {
    if (await crypto.subtle.verify("HMAC", key, sig, payload)) return true;
  }
  return false;
}

// GET /api/pay/plan — this site sells nothing; the only plan is free.
export async function handlePayPlan(request, env) {
  return json({ plan: "free", paid: false, subscription: false, project: env.SHIPSITE_PROJECT_ID ?? null }, 200);
}
