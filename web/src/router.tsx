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
import { MasterDataPage } from "@/routes/MasterDataPage";
import { AREAS, AREA_BY_SLUG, listQuery, usageQuery } from "@/lib/masterdata";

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

// /stammdaten → erster Bereich
const masterDataIndexRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/stammdaten",
  beforeLoad: () => {
    throw redirect({ to: "/stammdaten/$area", params: { area: AREAS[0].slug }, search: { id: undefined } });
  },
});

export interface MasterDataSearch {
  /** ID des bearbeiteten Eintrags oder "neu" */
  id?: string;
}

const masterDataRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/stammdaten/$area",
  validateSearch: (s: Record<string, unknown>): MasterDataSearch => ({
    id: typeof s.id === "string" && s.id ? s.id : undefined,
  }),
  beforeLoad: ({ params }) => {
    if (!AREA_BY_SLUG[params.area]) {
      throw redirect({ to: "/stammdaten/$area", params: { area: AREAS[0].slug }, search: { id: undefined } });
    }
  },
  // Liste und Nutzung vor dem Wechsel laden. Mit defaultPreload "intent"
  // beginnt das schon beim Überfahren des Menüpunkts. Der alte Inhalt bleibt
  // stehen, bis die Daten da sind, statt kurz leer zu sein.
  loaderDeps: () => ({}),
  loader: ({ context, params }) => {
    const area = AREA_BY_SLUG[params.area];
    return Promise.all([
      context.queryClient.ensureQueryData(listQuery(area)),
      context.queryClient.ensureQueryData(usageQuery(area)),
    ]);
  },
  component: MasterDataPage,
});

const routeTree = rootRoute.addChildren([
  loginRoute,
  appRoute.addChildren([collectionRoute, cardsRoute, masterDataIndexRoute, masterDataRoute]),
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
