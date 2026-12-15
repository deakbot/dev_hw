// Ende-zu-Ende-Test für den TOTP-Login gegen eine echte PocketBase-Instanz.
// Startet PocketBase in einem temporären Datenordner, richtet TOTP per CLI
// ein und prüft Login, Cookie, Rechte, Replay-Schutz, Sperre und Admin-Sperre.
//
// Aufruf: PB_BIN=/usr/local/bin/pocketbase node --test pocketbase/tests/auth.e2e.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const t = require("../pb_hooks/lib/totp.js");

const here = dirname(fileURLToPath(import.meta.url));
const PB = process.env.PB_BIN || "pocketbase";
const PORT = 18090 + Math.floor(Math.random() * 500);
const BASE = `http://127.0.0.1:${PORT}`;
const dir = mkdtempSync(join(tmpdir(), "hw-e2e-"));
const common = [
  `--dir=${dir}`,
  `--hooksDir=${join(here, "../pb_hooks")}`,
  `--migrationsDir=${join(here, "../pb_migrations")}`,
  "--hooksWatch=false",
];
let server;
let secret;
let lastStepUsed = -1;

// CLI-Ausgaben (cobra) landen auf stderr, deshalb beide Kanäle einsammeln
function cli(...args) {
  const r = spawnSync(PB, [...args, ...common], { encoding: "utf8", env: { ...process.env } });
  if (r.status !== 0) throw new Error(`pocketbase ${args.join(" ")} fehlgeschlagen:\n${r.stderr}`);
  return `${r.stdout}\n${r.stderr}`;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Code für den nächsten noch nicht benutzten Zeitschritt
async function freshCode() {
  for (;;) {
    // erlaubt sind der aktuelle Schritt und je einer davor/danach
    const now = t.step(Date.now() / 1000, 30);
    for (let s = now - 1; s <= now + 1; s++) {
      if (s > lastStepUsed) {
        lastStepUsed = s;
        return t.hotp(t.base32Decode(secret), s, 8);
      }
    }
    await sleep(1000);
  }
}

async function login(code, headers = {}) {
  return fetch(`${BASE}/api/hw/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify({ code }),
  });
}

before(async () => {
  // Migrationen anwenden (legt Collections und auth_state an)
  cli("migrate", "up");
  const out = cli("totp", "init");
  secret = out.match(/secret=([A-Z2-7]+)/)[1];
  const s = t.step(Date.now() / 1000, 30);
  cli("totp", "activate", t.hotp(t.base32Decode(secret), s, 8));
  lastStepUsed = s;

  server = spawn(PB, ["serve", `--http=127.0.0.1:${PORT}`, ...common], {
    env: { ...process.env, HW_ADMIN_LAN_ONLY: "1" },
    stdio: "ignore",
  });
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(`${BASE}/api/health`);
      if (r.ok) return;
    } catch {}
    await sleep(200);
  }
  throw new Error("PocketBase startet nicht");
});

after(() => {
  server?.kill();
  rmSync(dir, { recursive: true, force: true });
});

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
