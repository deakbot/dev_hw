// Sammlung: Suchparameter in der URL, daraus der PocketBase-Filter, Sortierung
// und Abfragen für Galerie und Tabelle. Filter laut docs/feldkatalog.md Kap. 7.
//
// Exemplar-Filter (Verpackung, Error, Error-Typ, Lagerort, Kaufdatum, Preis)
// laufen über die Rückverknüpfung items_via_release. Alle ?-Bedingungen darauf
// treffen in PocketBase dasselbe Exemplar: „lose + Error + Box 1“ heißt also
// „ein Exemplar, das lose, Error und in Box 1 ist“.
// Zählungen (Duplikate, ohne Error, mit/ohne Foto) kommen aus der View
// release_stats (pocketbase/pb_migrations/1797500000_release_stats.js).

import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import type { RecordModel } from "pocketbase";
import { pb, type Status } from "@/lib/pb";
import type { ReleaseRecord } from "@/lib/releases";

// ---------------------------------------------------------------------------
// Suchparameter (URL)
// ---------------------------------------------------------------------------

export const SORTS = [
  { value: "jahr", label: "Jahr, neueste zuerst", sort: "-year,series_no,name" },
  { value: "jahr_auf", label: "Jahr, älteste zuerst", sort: "year,series_no,name" },
  { value: "name", label: "Modell A–Z", sort: "name,-year" },
  { value: "nr", label: "Kollektionsnr.", sort: "-year,collector_no,name" },
  { value: "neu", label: "Zuletzt angelegt", sort: "-created" },
] as const;

export type SortKey = (typeof SORTS)[number]["value"];

export interface CollectionSearch {
  q?: string;
  ansicht?: "tabelle";
  sort?: SortKey;
  // Einordnung
  kat?: string;
  serie?: string;
  userie?: string;
  lizenz?: string;
  marke?: string;
  packung?: string;
  // Release
  von?: number;
  bis?: number;
  /** Status, kommagetrennt: "th,sth" */
  status?: string;
  karte?: string;
  lack?: string;
  rad?: string;
  rr?: "ja" | "nein";
  land?: string;
  // Exemplare
  exemplare?: "ohne" | "eins" | "mehrere";
  verpackung?: "verpackt" | "lose";
  error?: "ja" | "nein";
  errortyp?: string;
  foto?: "mit" | "ohne";
  ort?: string;
  kauf_von?: string;
  kauf_bis?: string;
  preis_von?: number;
  preis_bis?: number;
}

/** Schlüssel, die eine Filterbedingung sind (nicht Suche, Ansicht, Sortierung) */
export type FilterKey = Exclude<keyof CollectionSearch, "q" | "ansicht" | "sort">;

const STR_KEYS = [
  "kat", "serie", "userie", "lizenz", "marke", "packung", "karte", "lack", "rad", "land", "errortyp", "ort",
] as const;
const NUM_KEYS = ["von", "bis", "preis_von", "preis_bis"] as const;
const DATE_KEYS = ["kauf_von", "kauf_bis"] as const;
const ENUMS = {
  rr: ["ja", "nein"],
  exemplare: ["ohne", "eins", "mehrere"],
  verpackung: ["verpackt", "lose"],
  error: ["ja", "nein"],
  foto: ["mit", "ohne"],
} as const;
const STATUSES: Status[] = ["normal", "th", "sth", "chase", "limited"];

/** URL → geprüfte Suchparameter. Unbekanntes und Ungültiges fällt weg. */
export function parseCollectionSearch(s: Record<string, unknown>): CollectionSearch {
  const out: CollectionSearch = {};
  const text = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");

  const q = text(s.q);
  if (q) out.q = q;
  if (s.ansicht === "tabelle") out.ansicht = "tabelle";
  if (SORTS.some((x) => x.value === s.sort)) out.sort = s.sort as SortKey;

  for (const k of STR_KEYS) {
    const v = text(s[k]);
    // IDs von PocketBase: 15 Zeichen a–z0–9. Land ist freier Text.
    if (v && (k === "land" || /^[a-z0-9]{1,30}$/.test(v))) out[k] = v;
  }
  for (const k of NUM_KEYS) {
    const v = typeof s[k] === "number" ? s[k] : Number(text(s[k]));
    if (text(s[k]) !== "" && Number.isFinite(v) && v >= 0) out[k] = v as number;
  }
  for (const k of DATE_KEYS) {
    const v = text(s[k]);
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) out[k] = v;
  }
  for (const [k, values] of Object.entries(ENUMS)) {
    const v = text(s[k]);
    if ((values as readonly string[]).includes(v)) (out as Record<string, string>)[k] = v;
  }
  const status = text(s.status)
    .split(",")
    .filter((x): x is Status => STATUSES.includes(x as Status));
  if (status.length) out.status = [...new Set(status)].join(",");
  return out;
}

