// Einordnung: Kategorie, Kollektion, Serie, Unterserie und wie sie
// zusammenhängen. Reine Logik ohne Abhängigkeiten (Tests: web/tests/classification.test.mjs),
// genutzt vom Release-Editor und von den Filtern der Sammlung.
//
// Verknüpfungen (alle optional außer Kategorie der Kollektion):
//   Kollektion  → Kategorie
//   Serie       → Kollektion
//   Unterserie  → Serie und/oder Kollektion
// Eine Unterserie ohne eigene Kollektion erbt die Kollektion ihrer Serie.
// Einträge ohne Verknüpfung passen zu jeder Auswahl.

export type Level = "collection" | "series" | "subseries";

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
  collection?: unknown;
  series?: unknown;
}

export interface Lists {
  collections?: readonly LinkRecord[];
  series?: readonly LinkRecord[];
  subseries?: readonly LinkRecord[];
}

type Links = { category?: string; collection?: string; series?: string };

const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
const find = (list: readonly LinkRecord[] | undefined, id: string | undefined) =>
  id ? list?.find((r) => r.id === id) : undefined;

const LIST: Record<Level, keyof Lists> = { collection: "collections", series: "series", subseries: "subseries" };

/** Eltern eines Eintrags, auch mittelbar (Unterserie → Serie → Kollektion → Kategorie) */
export function linksOf(level: Level, rec: LinkRecord, lists: Lists): Links {
  if (level === "collection") return { category: str(rec.category) };
  const series = level === "subseries" ? str(rec.series) : undefined;
  const collection = str(rec.collection) ?? str(find(lists.series, series)?.collection);
  const category = str(find(lists.collections, collection)?.category);
  return { category, collection, series };
}

/** Passt der Eintrag zur Auswahl? Nur ein gesetzter, abweichender Elternteil passt nicht. */
export function fits(level: Level, rec: LinkRecord, sel: Selection, lists: Lists): boolean {
  const l = linksOf(level, rec, lists);
  const ok = (a?: string, b?: string) => !a || !b || a === b;
  return (
    ok(sel.category, l.category) &&
    (level === "collection" || ok(sel.collection, l.collection)) &&
    (level !== "subseries" || ok(sel.series, l.series))
  );
}

/**
 * Auswahl nach dem Wählen eines Eintrags: Eltern aus dem Eintrag übernehmen,
 * dann alles leeren, was nicht mehr passt. level "category" für die Kategorie.
 * id "" leert nur den Eintrag selbst.
 */
export function pick(level: Level | "category", id: string, sel: Selection, lists: Lists): Selection {
  const next: Selection = { ...sel, [level]: id };
  if (id && level !== "category") {
    const rec = find(lists[LIST[level]], id);
    if (rec) {
      const l = linksOf(level, rec, lists);
      if (l.category) next.category = l.category;
      if (l.collection) next.collection = l.collection;
      if (l.series) next.series = l.series;
    }
  }
  for (const lv of ["collection", "series", "subseries"] as Level[]) {
    if (lv === level || !next[lv]) continue;
    const rec = find(lists[LIST[lv]], next[lv]);
    if (rec && !fits(lv, rec, next, lists)) next[lv] = "";
  }
  return next;
}
