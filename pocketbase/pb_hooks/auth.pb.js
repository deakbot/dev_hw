/// <reference path="../../data/dev/pb_data/types.d.ts" />
// Login nur per TOTP, Session als httpOnly-Cookie.
//
// Ablauf
//   POST /api/hw/login       { code }  → setzt Cookie hw_auth
//   POST /api/hw/logout                → löscht Cookie
//   POST /api/hw/logout-all            → macht alle Sitzungen ungültig
//   GET  /api/hw/session               → 200 wenn angemeldet, sonst 401
//
// Die PocketBase-API selbst erwartet das Token im Authorization-Header.
// Die Middleware unten übernimmt es aus dem Cookie, bevor PocketBase das
// Token auswertet (dessen Middleware hat Priorität -1020).

routerUse(new Middleware((e) => {
  if (!e.request.header.get("Authorization")) {
    try {
      const c = e.request.cookie("hw_auth");
      if (c && c.value) e.request.header.set("Authorization", c.value);
    } catch (_) {
      // kein Cookie
    }
  }
  return e.next();
}, -1021, "hwCookieAuth"));

// Admin-UI und Superuser-Login nur direkt im LAN/über NetBird
// (http://192.168.10.50:8106/_/). Anfragen über NPM/Cloudflare tragen
// Proxy-Header und werden abgewiesen. Aktiv, wenn HW_ADMIN_LAN_ONLY=1.
routerUse(new Middleware((e) => {
  if ($os.getenv("HW_ADMIN_LAN_ONLY") !== "1") return e.next();
  const path = e.request.url.path;
  const isAdmin = path === "/_" || path.indexOf("/_/") === 0 ||
    path.indexOf("/api/collections/_superusers") === 0;
  if (isAdmin) {
    const h = e.request.header;
    if (h.get("X-Forwarded-For") || h.get("CF-Connecting-IP") || h.get("X-Real-IP")) {
      throw new NotFoundError();
    }
  }
  return e.next();
}, -99998, "hwAdminLanOnly"));

routerAdd("POST", "/api/hw/login", (e) => {
  const auth = require(`${__hooks}/lib/auth.js`);
  const body = e.requestInfo().body || {};
  const r = auth.verify(e.app, String(body.code || ""));

  if (!r.ok) {
    if (r.retryAfter) e.response.header().set("Retry-After", String(r.retryAfter));
    return e.json(r.status, { message: r.message, retryAfter: r.retryAfter || 0 });
  }

  const owner = auth.loadOwner(e.app);
  const token = owner.newAuthToken();
  e.setCookie(auth.sessionCookie(token, owner.collection().authToken.duration));
  return e.json(200, { ok: true });
});

routerAdd("POST", "/api/hw/logout", (e) => {
  const auth = require(`${__hooks}/lib/auth.js`);
  e.setCookie(auth.clearCookie());
  return e.json(200, { ok: true });
});

routerAdd("POST", "/api/hw/logout-all", (e) => {
  const auth = require(`${__hooks}/lib/auth.js`);
  const owner = auth.loadOwner(e.app);
  owner.refreshTokenKey();
  e.app.save(owner);
  e.setCookie(auth.clearCookie());
  return e.json(200, { ok: true });
}, $apis.requireAuth("owner"));

routerAdd("GET", "/api/hw/session", (e) => {
  return e.json(200, { ok: true });
}, $apis.requireAuth("owner"));
