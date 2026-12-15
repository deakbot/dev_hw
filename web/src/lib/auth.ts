// Login nur per TOTP. Das Token liegt im httpOnly-Cookie und ist für
// JavaScript unsichtbar – der Status wird deshalb beim Server erfragt.

export class LoginError extends Error {
  constructor(
    message: string,
    public status: number,
    public retryAfter = 0,
  ) {
    super(message);
  }
}

export async function hasSession(): Promise<boolean> {
  const r = await fetch("/api/hw/session", { credentials: "same-origin" });
  return r.ok;
}

export async function login(code: string): Promise<void> {
  const r = await fetch("/api/hw/login", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code }),
  });
  if (r.ok) return;
  const data = await r.json().catch(() => ({}));
  throw new LoginError(data.message || "Anmeldung fehlgeschlagen.", r.status, data.retryAfter || 0);
}

export async function logout(all = false): Promise<void> {
  await fetch(all ? "/api/hw/logout-all" : "/api/hw/logout", {
    method: "POST",
    credentials: "same-origin",
  });
}
