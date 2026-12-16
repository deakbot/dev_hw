// Beschreibung der Stammdaten-Bereiche. Liste, Formular und Validierung der
// Stammdaten-Seite werden daraus erzeugt. Felder laut docs/feldkatalog.md Kap. 2
// und Schema in pocketbase/pb_migrations/.

import { queryOptions } from "@tanstack/react-query";
import type { RecordModel } from "pocketbase";
import { pb } from "@/lib/pb";

export type FieldDef = {
  name: string;
  label: string;
  /** über beide Spalten des Formulars */
  wide?: boolean;
  required?: boolean;
} & (
  | { kind: "text"; max: number }
  | { kind: "textarea" }
  | { kind: "number"; min?: number; max?: number; placeholder?: string }
  | { kind: "color" }
  | { kind: "relation"; collection: string }
);

export interface ImageDef {
  name: string;
  label: string;
  hint: string;
}

export interface ColumnDef {
  /** Feldname im Datensatz */
  key: string;
  label: string;
  kind: "text" | "mono" | "relation" | "color";
}

export interface Area {
  slug: string;
  collection: string;
  label: string;
  /** Einzahl für „… anlegen“ und „… bearbeiten“ */
  singular: string;
  group: (typeof AREA_GROUPS)[number];
  logo: boolean;
  /** weitere Bilder neben dem Logo (Dateifelder) */
  images?: ImageDef[];
  sort: string;
  expand?: string;
  columns: ColumnDef[];
  fields: FieldDef[];
}

/** Gruppen in der linken Leiste der Stammdaten, in dieser Reihenfolge */
export const AREA_GROUPS = ["Einordnung", "Lizenzen", "Auswahllisten"] as const;

const NAME = (max: number): FieldDef => ({ name: "name", label: "Name", kind: "text", max, required: true, wide: true });
const NOTE: FieldDef = { name: "note", label: "Notiz", kind: "textarea", wide: true };
const SORT: FieldDef = { name: "sort", label: "Sortierung", kind: "number", placeholder: "0" };
const YEAR: FieldDef = { name: "year", label: "Jahr", kind: "number", min: 1968, max: 2100 };

