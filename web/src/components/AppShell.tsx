import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { motion } from "motion/react";
import { CarFront, LayoutTemplate, Database, LogOut } from "lucide-react";
import { logout } from "@/lib/auth";
import { cn } from "@/lib/utils";

const NAV = [
  { to: "/", label: "Sammlung", icon: CarFront },
  { to: "/karten", label: "Card Designer", icon: LayoutTemplate },
  { to: "/stammdaten", label: "Stammdaten", icon: Database },
] as const;

export function AppShell() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  async function onLogout() {
    await logout();
    queryClient.clear();
    navigate({ to: "/login", search: { redirect: undefined } });
  }

  return (
    <div className="flex h-full">
      <aside className="flex w-56 shrink-0 flex-col border-r border-line bg-surface">
        <div className="flex h-14 items-center border-b border-line px-5">
          <span className="font-mono text-sm tracking-[0.3em] text-accent">HW</span>
          <span className="ml-3 text-sm text-muted">Sammlung</span>
        </div>
        <nav className="flex flex-1 flex-col py-3">
          {NAV.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              className={cn(
                "flex items-center gap-3 border-l-2 border-transparent px-5 py-2.5 text-sm text-muted transition-colors hover:bg-surface-2 hover:text-fg",
                pathname === to && "border-accent bg-surface-2 text-fg",
              )}
            >
              <Icon className="size-4" />
              {label}
            </Link>
          ))}
        </nav>
        <button
          onClick={onLogout}
          className="flex items-center gap-3 border-t border-line px-5 py-3 text-sm text-muted hover:bg-surface-2 hover:text-fg"
        >
          <LogOut className="size-4" />
          Abmelden
        </button>
      </aside>
      <main className="min-w-0 flex-1 overflow-y-auto">
        <motion.div
          key={pathname}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.15 }}
          className="p-8"
        >
          <Outlet />
        </motion.div>
      </main>
    </div>
  );
}
