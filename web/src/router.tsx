import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Outlet,
  redirect,
} from "@tanstack/react-router";
import type { QueryClient } from "@tanstack/react-query";
import { hasSession } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import { LoginPage } from "@/routes/LoginPage";
import { CollectionPage } from "@/routes/CollectionPage";
import { MasterDataPage } from "@/routes/MasterDataPage";
import { ReleaseEditorPage, type ReleaseSearch } from "@/routes/ReleaseEditorPage";
import { AREAS, AREA_BY_SLUG, listQuery, usageQuery } from "@/lib/masterdata";
import { itemCountQuery, releaseQuery } from "@/lib/releases";
import { parseCollectionSearch } from "@/lib/collection";
import { cardReleaseQuery, templateIdOf, templateQuery, templatesQuery, templateUsageQuery } from "@/lib/card/data";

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

// Sammlung: Suche, Ansicht, Sortierung und alle Filter stehen in der URL
// (lib/collection.ts), damit sich Ansichten als Lesezeichen speichern lassen.
const collectionRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/",
  validateSearch: parseCollectionSearch,
  component: CollectionPage,
});

// Release-Editor: /release/neu (optional ?von=<id> als Vorlage) oder /release/<id>
const releaseRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/release/$id",
  validateSearch: (s: Record<string, unknown>): ReleaseSearch => ({
    von: typeof s.von === "string" && s.von ? s.von : undefined,
  }),
  loaderDeps: ({ search }) => ({ von: search.von }),
  // Datensatz vorab laden (beim Überfahren eines Links). Fehler zeigt die Seite.
  loader: async ({ context, params, deps }) => {
    const id = params.id === "neu" ? deps.von : params.id;
    if (!id) return;
    await Promise.allSettled([
      context.queryClient.ensureQueryData(releaseQuery(id)),
      params.id !== "neu" && context.queryClient.ensureQueryData(itemCountQuery(id)),
    ]);
  },
  component: ReleaseEditorPage,
});

// Karte eines Releases (Anpassungen je Element). Lädt wie der Card Designer nach.
const releaseCardRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/release/$id/karte",
  loader: async ({ context, params }) => {
    const r = await context.queryClient.ensureQueryData(cardReleaseQuery(params.id)).catch(() => undefined);
    const tid = r ? templateIdOf(r) : "";
    if (tid) await context.queryClient.ensureQueryData(templateQuery(tid)).catch(() => undefined);
  },
  component: lazyRouteComponent(() => import("@/routes/ReleaseCardPage"), "ReleaseCardPage"),
});

// Card Designer: Konva, Schriften und pdf-lib werden erst hier geladen
const cardsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/karten",
  loader: ({ context }) =>
    Promise.allSettled([
      context.queryClient.ensureQueryData(templatesQuery),
      context.queryClient.ensureQueryData(templateUsageQuery),
    ]),
  component: lazyRouteComponent(() => import("@/routes/CardTemplatesPage"), "CardTemplatesPage"),
});

const cardTemplateRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/karten/$id",
  loader: ({ context, params }) => context.queryClient.ensureQueryData(templateQuery(params.id)).catch(() => undefined),
  component: lazyRouteComponent(() => import("@/routes/CardTemplateEditorPage"), "CardTemplateEditorPage"),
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
  appRoute.addChildren([
    collectionRoute,
    releaseRoute,
    releaseCardRoute,
    cardsRoute,
    cardTemplateRoute,
    masterDataIndexRoute,
    masterDataRoute,
  ]),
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
