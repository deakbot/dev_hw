// Release: Felder, Auswahlwerte, Formularschema und Abfragen für den
// Release-Editor. Felder laut docs/feldkatalog.md Kap. 3, Schema in
// pocketbase/pb_migrations/.

import { queryOptions } from "@tanstack/react-query";
import type { RecordModel } from "pocketbase";
import { z } from "zod";
import { pb, type Status } from "@/lib/pb";

export type ReleaseRecord = RecordModel & {
  name: string;
  year: number;
  toy_number: string;
  assortment: string;
  case_letter: string;
  collector_no: number;
  collector_total: number;
  series_no: number;
  series_total: number;
  variant_no: number;
  new_casting: boolean;
  category: string;
  series: string;
  subseries: string;
  licensor: string;
  brand: string;
  pack_type: string;
  parent: string;
  status: Status;
  edition_size: number;
  real_riders: boolean;
  metal_metal: boolean;
  body_color: string;
  paint_type: string;
  tampo: string;
  base_color: string;
  base_material: string;
  window: string;
  interior: string;
  wheel_type: string;
  country: string;
  base_code: string;
  scale: string;
  card_type: string;
  card_template: string;
  card_preview: string;
  tags: string[] | null;
  notes: string;
};

// ---------------------------------------------------------------------------
// Feste Auswahlwerte (Schema: select-Felder)
// ---------------------------------------------------------------------------

export interface Choice {
  value: string;
  label: string;
}

export const STATUS_CHOICES: { value: Status; label: string }[] = [
  { value: "normal", label: "Normal" },
  { value: "th", label: "TH" },
  { value: "sth", label: "STH" },
  { value: "chase", label: "Chase" },
  { value: "limited", label: "Limitiert" },
];

export const PACK_TYPES: Choice[] = [
  { value: "single", label: "Single" },
  { value: "2pack", label: "2-Pack" },
  { value: "3pack", label: "3-Pack" },
  { value: "5pack", label: "5-Pack" },
  { value: "multipack", label: "Multipack" },
  { value: "team_transport", label: "Team Transport" },
  { value: "boxset", label: "Box-Set" },
];

export const CARD_TYPES: Choice[] = [
  { value: "us_long", label: "US Long Card" },
  { value: "intl_long", label: "International Long Card" },
  { value: "short", label: "Short Card" },
  { value: "box", label: "Box / Fensterbox" },
  { value: "clamshell", label: "Acryl / Clamshell" },
  { value: "none", label: "ohne Karte" },
];

export const SCALES: Choice[] = [
  { value: "1:64", label: "1:64" },
  { value: "1:43", label: "1:43" },
  { value: "1:24", label: "1:24" },
  { value: "1:18", label: "1:18" },
  { value: "1:50", label: "1:50" },
  { value: "1:87", label: "1:87" },
  { value: "other", label: "anderer" },
];

export const BASE_MATERIALS: Choice[] = [
  { value: "metal", label: "Metal" },
  { value: "plastic", label: "Plastic" },
];

/** Packungstypen, die andere Releases enthalten können („Teil von“) */
export const CONTAINER_PACKS = ["2pack", "3pack", "5pack", "multipack", "team_transport", "boxset"];

// ---------------------------------------------------------------------------
// Formular
// ---------------------------------------------------------------------------

const TEXT_FIELDS = [
  "name", "toy_number", "assortment", "case_letter",
  "category", "series", "subseries", "licensor", "brand", "pack_type", "parent",
  "body_color", "paint_type", "tampo", "base_color", "base_material", "window", "interior",
  "wheel_type", "country", "base_code", "scale",
  "card_type", "card_template", "notes",
] as const;

const NUMBER_FIELDS = [
  "year", "collector_no", "collector_total", "series_no", "series_total", "variant_no", "edition_size",
] as const;

const BOOL_FIELDS = ["new_casting", "real_riders", "metal_metal"] as const;

/** Felder, die in Großbuchstaben gespeichert werden (Codes von der Karte) */
const UPPER = new Set(["toy_number", "assortment", "case_letter", "base_code"]);

const text = (max: number) => z.string().trim().max(max, `Höchstens ${max} Zeichen.`);

