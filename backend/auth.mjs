// Site fallback auth handlers, served only when the unified broker module
// (lib/shipsite-auth.mjs) returns null — i.e. when the broker pair is not
// bound to this site. Sessions live in the same shipsite_sessions table the
// broker module reads and writes, so an existing session stays valid whether
// it was created by the broker or by this handler set.
//
// This site offers Google sign-in only through the platform's unified broker.
// No direct OAuth flow exists here and none may be added: without a bound
// broker (and its credentials) sign-in is simply unavailable, and a failed
// broker callback never creates a session (the broker module owns that path).

const SESSION_COOKIE = "shipsite_session";
const HINT_COOKIE = "shipsite_session_hint";
const encoder = new TextEncoder();

function json(body, status = 200, extraHeaders) {
  const headers = new Headers({ "Content-Type": "application/json", "Cache-Control": "no-store" });
  if (extraHeaders) for (const [k, v] of extraHeaders.entries()) { if (k.toLowerCase() !== "cache-control") headers.append(k, v); }
  return new Response(JSON.stringify(body), { status, headers });
}

function wantsJson(request) {
  const accept = request.headers.get("accept") || "";
  return !accept.includes("text/html");
}

function cookieValues(request, name) {
  const header = request.headers.get("cookie") || "";
  return header.split(";").map((part) => part.trim()).filter(Boolean)
    .filter((part) => part.startsWith(name + "="))
    .map((part) => decodeURIComponent(part.slice(name.length + 1)));
}

function clearingCookie(name) {
  return `${name}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// GET /api/auth/me — {"signedIn":true,"user":{email,name,picture},"plan","subscription"}
// or 401 {"signedIn":false} when there is no unexpired session row.
export async function handleAuthMe(request, env) {
  const token = cookieValues(request, SESSION_COOKIE)[0] || "";
  if (!token || !env.DB) return json({ signedIn: false }, 401);
  try {
    const tokenHash = await sha256Hex(token);
    const row = await env.DB.prepare(
      "SELECT user_sub, user_email, expires_at FROM shipsite_sessions WHERE token_hash=? LIMIT 1",
    ).bind(tokenHash).first();
    if (!row) return json({ signedIn: false }, 401);
    const rawExp = row.expires_at;
    let expMs = typeof rawExp === "number" ? rawExp : Date.parse(String(rawExp || ""));
    if (typeof rawExp === "number" && expMs < 1e12) expMs *= 1000;
    if (!Number.isFinite(expMs) || expMs <= Date.now()) return json({ signedIn: false }, 401);
    // This site sells nothing: every signed-in visitor is on the free plan.
    return json({
      signedIn: true,
      user: { email: row.user_email ?? null, name: null, picture: null },
      plan: "free",
      subscription: false,
    }, 200);
  } catch {
    return json({ signedIn: false }, 401);
  }
}

// GET/POST /api/auth/logout — delete the session row, clear the cookies,
// 303 to / for browser navigation, JSON for fetch.
export async function handleAuthLogout(request, env) {
  const token = cookieValues(request, SESSION_COOKIE)[0] || "";
  if (token && env.DB) {
    try {
      const tokenHash = await sha256Hex(token);
      await env.DB.prepare("DELETE FROM shipsite_sessions WHERE token_hash=?").bind(tokenHash).run();
    } catch { /* best-effort cleanup */ }
  }
  const headers = new Headers({ "Cache-Control": "no-store" });
  headers.append("Set-Cookie", clearingCookie(SESSION_COOKIE));
  headers.append("Set-Cookie", clearingCookie(HINT_COOKIE));
  if (wantsJson(request)) return json({ ok: true }, 200, headers);
  headers.set("Location", new URL(request.url).origin + "/");
  return new Response(null, { status: 303, headers });
}

function signInUnavailable(request) {
  // No broker bound and no direct flow exists on this site.
  if (wantsJson(request)) return json({ error: "sign_in_unavailable", sign_in_ready: false }, 409);
  return Response.redirect(new URL(request.url).origin + "/?sign_in=unavailable", 302);
}

// GET /api/auth/config — what the page's sign-in button needs.
export async function handleAuthConfig(request, env) {
  if (wantsJson(request)) return json({ sign_in_ready: false, provider: null }, 200);
  return signInUnavailable(request);
}

// GET /api/auth/google/start — only the bound broker serves this; unbound, it
// is not a dead link but an explicit "sign-in unavailable on this site".
export async function handleAuthStart(request) {
  return signInUnavailable(request);
}

// GET /api/auth/google/callback — a failed or unbound callback must never
// create a session; without the broker there is nothing to exchange.
export async function handleAuthCallback(request) {
  return signInUnavailable(request);
}
