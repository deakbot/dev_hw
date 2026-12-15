import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  redirect,
} from "@tanstack/react-router";
import type { QueryClient } from "@tanstack/react-query";
import { hasSession } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import { LoginPage } from "@/routes/LoginPage";
import { CollectionPage } from "@/routes/CollectionPage";
import { PlaceholderPage } from "@/routes/PlaceholderPage";

interface RouterContext {
  queryClient: QueryClient;
}

export const sessionQuery = {
  queryKey: ["session"],
  queryFn: hasSession,
  staleTime: 60_000,
};

const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: Outlet,
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  validateSearch: (s: Record<string, unknown>): { redirect?: string } => ({
    redirect: typeof s.redirect === "string" ? s.redirect : undefined,
  }),
  component: LoginPage,
});

// Alles unterhalb braucht eine gültige Sitzung
const appRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "app",
  beforeLoad: async ({ context, location }) => {
    const ok = await context.queryClient.ensureQueryData(sessionQuery);
    if (!ok) {
      throw redirect({ to: "/login", search: { redirect: location.href } });
    }
  },
  component: AppShell,
});

export interface CollectionSearch {
  q?: string;
}

const collectionRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/",
  validateSearch: (s: Record<string, unknown>): CollectionSearch => ({
    q: typeof s.q === "string" && s.q ? s.q : undefined,
  }),
  component: CollectionPage,
});

const cardsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/karten",
  component: () => <PlaceholderPage title="Card Designer" text="Vorlagen für die Blisterkarten, Export als PNG und PDF in Originalgröße." />,
});

const masterDataRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/stammdaten",
  component: () => (
    <PlaceholderPage
      title="Stammdaten"
      text="Kategorien, Serien, Unterserien, Händler, Lackarten, Radtypen, Lagerorte und Error-Typen."
    />
  ),
});

const routeTree = rootRoute.addChildren([
  loginRoute,
  appRoute.addChildren([collectionRoute, cardsRoute, masterDataRoute]),
]);

export function makeRouter(queryClient: QueryClient) {
  return createRouter({
    routeTree,
    context: { queryClient },
    defaultPreload: "intent",
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof makeRouter>;
  }
}
