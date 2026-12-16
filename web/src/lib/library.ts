// Sammlung: Suchparameter in der URL, daraus der PocketBase-Filter, Sortierung
// und Abfragen für Galerie und Tabelle. Filter laut docs/feldkatalog.md Kap. 7.
//
// Exemplar-Filter (Verpackung, Error, Error-Typ, Kaufdatum, Preis)
// laufen über die Rückverknüpfung items_via_release. Alle ?-Bedingungen darauf
// treffen in PocketBase dasselbe Exemplar: „lose + Error“ heißt also
// „ein loses Error-Exemplar“.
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
  { value: "jahr", label: "Jahr, neueste zuerst", sort: "-year,collection_no,name" },
  { value: "jahr_auf", label: "Jahr, älteste zuerst", sort: "year,collection_no,name" },
  { value: "name", label: "Modell A–Z", sort: "name,-year" },
  { value: "nr", label: "Jahresnr.", sort: "-year,year_no,name" },
  { value: "neu", label: "Zuletzt angelegt", sort: "-created" },
] as const;

export type SortKey = (typeof SORTS)[number]["value"];

export interface LibrarySearch {
  q?: string;
  ansicht?: "tabelle";
  sort?: SortKey;
  // Einordnung
  kat?: string;
  kollektion?: string;
  serie?: string;
  userie?: string;
  packung?: string;
  // Release
  von?: number;
  bis?: number;
  /** Status, kommagetrennt: "th,sth" */
  status?: string;
  karte?: string;
  rr?: "ja" | "nein";
  land?: string;
  // Exemplare
  exemplare?: "ohne" | "eins" | "mehrere";
  verpackung?: "verpackt" | "lose";
  error?: "ja" | "nein";
  errortyp?: string;
  foto?: "mit" | "ohne";
  kauf_von?: string;
  kauf_bis?: string;
  preis_von?: number;
  preis_bis?: number;
}

/** Schlüssel, die eine Filterbedingung sind (nicht Suche, Ansicht, Sortierung) */
export type FilterKey = Exclude<keyof LibrarySearch, "q" | "ansicht" | "sort">;

const STR_KEYS = [
  "kat", "kollektion", "serie", "userie", "packung", "karte", "land", "errortyp",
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
export function parseLibrarySearch(s: Record<string, unknown>): LibrarySearch {
  const out: LibrarySearch = {};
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
export function cleanSearch(s: LibrarySearch): LibrarySearch {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(s)) if (v !== undefined && v !== "" && v !== null) out[k] = v;
  return out as LibrarySearch;
}

export function statusList(s: LibrarySearch): Status[] {
  return s.status ? (s.status.split(",") as Status[]) : [];
}

/** Anzahl gesetzter Filter (ohne Suchbegriff) */
export function activeFilterCount(s: LibrarySearch): number {
  return Object.keys(s).filter((k) => k !== "q" && k !== "ansicht" && k !== "sort").length;
}

// Zuletzt gezeigte Sammlung, damit „Zurück zur Sammlung“ im Editor die
// Filter behält.
let lastSearch: LibrarySearch = {};
export const rememberLibrarySearch = (s: LibrarySearch) => {
  lastSearch = s;
};
export const lastLibrarySearch = (): LibrarySearch => lastSearch;

// ---------------------------------------------------------------------------
// Filter für PocketBase
// ---------------------------------------------------------------------------

/** Felder der Live-Suche */
const SEARCH_FIELDS = [
  "name", "toy_number", "body_color", "tampo", "notes", "tags",
  "collection.name", "series.name", "category.name", "subseries.name",
];

const STATS = "release_stats_via_release";
const ITEMS = "items_via_release";

/**
 * Suchparameter → PocketBase-Filter für releases. Mit prefix "release." gilt
 * derselbe Filter für items (Exemplare der gefundenen Releases zählen).
 */
export function buildFilter(s: LibrarySearch, prefix = ""): string {
  const parts: string[] = [];
  const f = (field: string) => prefix + field;
  const add = (expr: string, params: Record<string, unknown> = {}) => parts.push(pb.filter(expr, params));

  if (s.q) add(`(${SEARCH_FIELDS.map((x) => `${f(x)} ~ {:q}`).join(" || ")})`, { q: s.q });

  // Einordnung und Release-Felder
  const eq: [keyof LibrarySearch, string][] = [
    ["kat", "category"], ["kollektion", "collection"], ["serie", "series"], ["userie", "subseries"],
    ["packung", "pack_type"], ["karte", "card_type"],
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
};

type Expanded = RecordModel & { name: string; logo?: string; color?: string };

export type LibraryRelease = ReleaseRecord & {
  expand?: {
    category?: Expanded;
    collection?: Expanded;
    series?: Expanded;
    release_stats_via_release?: StatsRecord[];
  };
};

export const PAGE_SIZE = 60;

const LIST_FIELDS = [
  "id", "collectionId", "collectionName", "name", "year", "toy_number", "year_no", "year_total",
  "collection_no", "collection_total", "status", "card_preview", "category", "collection", "series",
  "expand.category.id", "expand.category.collectionId", "expand.category.collectionName",
  "expand.category.name", "expand.category.logo", "expand.category.color",
  "expand.collection.id", "expand.collection.name", "expand.series.id", "expand.series.name",
  `expand.${STATS}`,
].join(",");

export const sortOf = (s: LibrarySearch) => (SORTS.find((x) => x.value === s.sort) ?? SORTS[0]).sort;

/** Releases seitenweise (Galerie und Tabelle teilen sich den Cache) */
export const libraryQuery = (s: LibrarySearch) => {
  const filter = buildFilter(s);
  const sort = sortOf(s);
  return infiniteQueryOptions({
    queryKey: ["releases", "library", filter, sort],
    queryFn: ({ pageParam }) =>
      pb.collection("releases").getList<LibraryRelease>(pageParam, PAGE_SIZE, {
        filter,
        sort,
        expand: `category,collection,series,${STATS}`,
        fields: LIST_FIELDS,
      }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
    staleTime: 10_000,
  });
};

/** Anzahl der Exemplare aller gefundenen Releases */
export const libraryItemCountQuery = (s: LibrarySearch) => {
  const filter = buildFilter(s, "release.");
  return queryOptions({
    queryKey: ["releases", "itemCount", filter],
    queryFn: async () => (await pb.collection("items").getList(1, 1, { filter, fields: "id" })).totalItems,
    staleTime: 10_000,
  });
};

export function statsOf(r: LibraryRelease): StatsRecord | undefined {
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
