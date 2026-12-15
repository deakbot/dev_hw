import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { motion } from "motion/react";
import { CarFront, Database, LayoutTemplate, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { logout } from "@/lib/auth";

const NAV = [
  // Sammlung umfasst auch den Release-Editor (/release/…)
  { to: "/", label: "Sammlung", icon: CarFront, exact: true, also: "release" },
  { to: "/karten", label: "Card Designer", icon: LayoutTemplate, exact: false, also: undefined },
  { to: "/stammdaten", label: "Stammdaten", icon: Database, exact: false, also: undefined },
] as const;

export function AppShell() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  // Hauptbereich = erstes Pfadsegment. Nur ein Wechsel dorthin wird animiert,
  // nicht Unterseiten wie /stammdaten/kategorien → /stammdaten/serien.
  const section = useRouterState({ select: (s) => s.location.pathname.split("/")[1] ?? "" });

  async function onLogout() {
    await logout();
    queryClient.clear();
    navigate({ to: "/login", search: { redirect: undefined } });
  }

  return (
    <div className="flex min-h-full flex-col">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center gap-x-8 gap-y-2 px-6">
          <Link to="/" className="flex min-h-16 items-center gap-3">
            <span className="font-mono text-[15px] font-medium tracking-[0.12em] text-primary">HW/DB</span>
            <span className="label-caps hidden text-[13px] text-muted-foreground sm:inline">
              Sammlungsdatenbank
            </span>
          </Link>

          <nav aria-label="Hauptnavigation" className="flex grow flex-wrap">
            {NAV.map(({ to, label, icon: Icon, exact, also }) => (
              <Link
                key={to}
                to={to}
                activeOptions={{ exact, includeSearch: false }}
                data-also={also && section === also ? "" : undefined}
                className="label-caps data-also:border-primary data-also:text-foreground flex min-h-16 items-center gap-2 border-b-2 border-transparent px-4 text-sm text-muted-foreground transition-colors hover:text-foreground data-[status=active]:border-primary data-[status=active]:text-foreground"
              >
                <Icon className="size-4" aria-hidden />
                {label}
              </Link>
            ))}
          </nav>

          <Button variant="outline" size="lg" onClick={onLogout} className="text-muted-foreground">
            <LogOut aria-hidden />
            Abmelden
          </Button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1360px] flex-1 px-6 py-8">
        <motion.div
          key={section}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.15 }}
        >
          <Outlet />
        </motion.div>
      </main>
    </div>
  );
}
