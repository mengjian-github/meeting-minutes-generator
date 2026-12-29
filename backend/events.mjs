// POST /api/_site/events — one row per measurement event in shipsite_events.
// The only event names the site reports; anything else is rejected, so a
// server-only checkout name can never arrive from a page.

const NAMES = new Set([
  "task_start",
  "task_complete",
  "export",
  "source_jump",
  "edit",
  "template_open",
  "sample_load",
  "page_view",
]);
const BODY_LIMIT = 4096;
const MAX_PATH = 512;
const MAX_SID = 128;

const json = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });

function clean(value, max) {
  return String(value ?? "")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "")
    .trim()
    .slice(0, max);
}

// 16 lowercase hex characters, no dashes.
const evtId = () =>
  "evt_" +
  [...crypto.getRandomValues(new Uint8Array(8))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

// Per-source rate limit: events are small but frequent; 120 per minute per IP.
const WINDOW_MS = 60 * 1000;
const WINDOW_MAX = 120;
const hits = new Map();

function rateLimited(source) {
  const now = Date.now();
  let entry = hits.get(source);
  if (!entry || now - entry.start > WINDOW_MS) {
    entry = { start: now, count: 0 };
    hits.set(source, entry);
  }
  entry.count += 1;
  if (hits.size > 5000) hits.clear();
  return entry.count > WINDOW_MAX;
}

export async function handleEvents(request, env) {
  if (request.method !== "POST") return json(405, { error: "invalid_request" });
  const source =
    request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For") || "unknown";
  if (rateLimited(source)) return json(429, { error: "rate_limited" });

  let body;
  try {
    const raw = await request.text();
    if (raw.length > BODY_LIMIT) return json(400, { error: "invalid_request" });
    body = JSON.parse(raw);
  } catch {
    return json(400, { error: "invalid_request" });
  }

  const name = clean(body.name, 64);
  if (!NAMES.has(name)) return json(400, { error: "invalid_event" });
  const path = clean(body.path, MAX_PATH);
  const sid = clean(body.sid, MAX_SID);
  const occurredAt = clean(body.occurred_at, 64) || new Date().toISOString();
  let props = {};
  if (body.props && typeof body.props === "object" && !Array.isArray(body.props)) props = body.props;
  let propsJson;
  try {
    propsJson = JSON.stringify(props).slice(0, 2048);
  } catch {
    propsJson = "{}";
  }

  try {
    await env.DB.prepare(
      "INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)",
    )
      .bind(evtId(), name, path, propsJson, occurredAt, sid)
      .run();
    return json(204);
  } catch {
    return json(500, { error: "storage_failed" });
  }
}