/** Leere Werte entfernen, damit die URL kurz bleibt */
export function cleanSearch(s: CollectionSearch): CollectionSearch {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(s)) if (v !== undefined && v !== "" && v !== null) out[k] = v;
  return out as CollectionSearch;
}

export function statusList(s: CollectionSearch): Status[] {
  return s.status ? (s.status.split(",") as Status[]) : [];
}

/** Anzahl gesetzter Filter (ohne Suchbegriff) */
export function activeFilterCount(s: CollectionSearch): number {
  return Object.keys(s).filter((k) => k !== "q" && k !== "ansicht" && k !== "sort").length;
}

// Zuletzt gezeigte Sammlung, damit „Zurück zur Sammlung“ im Editor die
// Filter behält.
let lastSearch: CollectionSearch = {};
export const rememberCollectionSearch = (s: CollectionSearch) => {
  lastSearch = s;
};
export const lastCollectionSearch = (): CollectionSearch => lastSearch;

// ---------------------------------------------------------------------------
// Filter für PocketBase
// ---------------------------------------------------------------------------

/** Felder der Live-Suche */
const SEARCH_FIELDS = [
  "name", "toy_number", "body_color", "tampo", "notes", "tags",
  "series.name", "subseries.name", "category.name", "brand.name", "licensor.name",
];

const STATS = "release_stats_via_release";
const ITEMS = "items_via_release";

/**
 * Suchparameter → PocketBase-Filter für releases. Mit prefix "release." gilt
 * derselbe Filter für items (Exemplare der gefundenen Releases zählen).
 */
export function buildFilter(s: CollectionSearch, prefix = ""): string {
  const parts: string[] = [];
  const f = (field: string) => prefix + field;
  const add = (expr: string, params: Record<string, unknown> = {}) => parts.push(pb.filter(expr, params));

  if (s.q) add(`(${SEARCH_FIELDS.map((x) => `${f(x)} ~ {:q}`).join(" || ")})`, { q: s.q });

  // Einordnung und Release-Felder
  const eq: [keyof CollectionSearch, string][] = [
    ["kat", "category"], ["serie", "series"], ["userie", "subseries"], ["lizenz", "licensor"], ["marke", "brand"],
    ["packung", "pack_type"], ["karte", "card_type"], ["lack", "paint_type"], ["rad", "wheel_type"],
  ];
  for (const [key, field] of eq) if (s[key]) add(`${f(field)} = {:v}`, { v: s[key] });
  if (s.von) add(`${f("year")} >= {:v}`, { v: s.von });
  if (s.bis) add(`${f("year")} <= {:v}`, { v: s.bis });
  const status = statusList(s);
  if (status.length) add(`(${status.map((_, i) => `${f("status")} = {:s${i}}`).join(" || ")})`, Object.fromEntries(status.map((v, i) => [`s${i}`, v])));
  if (s.rr) add(`${f("real_riders")} = {:v}`, { v: s.rr === "ja" });
  if (s.land) add(`${f("country")} ~ {:v}`, { v: s.land });

  // Zählungen aus der View
  if (s.exemplare === "ohne") add(`${f(STATS)}.items ?= 0`);
  if (s.exemplare === "eins") add(`${f(STATS)}.items ?= 1`);
  if (s.exemplare === "mehrere") add(`${f(STATS)}.items ?> 1`);
  if (s.error === "nein") add(`${f(STATS)}.errors ?= 0`);
  if (s.foto === "mit") add(`${f(STATS)}.photos ?> 0`);
  if (s.foto === "ohne") add(`${f(STATS)}.photos ?= 0`);

  // Exemplar-Felder: alle Bedingungen treffen dasselbe Exemplar
  const it = (x: string) => `${f(ITEMS)}.${x}`;
  if (s.verpackung === "verpackt") add(`${it("packaging")} ?!= "loose" && ${it("packaging")} ?!= ""`);
  if (s.verpackung === "lose") add(`${it("packaging")} ?= "loose"`);
  if (s.error === "ja") add(`${it("is_error")} ?= true`);
  if (s.errortyp) add(`${it("error_types")}.id ?= {:v}`, { v: s.errortyp });
  if (s.ort) add(`${it("location")} ?= {:v}`, { v: s.ort });
  if (s.kauf_von) add(`${it("purchase_date")} ?>= {:v}`, { v: `${s.kauf_von} 00:00:00.000Z` });
  if (s.kauf_bis) add(`${it("purchase_date")} ?<= {:v} && ${it("purchase_date")} ?!= ""`, { v: `${s.kauf_bis} 23:59:59.999Z` });
  if (s.preis_von) add(`${it("price")} ?>= {:v}`, { v: s.preis_von });
  if (s.preis_bis) add(`${it("price")} ?<= {:v} && ${it("price")} ?> 0`, { v: s.preis_bis });

  return parts.join(" && ");
}

