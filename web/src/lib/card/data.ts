// Card Designer: Vorlagen aus PocketBase und Kartendaten eines Releases.

import { queryOptions } from "@tanstack/react-query";
import type { RecordModel } from "pocketbase";
import { pb } from "@/lib/pb";
import { coverUrl, fraction, type StatsRecord } from "@/lib/collection";
import type { ReleaseRecord } from "@/lib/releases";
import type { Usage } from "@/lib/masterdata";
import { CARD_SIZES, parseDefinition, type CardData, type CardSpec, type LogoSource } from "@/lib/card/model";

export type TemplateRecord = RecordModel & {
  name: string;
  card_type: string;
  category: string;
  years: string;
  width_mm: number;
  height_mm: number;
  definition: unknown;
  preview: string;
  assets: string[];
  note: string;
  expand?: { category?: RecordModel & { name: string } };
};

export const templatesQuery = queryOptions({
  queryKey: ["card_templates"],
  queryFn: () => pb.collection("card_templates").getFullList<TemplateRecord>({ sort: "name", expand: "category" }),
  staleTime: 30_000,
});

export const templateQuery = (id: string) =>
  queryOptions({
    queryKey: ["card_templates", id],
    queryFn: () => pb.collection("card_templates").getOne<TemplateRecord>(id),
    staleTime: 10_000,
  });

/** Wer verwendet eine Vorlage (Serien, Releases) */
export const templateUsageQuery = queryOptions({
  queryKey: ["usage", "card_templates"],
  queryFn: () => pb.send<Usage>("/api/hw/usage/card_templates", {}),
  staleTime: 30_000,
});

export function specOf(t: Pick<TemplateRecord, "width_mm" | "height_mm" | "definition" | "card_type">): CardSpec {
  const size = CARD_SIZES[t.card_type] ?? CARD_SIZES.us_long;
  return {
    width: t.width_mm > 0 ? t.width_mm : size.width,
    height: t.height_mm > 0 ? t.height_mm : size.height,
    definition: parseDefinition(t.definition),
  };
}

export function assetUrlOf(t: RecordModel, token: string | undefined) {
  return (name: string) => (token ? pb.files.getURL(t, name, { token }) : "");
}

// ---------------------------------------------------------------------------
// Release → Kartendaten
// ---------------------------------------------------------------------------

type Linked = RecordModel & {
  name: string;
  logo?: string;
  card_template?: string;
  /** nur Serien: Gestaltung auf der Karte */
  band_color?: string;
  text_color?: string;
  band_pattern?: string;
};

export type CardRelease = ReleaseRecord & {
  card_overrides: unknown;
  expand?: {
    category?: Linked;
    series?: Linked;
    subseries?: Linked;
    licensor?: Linked;
    brand?: Linked;
    release_stats_via_release?: StatsRecord[];
  };
};

export const CARD_EXPAND = "category,series,subseries,licensor,brand,release_stats_via_release";

export const cardReleaseQuery = (id: string) =>
  queryOptions({
    queryKey: ["release", id, "card"],
    queryFn: () => pb.collection("releases").getOne<CardRelease>(id, { expand: CARD_EXPAND }),
    staleTime: 10_000,
  });

/** Vorlage eines Releases: eigene, sonst die der Serie ("" = keine) */
export function templateIdOf(r: CardRelease): string {
  return r.card_template || r.expand?.series?.card_template || "";
}

/** „0/5“ bei Chase ohne Nummer, sonst „5/10“ oder „5“ */
export function seriesNumber(r: Pick<ReleaseRecord, "status" | "series_no" | "series_total">): string {
  return r.status === "chase" && !r.series_no && r.series_total ? `0/${r.series_total}` : fraction(r.series_no, r.series_total);
}

/** Texte, Status, Logos und Titelfoto eines Releases */
export function cardDataOf(r: CardRelease, token: string | undefined): CardData {
  const x = r.expand ?? {};
  const logo = (rec?: Linked) => (rec?.logo && token ? pb.files.getURL(rec, rec.logo, { token }) : "");
  const logos: Partial<Record<LogoSource, string>> = {
    category: logo(x.category),
    series: logo(x.series),
    subseries: logo(x.subseries),
    licensor: logo(x.licensor),
    brand: logo(x.brand),
  };
  return {
    fields: {
      modellname: r.name,
      serie: x.series?.name ?? "",
      unterserie: x.subseries?.name ?? "",
      nr_in_serie: seriesNumber(r),
      kollektionsnr: fraction(r.collector_no, r.collector_total),
      toy_nr: r.toy_number,
      jahr: r.year ? String(r.year) : "",
      kategorie: x.category?.name ?? "",
      lizenzgeber: x.licensor?.name ?? "",
      marke: x.brand?.name ?? "",
      case: r.case_letter,
      assortment: r.assortment,
      farbe: r.body_color,
    },
    status: r.status,
    logos,
    photo: coverUrl(x.release_stats_via_release?.[0], token, "1200x0"),
    series: {
      band: x.series?.band_color ?? "",
      text: x.series?.text_color ?? "",
      pattern: x.series?.band_pattern && token ? pb.files.getURL(x.series, x.series.band_pattern, { token }) : "",
    },
  };
}

/** Dateiname ohne Sonderzeichen: „Twin Mill 2026“ → „twin-mill-2026“ */
export function fileSlug(s: string): string {
  return (
    s
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/ß/g, "ss")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "karte"
  );
}

// ---------------------------------------------------------------------------
// Vorlagen anlegen, Bilder hochladen, duplizieren
// ---------------------------------------------------------------------------

/**
 * Bild zur Vorlage hochladen. PocketBase hängt an den Dateinamen ein Kürzel
 * an, der neue Name ergibt sich aus dem Vergleich vorher/nachher.
 */
export async function uploadAsset(t: TemplateRecord, file: File): Promise<{ record: TemplateRecord; name: string }> {
  const fd = new FormData();
  fd.append("assets+", file);
  const record = await pb.collection("card_templates").update<TemplateRecord>(t.id, fd);
  const before = new Set(t.assets ?? []);
  const name = (record.assets ?? []).find((n) => !before.has(n));
  if (!name) throw new Error("Bild wurde nicht gespeichert.");
  return { record, name };
}

/** Kopie einer Vorlage samt Bildern („Grundform fast gleich“, z. B. nächster Jahrgang) */
export async function duplicateTemplate(t: TemplateRecord, name: string): Promise<TemplateRecord> {
  const col = pb.collection("card_templates");
  let copy = await col.create<TemplateRecord>({
    name,
    card_type: t.card_type,
    category: t.category,
    years: t.years,
    width_mm: t.width_mm,
    height_mm: t.height_mm,
    note: t.note,
    definition: t.definition,
  });
  const used = [...new Set(t.assets ?? [])];
  if (!used.length) return copy;

  // Bilder einzeln übertragen und die neuen Dateinamen in der Definition einsetzen
  const token = await pb.files.getToken();
  const renamed = new Map<string, string>();
  for (const old of used) {
    const res = await fetch(pb.files.getURL(t, old, { token }));
    if (!res.ok) continue;
    const blob = await res.blob();
    const up = await uploadAsset(copy, new File([blob], old, { type: blob.type }));
    copy = up.record;
    renamed.set(old, up.name);
  }
  const def = parseDefinition(t.definition);
  const map = (n: string) => renamed.get(n) ?? "";
  def.background.image = def.background.image ? map(def.background.image) : "";
  def.elements = def.elements.map((e) => (e.type === "image" ? { ...e, asset: map(e.asset) } : e));
  return col.update<TemplateRecord>(copy.id, { definition: def });
}
