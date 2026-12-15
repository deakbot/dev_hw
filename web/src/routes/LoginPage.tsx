import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { login, LoginError } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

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
      <form onSubmit={onSubmit} className="w-full max-w-xs border bg-card">
        <div className="border-b px-8 py-5">
          <span className="font-mono text-[15px] font-medium tracking-[0.12em] text-primary">HW/DB</span>
        </div>
        <div className="p-8">
          <h1 className="font-heading text-xl font-semibold">Anmelden</h1>
          <p className="mt-1 text-sm text-muted-foreground">Code aus Bitwarden eingeben.</p>

          <label htmlFor="code" className="label-caps mt-8 block text-muted-foreground">
            Einmalcode
          </label>
          <Input
            id="code"
            ref={inputRef}
            autoFocus
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/[^\d\s]/g, ""))}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={10}
            placeholder="••••••••"
            aria-invalid={error ? true : undefined}
            className="mt-2 h-14 bg-background text-center font-mono text-2xl tracking-[0.4em] md:text-2xl dark:bg-background"
          />
          {error && (
            <p role="alert" className="mt-3 text-sm text-destructive">
              {error}
              {wait > 0 && ` Noch ${wait} s.`}
            </p>
          )}
          <Button type="submit" size="lg" disabled={busy || wait > 0 || !code} className="mt-6 w-full font-semibold">
            {busy ? "Prüfe …" : "Anmelden"}
          </Button>
        </div>
      </form>
    </div>
  );
}
