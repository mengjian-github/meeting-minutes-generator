// POST /api/_site/contact — stores a visitor message in D1 (shipsite_contact_messages).
// The only backend route this site declares: no meeting content ever reaches the server.

const MAX_MESSAGE = 8000;
const BODY_LIMIT = 16384;

const json = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });

// Per-source rate limit: 5 messages per 10 minutes per IP.
const WINDOW_MS = 10 * 60 * 1000;
const WINDOW_MAX = 5;
const hits = new Map(); // worker-isolated in-memory counter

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

function isEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 254;
}

function clean(value) {
  return String(value ?? "").trim().replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "");
}

export async function handleContact(request, env) {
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

  const name = clean(body.name).slice(0, 200);
  const email = clean(body.email);
  const message = clean(body.message);
  if (!message || message.length > MAX_MESSAGE || !isEmail(email)) {
    return json(400, { error: "invalid_request" });
  }

  try {
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    await env.DB.prepare(
      "INSERT INTO shipsite_contact_messages (id, name, email, message, created_at) VALUES (?, ?, ?, ?, ?)"
    )
      .bind(id, name || "(no name)", email, message, createdAt)
      .run();
    return json(200, { ok: true, message: "Message sent." });
  } catch {
    return json(500, { error: "storage_failed" });
  }
}
