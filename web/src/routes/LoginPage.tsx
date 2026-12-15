import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { login, LoginError } from "@/lib/auth";

export function LoginPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { redirect } = useSearch({ from: "/login" });
  const inputRef = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);

  // Countdown bei Sperre
  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!code || busy || wait > 0) return;
    setBusy(true);
    setError(null);
    try {
      await login(code.replace(/\s/g, ""));
      queryClient.setQueryData(["session"], true);
      navigate({ to: redirect && redirect.startsWith("/") ? redirect : "/" });
    } catch (err) {
      const e2 = err instanceof LoginError ? err : new LoginError("Anmeldung fehlgeschlagen.", 0);
      setError(e2.message);
      if (e2.status === 429 && e2.retryAfter) setWait(e2.retryAfter);
      setCode("");
      inputRef.current?.focus();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex h-full items-center justify-center p-6">
      <form onSubmit={onSubmit} className="w-full max-w-xs border border-line bg-surface p-8">
        <div className="mb-8">
          <div className="font-mono text-sm tracking-[0.3em] text-accent">HW</div>
          <h1 className="mt-2 text-lg">Anmelden</h1>
          <p className="mt-1 text-sm text-muted">Code aus Bitwarden eingeben.</p>
        </div>
        <input
          ref={inputRef}
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/[^\d\s]/g, ""))}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={10}
          placeholder="••••••••"
          aria-label="Einmalcode"
          className="w-full border border-line bg-bg px-4 py-3 text-center font-mono text-2xl tracking-[0.4em] outline-none focus:border-accent"
        />
        {error && (
          <p className="mt-3 text-sm text-danger">
            {error}
            {wait > 0 && ` Noch ${wait} s.`}
          </p>
        )}
        <button
          type="submit"
          disabled={busy || wait > 0 || !code}
          className="mt-6 w-full bg-accent px-4 py-3 text-sm font-medium text-black transition-opacity disabled:opacity-40"
        >
          {busy ? "Prüfe …" : "Anmelden"}
        </button>
      </form>
    </div>
  );
}