// Zahlen bleiben im Formular Texte. Leer = keine Angabe (wird als 0 gespeichert).
const int = (min: number, max: number) =>
  z
    .string()
    .trim()
    .refine((v) => v === "" || /^\d+$/.test(v), "Ganze Zahl eingeben.")
    .refine((v) => v === "" || (Number(v) >= min && Number(v) <= max), `Zwischen ${min} und ${max}.`);

export const releaseSchema = z.object({
  // A – Identifikation
  name: text(200).min(1, "Pflichtfeld."),
  year: int(1968, 2100).refine((v) => v !== "", "Pflichtfeld."),
  toy_number: text(20),
  assortment: text(40),
  case_letter: text(3),
  collector_no: int(0, 9999),
  collector_total: int(0, 9999),
  series_no: int(0, 999),
  series_total: int(0, 999),
  variant_no: int(1, 99),
  new_casting: z.boolean(),
  // B – Einordnung
  category: z.string(),
  series: z.string(),
  subseries: z.string(),
  licensor: z.string(),
  brand: z.string(),
  pack_type: z.string(),
  parent: z.string(),
  // C – Seltenheit
  status: z.enum(["normal", "th", "sth", "chase", "limited"]),
  edition_size: int(0, 1_000_000),
  real_riders: z.boolean(),
  metal_metal: z.boolean(),
  // D – Aussehen
  body_color: text(120),
  paint_type: z.string(),
  tampo: text(2000),
  base_color: text(120),
  base_material: z.string(),
  window: text(120),
  interior: text(120),
  wheel_type: z.string(),
  country: text(60),
  base_code: text(20),
  scale: z.string(),
  // E – Karte
  card_type: z.string(),
  card_template: z.string(),
  // F – Sonstiges
  tags: z.string().max(2000, "Zu lang."),
  notes: text(10000),
});

export type ReleaseValues = z.infer<typeof releaseSchema>;

/** Datensatz → Formularwerte. 0 bei Zahlen heißt „keine Angabe“ und wird leer. */
export function toValues(r?: ReleaseRecord): ReleaseValues {
  const v: Record<string, unknown> = {};
  for (const f of TEXT_FIELDS) v[f] = r?.[f] ?? "";
  for (const f of NUMBER_FIELDS) v[f] = r?.[f] ? String(r[f]) : "";
  for (const f of BOOL_FIELDS) v[f] = !!r?.[f];
  v.status = r?.status || "normal";
  v.tags = (r?.tags ?? []).join(", ");
  if (!r) {
    v.year = String(new Date().getFullYear());
    v.scale = "1:64";
    v.pack_type = "single";
  }
  return v as ReleaseValues;
}

/** Formularwerte → Daten für PocketBase */
export function toPayload(v: ReleaseValues): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of TEXT_FIELDS) {
    const s = v[f].trim();
    out[f] = UPPER.has(f) ? s.toUpperCase() : s;
  }
  for (const f of NUMBER_FIELDS) out[f] = v[f] === "" ? 0 : Number(v[f]);
  for (const f of BOOL_FIELDS) out[f] = v[f];
  out.status = v.status;
  out.tags = parseTags(v.tags);
  return out;
}

/** „Flammen, Hot Rod, flammen“ → ["Flammen", "Hot Rod"] */
export function parseTags(s: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of s.split(",")) {
    const t = raw.trim();
    if (t && !seen.has(t.toLowerCase())) {
      seen.add(t.toLowerCase());
      out.push(t);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Abfragen
// ---------------------------------------------------------------------------

export const releaseQuery = (id: string) =>
  queryOptions({
    queryKey: ["release", id],
    queryFn: () => pb.collection("releases").getOne<ReleaseRecord>(id),
    staleTime: 10_000,
  });

/** Anzahl der Exemplare eines Releases */
export const itemCountQuery = (releaseId: string) =>
  queryOptions({
    queryKey: ["items", releaseId, "count"],
    queryFn: async () =>
      (await pb.collection("items").getList(1, 1, { filter: pb.filter("release = {:id}", { id: releaseId }), fields: "id" }))
        .totalItems,
    staleTime: 10_000,
  });