// ---------------------------------------------------------------------------
// Abfragen
// ---------------------------------------------------------------------------

export type StatsRecord = RecordModel & {
  items: number;
  errors: number;
  packed: number;
  loose: number;
  photos: number;
  cover: string;
  cover_file: string;
  locations: string;
};

type Expanded = RecordModel & { name: string; logo?: string; color?: string };

export type CollectionRelease = ReleaseRecord & {
  expand?: {
    category?: Expanded;
    series?: Expanded;
    subseries?: Expanded;
    brand?: Expanded;
    release_stats_via_release?: StatsRecord[];
  };
};

export const PAGE_SIZE = 60;

const LIST_FIELDS = [
  "id", "collectionId", "collectionName", "name", "year", "toy_number", "collector_no", "collector_total",
  "series_no", "series_total", "status", "card_preview", "category", "series", "subseries", "brand",
  "expand.category.id", "expand.category.collectionId", "expand.category.collectionName",
  "expand.category.name", "expand.category.logo", "expand.category.color",
  "expand.series.id", "expand.series.name", "expand.subseries.id", "expand.subseries.name",
  "expand.brand.id", "expand.brand.name",
  `expand.${STATS}`,
].join(",");

export const sortOf = (s: CollectionSearch) => (SORTS.find((x) => x.value === s.sort) ?? SORTS[0]).sort;

/** Releases seitenweise (Galerie und Tabelle teilen sich den Cache) */
export const collectionQuery = (s: CollectionSearch) => {
  const filter = buildFilter(s);
  const sort = sortOf(s);
  return infiniteQueryOptions({
    queryKey: ["releases", "collection", filter, sort],
    queryFn: ({ pageParam }) =>
      pb.collection("releases").getList<CollectionRelease>(pageParam, PAGE_SIZE, {
        filter,
        sort,
        expand: `category,series,subseries,brand,${STATS}`,
        fields: LIST_FIELDS,
      }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
    staleTime: 10_000,
  });
};

/** Anzahl der Exemplare aller gefundenen Releases */
export const collectionItemCountQuery = (s: CollectionSearch) => {
  const filter = buildFilter(s, "release.");
  return queryOptions({
    queryKey: ["releases", "itemCount", filter],
    queryFn: async () => (await pb.collection("items").getList(1, 1, { filter, fields: "id" })).totalItems,
    staleTime: 10_000,
  });
};

export function statsOf(r: CollectionRelease): StatsRecord | undefined {
  return r.expand?.release_stats_via_release?.[0];
}

/** URL des Titelfotos (Vorderseite bevorzugt) oder "" */
export function coverUrl(stats: StatsRecord | undefined, token: string | undefined, thumb: string): string {
  if (!stats?.cover || !stats.cover_file || !token) return "";
  return pb.files.getURL({ id: stats.cover, collectionName: "item_photos", collectionId: "item_photos" }, stats.cover_file, {
    token,
    thumb,
  });
}

/** „5/10“, „5“ oder "" */
export function fraction(no: number, total: number): string {
  if (!no) return "";
  return total ? `${no}/${total}` : String(no);
}