export const AREAS: Area[] = [
  {
    slug: "kategorien",
    collection: "categories",
    label: "Kategorien",
    singular: "Kategorie",
    group: "Einordnung",
    logo: true,
    sort: "sort,name",
    columns: [
      { key: "name", label: "Name", kind: "text" },
      { key: "color", label: "Farbe", kind: "color" },
      { key: "sort", label: "Sortierung", kind: "mono" },
    ],
    fields: [NAME(120), { name: "color", label: "Farbe", kind: "color" }, SORT, NOTE],
  },
  {
    slug: "serien",
    collection: "series",
    label: "Serien",
    singular: "Serie",
    group: "Einordnung",
    logo: true,
    sort: "-year,name",
    expand: "category,card_template",
    columns: [
      { key: "name", label: "Name", kind: "text" },
      { key: "category", label: "Kategorie", kind: "relation" },
      { key: "year", label: "Jahr", kind: "mono" },
      { key: "size", label: "Modelle", kind: "mono" },
      { key: "band_color", label: "Band", kind: "color" },
      { key: "card_template", label: "Kartenvorlage", kind: "relation" },
    ],
    fields: [
      NAME(160),
      { name: "category", label: "Kategorie", kind: "relation", collection: "categories", required: true },
      YEAR,
      { name: "size", label: "Modelle in Serie", kind: "number", min: 0, max: 1000 },
      { name: "card_template", label: "Kartenvorlage", kind: "relation", collection: "card_templates", wide: true },
      { name: "band_color", label: "Bandfarbe", kind: "color" },
      { name: "text_color", label: "Schriftfarbe", kind: "color" },
      NOTE,
    ],
    images: [
      {
        name: "band_pattern",
        label: "Bandhintergrund",
        hint: "Muster im Serienband, PNG oder SVG, max. 5 MB. Die Vorlage schneidet es auf die Bandform zu. Ohne Farben und Muster gilt die Vorlage.",
      },
    ],
  },
  {
    slug: "unterserien",
    collection: "subseries",
    label: "Unterserien",
    singular: "Unterserie",
    group: "Einordnung",
    logo: true,
    sort: "-year,name",
    expand: "series",
    columns: [
      { key: "name", label: "Name", kind: "text" },
      { key: "series", label: "Serie", kind: "relation" },
      { key: "year", label: "Jahr", kind: "mono" },
    ],
    fields: [
      NAME(160),
      { name: "series", label: "Serie", kind: "relation", collection: "series", required: true, wide: true },
      YEAR,
      NOTE,
    ],
  },
  {
    slug: "lizenzgeber",
    collection: "licensors",
    label: "Lizenzgeber",
    singular: "Lizenzgeber",
    group: "Lizenzen",
    logo: true,
    sort: "sort,name",
    columns: [
      { key: "name", label: "Name", kind: "text" },
      { key: "sort", label: "Sortierung", kind: "mono" },
    ],
    fields: [NAME(120), SORT, NOTE],
  },
  {
    slug: "marken",
    collection: "brands",
    label: "Marken",
    singular: "Marke",
    group: "Lizenzen",
    logo: true,
    sort: "name",
    expand: "licensor",
    columns: [
      { key: "name", label: "Name", kind: "text" },
      { key: "licensor", label: "Lizenzgeber", kind: "relation" },
    ],
    fields: [
      NAME(160),
      { name: "licensor", label: "Lizenzgeber", kind: "relation", collection: "licensors", required: true, wide: true },
      NOTE,
    ],
  },
  {
    slug: "lackarten",
    collection: "paint_types",
    label: "Lackarten",
    singular: "Lackart",
    group: "Auswahllisten",
    logo: false,
    sort: "sort,name",
    columns: [
      { key: "name", label: "Name", kind: "text" },
      { key: "sort", label: "Sortierung", kind: "mono" },
    ],
    fields: [NAME(120), SORT],
  },
  {
    slug: "radtypen",
    collection: "wheel_types",
    label: "Radtypen",
    singular: "Radtyp",
    group: "Auswahllisten",
    logo: false,
    sort: "sort,name",
    columns: [
      { key: "name", label: "Name", kind: "text" },
      { key: "sort", label: "Sortierung", kind: "mono" },
    ],
    fields: [NAME(120), SORT, NOTE],
  },
  {
    slug: "lagerorte",
    collection: "storage_locations",
    label: "Lagerorte",
    singular: "Lagerort",
    group: "Auswahllisten",
    logo: false,
    sort: "sort,name",
    columns: [
      { key: "name", label: "Name", kind: "text" },
      { key: "sort", label: "Sortierung", kind: "mono" },
    ],
    fields: [NAME(120), SORT, NOTE],
  },
  {
    slug: "error-typen",
    collection: "error_types",
    label: "Error-Typen",
    singular: "Error-Typ",
    group: "Auswahllisten",
    logo: false,
    sort: "sort,name",
    columns: [
      { key: "name", label: "Name", kind: "text" },
      { key: "sort", label: "Sortierung", kind: "mono" },
    ],
    fields: [NAME(120), SORT],
  },
];

export const AREA_BY_SLUG: Record<string, Area> = Object.fromEntries(AREAS.map((a) => [a.slug, a]));

export type MasterRecord = RecordModel & Record<string, unknown>;

/** Nutzung je Datensatz aus GET /api/hw/usage/{collection} */
export type Usage = Record<string, { total: number; by: Record<string, number> }>;

const USAGE_LABEL: Record<string, [string, string]> = {
  releases: ["Release", "Releases"],
  items: ["Exemplar", "Exemplare"],
  series: ["Serie", "Serien"],
  subseries: ["Unterserie", "Unterserien"],
  brands: ["Marke", "Marken"],
  card_templates: ["Kartenvorlage", "Kartenvorlagen"],
};

export function usageText(by: Record<string, number>): string {
  return Object.entries(by)
    .map(([c, n]) => {
      const [one, many] = USAGE_LABEL[c] ?? [c, c];
      return `${n} ${n === 1 ? one : many}`;
    })
    .join(", ");
}

/** Anzeigename eines verknüpften Datensatzes (Serie mit Jahr) */
export function optionLabel(r: Record<string, unknown>): string {
  const name = String(r.name ?? "");
  return r.year ? `${name} · ${r.year}` : name;
}

/** Liste eines Bereichs (Route-Loader und Seite teilen sich den Cache) */
export const listQuery = (area: Area) =>
  queryOptions({
    queryKey: ["md", area.collection],
    queryFn: () => pb.collection(area.collection).getFullList<MasterRecord>({ sort: area.sort, expand: area.expand }),
    staleTime: 30_000,
  });

/** Nutzung je Datensatz eines Bereichs */
export const usageQuery = (area: Area) =>
  queryOptions({
    queryKey: ["usage", area.collection],
    queryFn: () => pb.send<Usage>(`/api/hw/usage/${area.collection}`, {}),
    staleTime: 30_000,
  });
