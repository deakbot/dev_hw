// Ende-zu-Ende-Test für den TOTP-Login gegen eine echte PocketBase-Instanz.
// Startet PocketBase in einem temporären Datenordner, richtet TOTP per CLI
// ein und prüft Login, Cookie, Rechte, Replay-Schutz, Sperre und Admin-Sperre.
//
// Aufruf: PB_BIN=/usr/local/bin/pocketbase node --test pocketbase/tests/auth.e2e.mjs
// Aufbau (PocketBase starten, TOTP einrichten): helpers.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startPocketBase } from "./helpers.mjs";

let pb;
let BASE;
let cli;
let freshCode;
let login;

before(async () => {
  pb = await startPocketBase({ HW_ADMIN_LAN_ONLY: "1" });
  ({ base: BASE, cli, freshCode, login } = pb);
});

after(() => pb?.stop());

test("ohne Login: Session 401, Daten gesperrt", async () => {
  assert.equal((await fetch(`${BASE}/api/hw/session`)).status, 401);
  const r = await fetch(`${BASE}/api/collections/releases/records`);
  assert.equal(r.status, 200);
  assert.equal((await r.json()).items.length, 0); // Regel filtert alles weg
  const c = await fetch(`${BASE}/api/collections/categories/records`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "X" }),
  });
  assert.equal(c.status, 400);
});

test("Login mit gültigem Code setzt httpOnly-Cookie, Daten freigegeben", async () => {
  const r = await login(await freshCode());
  assert.equal(r.status, 200);
  const setCookie = r.headers.get("set-cookie");
  assert.match(setCookie, /hw_auth=/);
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Strict/i);
  const cookie = setCookie.split(";")[0];

  assert.equal((await fetch(`${BASE}/api/hw/session`, { headers: { cookie } })).status, 200);

  const create = await fetch(`${BASE}/api/collections/categories/records`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ name: "Mainline" }),
  });
  assert.equal(create.status, 200);

  const list = await fetch(`${BASE}/api/collections/categories/records`, { headers: { cookie } });
  assert.equal((await list.json()).items.length, 1);

  // Owner-Datensatz und Auth-State bleiben unsichtbar
  assert.equal((await fetch(`${BASE}/api/collections/auth_state/records`, { headers: { cookie } })).status, 403);
});

test("derselbe Code ein zweites Mal wird abgelehnt (Replay)", async () => {
  const code = await freshCode();
  assert.equal((await login(code)).status, 200);
  const again = await login(code);
  assert.equal(again.status, 400);
  assert.match((await again.json()).message, /schon verwendet/);
});

test("logout-all macht bestehende Sitzungen ungültig", async () => {
  const r = await login(await freshCode());
  const cookie = r.headers.get("set-cookie").split(";")[0];
  assert.equal((await fetch(`${BASE}/api/hw/logout-all`, { method: "POST", headers: { cookie } })).status, 200);
  assert.equal((await fetch(`${BASE}/api/hw/session`, { headers: { cookie } })).status, 401);
});

test("Admin-UI über Proxy gesperrt, direkt erreichbar", async () => {
  assert.equal((await fetch(`${BASE}/_/`, { headers: { "X-Forwarded-For": "1.2.3.4" } })).status, 404);
  assert.equal(
    (await fetch(`${BASE}/api/collections/_superusers/auth-with-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": "1.2.3.4" },
      body: JSON.stringify({ identity: "a@b.c", password: "x" }),
    })).status,
    404,
  );
  assert.equal((await fetch(`${BASE}/_/`)).status, 200);
});

test("nach 5 Fehlversuchen greift die Sperre, auch für richtige Codes", async () => {
  let last;
  for (let i = 0; i < 5; i++) last = await login("00000000");
  assert.equal(last.status, 400);
  assert.equal((await last.json()).retryAfter, 60);
  const blocked = await login(await freshCode());
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get("retry-after")) > 0);

  cli("totp", "unlock");
  assert.equal((await login(await freshCode())).status, 200);
});
