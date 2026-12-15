// Gemeinsame Helfer für die Ende-zu-Ende-Tests: PocketBase in einem
// temporären Datenordner starten, TOTP per CLI einrichten, anmelden.
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
export const t = require("../pb_hooks/lib/totp.js");

const here = dirname(fileURLToPath(import.meta.url));
const PB = process.env.PB_BIN || "pocketbase";

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Startet eine frische PocketBase mit aktivem TOTP.
 * @param {Record<string,string>} env zusätzliche Umgebungsvariablen für `serve`
 */
export async function startPocketBase(env = {}) {
  const port = 18090 + Math.floor(Math.random() * 500);
  const base = `http://127.0.0.1:${port}`;
  const dir = mkdtempSync(join(tmpdir(), "hw-e2e-"));
  const common = [
    `--dir=${dir}`,
    `--hooksDir=${join(here, "../pb_hooks")}`,
    `--migrationsDir=${join(here, "../pb_migrations")}`,
    "--hooksWatch=false",
  ];
  let lastStepUsed = -1;

  // CLI-Ausgaben (cobra) landen auf stderr, deshalb beide Kanäle einsammeln
  function cli(...args) {
    const r = spawnSync(PB, [...args, ...common], { encoding: "utf8", env: { ...process.env } });
    if (r.status !== 0) throw new Error(`pocketbase ${args.join(" ")} fehlgeschlagen:\n${r.stderr}`);
    return `${r.stdout}\n${r.stderr}`;
  }

  // Migrationen anwenden (legt Collections und auth_state an)
  cli("migrate", "up");
  const out = cli("totp", "init");
  const secret = out.match(/secret=([A-Z2-7]+)/)[1];
  const s = t.step(Date.now() / 1000, 30);
  cli("totp", "activate", t.hotp(t.base32Decode(secret), s, 8));
  lastStepUsed = s;

  // Code für den nächsten noch nicht benutzten Zeitschritt
  async function freshCode() {
    for (;;) {
      // erlaubt sind der aktuelle Schritt und je einer davor/danach
      const now = t.step(Date.now() / 1000, 30);
      for (let st = now - 1; st <= now + 1; st++) {
        if (st > lastStepUsed) {
          lastStepUsed = st;
          return t.hotp(t.base32Decode(secret), st, 8);
        }
      }
      await sleep(1000);
    }
  }

  async function login(code, headers = {}) {
    return fetch(`${base}/api/hw/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify({ code }),
    });
  }

  /** Anmelden und das Session-Cookie zurückgeben */
  async function session() {
    const r = await login(await freshCode());
    if (r.status !== 200) throw new Error(`Login fehlgeschlagen: ${r.status}`);
    return r.headers.get("set-cookie").split(";")[0];
  }

  const server = spawn(PB, ["serve", `--http=127.0.0.1:${port}`, ...common], {
    env: { ...process.env, ...env },
    stdio: "ignore",
  });

  function stop() {
    server.kill();
    rmSync(dir, { recursive: true, force: true });
  }

  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(`${base}/api/health`);
      if (r.ok) return { base, cli, freshCode, login, session, stop };
    } catch {}
    await sleep(200);
  }
  stop();
  throw new Error("PocketBase startet nicht");
}
