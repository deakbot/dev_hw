// Einordnung: Kategorie, Kollektion, Serie, Unterserie und wie sie
// zusammenhängen. Reine Logik ohne Abhängigkeiten (Tests: web/tests/classification.test.mjs),
// genutzt vom Release-Editor und von den Filtern der Sammlung.
//
// Verknüpfungen (alle optional außer der Kategorie einer Kollektion):
//   Kollektion  → eine Kategorie                     collections.category
//   Serie       → beliebig viele Kollektionen        series.collections
//   Unterserie  → beliebig viele Serien              subseries.series
//                 und/oder Kollektionen              subseries.collections
// Eine Unterserie ohne eigene Kollektionen gehört zu den Kollektionen ihrer Serien.
// Einträge ohne Verknüpfung passen zu jeder Auswahl. Ein Release hat je eine
// Kategorie, Kollektion, Serie und Unterserie.

export type Level = "collection" | "series" | "subseries";
type Parent = "category" | "collection" | "series";

/** Gewählte Einträge (IDs, "" oder undefined = keine Auswahl) */
export interface Selection {
  category?: string;
  collection?: string;
  series?: string;
  subseries?: string;
}

/** Was von einem Stammdatensatz gebraucht wird */
export interface LinkRecord {
  id: string;
  category?: unknown;
  collections?: unknown;
  series?: unknown;
}

export interface Lists {
  collections?: readonly LinkRecord[];
  series?: readonly LinkRecord[];
  subseries?: readonly LinkRecord[];
}

const LIST: Record<Level, keyof Lists> = { collection: "collections", series: "series", subseries: "subseries" };
const PARENTS: Record<Level, Parent[]> = {
  collection: ["category"],
  series: ["collection", "category"],
  subseries: ["series", "collection", "category"],
};

/** Relationswert als Liste (einzeln oder mehrfach, leer = keine) */
const ids = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x) : typeof v === "string" && v ? [v] : [];
const find = (list: readonly LinkRecord[] | undefined, id: string | undefined) =>
  id ? list?.find((r) => r.id === id) : undefined;
const unique = (xs: string[]) => [...new Set(xs)];

/**
 * Mögliche Eltern eines Eintrags auf einer Ebene, auch mittelbar
 * (Unterserie → Serien → Kollektionen → Kategorien). [] = nicht festgelegt.
 */
export function parentsOf(level: Level, rec: LinkRecord, parent: Parent, lists: Lists): string[] {
  if (level === "collection") return parent === "category" ? ids(rec.category) : [];
  if (parent === "series") return level === "subseries" ? ids(rec.series) : [];
  let collections = ids(rec.collections);
  if (level === "subseries" && !collections.length) {
    collections = unique(ids(rec.series).flatMap((s) => ids(find(lists.series, s)?.collections)));
  }
  if (parent === "collection") return collections;
  return unique(collections.flatMap((c) => ids(find(lists.collections, c)?.category)));
}

/** Passt der Eintrag zur Auswahl? Nicht, wenn ein gewählter Elternteil nicht zu seinen festgelegten gehört. */
export function fits(level: Level, rec: LinkRecord, sel: Selection, lists: Lists): boolean {
  return PARENTS[level].every((p) => {
    const chosen = sel[p];
    if (!chosen) return true;
    const own = parentsOf(level, rec, p, lists);
    return !own.length || own.includes(chosen);
  });
}

/**
 * Auswahl nach dem Wählen eines Eintrags. Eltern werden übernommen, wenn sie
 * eindeutig sind (genau einer passt zu allen gewählten Kindern); ein gewählter
 * Elternteil, der nicht passt, wird geleert. Danach wird alles geleert, was
 * nicht mehr passt. level "category" für die Kategorie, id "" leert nur den
 * Eintrag selbst.
 */
export function pick(level: Level | "category", id: string, sel: Selection, lists: Lists): Selection {
  const next: Selection = { ...sel, [level]: id };
  if (id && level !== "category") {
    for (const p of PARENTS[level]) {
      // Alle gewählten Kinder dieser Ebene schränken ein (Schnittmenge)
      let options: string[] | null = null;
      for (const child of ["subseries", "series", "collection"] as Level[]) {
        if (!PARENTS[child].includes(p) || !next[child]) continue;
        const rec = find(lists[LIST[child]], next[child]);
        const own = rec ? parentsOf(child, rec, p, lists) : [];
        if (own.length) options = options ? options.filter((x) => own.includes(x)) : own;
      }
      if (!options) continue;
      const current = next[p];
      if (current && options.includes(current)) continue;
      next[p] = options.length === 1 ? options[0] : "";
    }
  }
  for (const lv of ["collection", "series", "subseries"] as Level[]) {
    if (lv === level || !next[lv]) continue;
    const rec = find(lists[LIST[lv]], next[lv]);
    if (rec && !fits(lv, rec, next, lists)) next[lv] = "";
  }
  return next;
}
