// Card Designer: Datenmodell einer Kartenvorlage und der Anpassungen je
// Release. Reine Logik ohne Abhängigkeiten (Tests: web/tests/card.test.mjs).
//
// Einheiten: Positionen und Größen in mm, Schriftgröße in pt, Drehung in Grad
// um die linke obere Ecke. Die Reihenfolge der Elemente ist die
// Zeichenreihenfolge (das letzte liegt oben).

export const PT_MM = 25.4 / 72;

export type Fit = "contain" | "cover" | "stretch";
export type LogoSource = "category" | "series" | "subseries" | "licensor" | "brand";
export type CardStatus = "normal" | "th" | "sth" | "chase" | "limited";

export interface ElementBase {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  visible: boolean;
  locked: boolean;
}

export interface TextElement extends ElementBase {
  type: "text";
  /** darf Platzhalter wie {modellname} enthalten */
  text: string;
  font: string;
  /** pt */
  fontSize: number;
  fontWeight: number;
  italic: boolean;
  uppercase: boolean;
  /** Schrift verkleinern, bis der Text in den Rahmen passt */
  shrink: boolean;
  fill: string;
  align: "left" | "center" | "right";
  verticalAlign: "top" | "middle" | "bottom";
  /** pt */
  letterSpacing: number;
  lineHeight: number;
  stroke: string;
  /** mm, 0 = keine Kontur */
  strokeWidth: number;
}

export interface ImageElement extends ElementBase {
  type: "image";
  /** Dateiname in card_templates.assets */
  asset: string;
  fit: Fit;
}

export interface LogoElement extends ElementBase {
  type: "logo";
  source: LogoSource;
  fit: Fit;
}

export interface PhotoElement extends ElementBase {
  type: "photo";
  fit: Fit;
  fill: string;
  stroke: string;
  strokeWidth: number;
  cornerRadius: number;
  /** mm Abstand zwischen Rahmen und Foto */
  padding: number;
}

export interface FlameElement extends ElementBase {
  type: "flame";
}

export interface RectElement extends ElementBase {
  type: "rect";
  fill: string;
  stroke: string;
  strokeWidth: number;
  cornerRadius: number;
}

export interface EllipseElement extends ElementBase {
  type: "ellipse";
  fill: string;
  stroke: string;
  strokeWidth: number;
}

export type CardElement =
  | TextElement
  | ImageElement
  | LogoElement
  | PhotoElement
  | FlameElement
  | RectElement
  | EllipseElement;

export type ElementType = CardElement["type"];

export interface CardDefinition {
  version: 1;
  background: { color: string; image: string; fit: Fit };
  elements: CardElement[];
}

/** Vorlage samt Maßen, so wie der Renderer sie braucht */
export interface CardSpec {
  width: number;
  height: number;
  definition: CardDefinition;
}

// ---------------------------------------------------------------------------
// Platzhalter und Logos
// ---------------------------------------------------------------------------

export const PLACEHOLDERS = [
  { key: "modellname", label: "Modellname", sample: "Twin Mill" },
  { key: "serie", label: "Serie", sample: "HW Dream Garage" },
  { key: "unterserie", label: "Unterserie", sample: "" },
  { key: "nr_in_serie", label: "Nr. in Serie", sample: "5/10" },
  { key: "kollektionsnr", label: "Kollektionsnr.", sample: "58/250" },
  { key: "toy_nr", label: "Toy-Nr.", sample: "HTB62" },
  { key: "jahr", label: "Jahr", sample: "2026" },
  { key: "kategorie", label: "Kategorie", sample: "Mainline" },
  { key: "lizenzgeber", label: "Lizenzgeber", sample: "" },
  { key: "marke", label: "Marke", sample: "" },
  { key: "case", label: "Case", sample: "A" },
  { key: "assortment", label: "Assortment", sample: "L2593" },
  { key: "farbe", label: "Farbe", sample: "Spectraflame Purple" },
] as const;

export type PlaceholderKey = (typeof PLACEHOLDERS)[number]["key"];

export const LOGO_SOURCES: { value: LogoSource; label: string; placeholder: string }[] = [
  { value: "category", label: "Kategorie", placeholder: "{logo_kategorie}" },
  { value: "series", label: "Serie", placeholder: "{logo_serie}" },
  { value: "subseries", label: "Unterserie", placeholder: "{logo_unterserie}" },
  { value: "licensor", label: "Lizenzgeber", placeholder: "{logo_lizenzgeber}" },
  { value: "brand", label: "Marke", placeholder: "{logo_marke}" },
];

/** Inhalt einer Karte: Texte, Status, Bilder als URL ("" = keins) */
export interface CardData {
  fields: Partial<Record<PlaceholderKey, string>>;
  status: CardStatus;
  logos: Partial<Record<LogoSource, string>>;
  photo: string;
}

export function sampleData(status: CardStatus = "th"): CardData {
  const fields: CardData["fields"] = {};
  for (const p of PLACEHOLDERS) fields[p.key] = p.sample;
  return { fields, status, logos: {}, photo: "" };
}

/** {modellname} → Wert. Unbekannte Platzhalter bleiben stehen. */
export function resolveText(text: string, fields: CardData["fields"]): string {
  return text.replace(/\{([a-z_]+)\}/g, (all, key: string) =>
    key in fields ? (fields[key as PlaceholderKey] ?? "") : all,
  );
}

// ---------------------------------------------------------------------------
// Kartentypen
// ---------------------------------------------------------------------------

/** Richtwerte in mm, bitte an echten Karten nachmessen */
export const CARD_SIZES: Record<string, { width: number; height: number }> = {
  us_long: { width: 108, height: 165 },
  intl_long: { width: 108, height: 165 },
  short: { width: 108, height: 108 },
  box: { width: 90, height: 140 },
  clamshell: { width: 108, height: 165 },
  none: { width: 108, height: 165 },
};

// ---------------------------------------------------------------------------
// Elemente anlegen und einlesen
// ---------------------------------------------------------------------------

export const ELEMENT_LABEL: Record<ElementType, string> = {
  text: "Text",
  image: "Bild",
  logo: "Logo",
  photo: "Fotobereich",
  flame: "TH-Flamme",
  rect: "Rechteck",
  ellipse: "Ellipse",
};

export function newId(): string {
  // crypto.randomUUID fehlt außerhalb sicherer Kontexte (Dev-App im LAN per HTTP)
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

const BASE_DEFAULTS: Omit<ElementBase, "id" | "name"> = {
  x: 10,
  y: 10,
  width: 40,
  height: 20,
  rotation: 0,
  opacity: 1,
  visible: true,
  locked: false,
};

const TYPE_DEFAULTS: { [K in ElementType]: Omit<Extract<CardElement, { type: K }>, keyof ElementBase> } = {
  text: {
    type: "text",
    text: "Text",
    font: "Barlow Condensed",
    fontSize: 14,
    fontWeight: 700,
    italic: false,
    uppercase: false,
    shrink: false,
    fill: "#FFFFFF",
    align: "left",
    verticalAlign: "middle",
    letterSpacing: 0,
    lineHeight: 1,
    stroke: "#000000",
    strokeWidth: 0,
  },
  image: { type: "image", asset: "", fit: "contain" },
  logo: { type: "logo", source: "category", fit: "contain" },
  photo: {
    type: "photo",
    fit: "contain",
    fill: "#FFFFFF33",
    stroke: "#FFFFFF",
    strokeWidth: 0.6,
    cornerRadius: 6,
    padding: 3,
  },
  flame: { type: "flame" },
  rect: { type: "rect", fill: "#000000", stroke: "#FFFFFF", strokeWidth: 0, cornerRadius: 0 },
  ellipse: { type: "ellipse", fill: "#FFFFFF", stroke: "#000000", strokeWidth: 0 },
};

export function newElement<T extends ElementType>(
  type: T,
  props: Partial<Extract<CardElement, { type: T }>> = {},
): Extract<CardElement, { type: T }> {
  return {
    ...BASE_DEFAULTS,
    ...TYPE_DEFAULTS[type],
    id: newId(),
    name: ELEMENT_LABEL[type],
    ...props,
  } as unknown as Extract<CardElement, { type: T }>;
}

export function emptyDefinition(): CardDefinition {
  return { version: 1, background: { color: "#1F6FD1", image: "", fit: "cover" }, elements: [] };
}

/** Erste Vorlage im Aufbau einer Mainline-Karte, als Ausgangspunkt */
export function starterDefinition(width: number, height: number): CardDefinition {
  const m = 6;
  const w = width - 2 * m;
  return {
    version: 1,
    background: { color: "#1F6FD1", image: "", fit: "cover" },
    elements: [
      newElement("logo", { name: "Logo Kategorie", source: "category", x: m, y: m, width: w * 0.55, height: 22 }),
      newElement("text", {
        name: "Kollektionsnr.",
        text: "{kollektionsnr}",
        x: m + w * 0.6,
        y: m,
        width: w * 0.4,
        height: 8,
        fontSize: 12,
        align: "right",
      }),
      newElement("rect", { name: "Serienband", x: 0, y: m + 26, width, height: 10, fill: "#00000066" }),
      newElement("text", {
        name: "Serie",
        text: "{serie}",
        x: m,
        y: m + 26,
        width: w * 0.75,
        height: 10,
        fontSize: 12,
        uppercase: true,
        italic: true,
        shrink: true,
      }),
      newElement("text", {
        name: "Nr. in Serie",
        text: "{nr_in_serie}",
        x: m + w * 0.75,
        y: m + 26,
        width: w * 0.25,
        height: 10,
        fontSize: 12,
        align: "right",
      }),
      newElement("photo", { name: "Blister", x: m, y: m + 42, width: w, height: height - m - 42 - 22 }),
      newElement("flame", { name: "TH-Flamme", x: width - m - 18, y: m + 46, width: 14, height: 14 }),
      newElement("text", {
        name: "Modellname",
        text: "{modellname}",
        x: m,
        y: height - m - 14,
        width: w,
        height: 14,
        fontSize: 18,
        fontWeight: 800,
        italic: true,
        uppercase: true,
        shrink: true,
      }),
    ],
  };
}

const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const str = (v: unknown, d: string) => (typeof v === "string" ? v : d);
const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
const oneOf = <T extends string>(v: unknown, values: readonly T[], d: T): T =>
  values.includes(v as T) ? (v as T) : d;

const FITS = ["contain", "cover", "stretch"] as const;

/** Gespeichertes JSON → vollständige Definition (fehlende Werte mit Standard) */
export function parseDefinition(raw: unknown): CardDefinition {
  const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const bg = (src.background && typeof src.background === "object" ? src.background : {}) as Record<string, unknown>;
  const list = Array.isArray(src.elements) ? src.elements : [];
  const seen = new Set<string>();
  const elements: CardElement[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const e = item as Record<string, unknown>;
    const type = e.type as ElementType;
    if (!(type in TYPE_DEFAULTS)) continue;
    const defaults = { ...BASE_DEFAULTS, ...TYPE_DEFAULTS[type] } as Record<string, unknown>;
    const out: Record<string, unknown> = { type };
    for (const [k, d] of Object.entries(defaults)) {
      if (k === "type") continue;
      const v = e[k];
      if (typeof d === "number") out[k] = num(v, d);
      else if (typeof d === "boolean") out[k] = bool(v, d);
      else out[k] = str(v, d as string);
    }
    let id = str(e.id, "");
    if (!id || seen.has(id)) id = newId();
    seen.add(id);
    out.id = id;
    out.name = str(e.name, ELEMENT_LABEL[type]);
    if ("fit" in out) out.fit = oneOf(out.fit, FITS, "contain");
    if (type === "logo") out.source = oneOf(out.source, LOGO_SOURCES.map((s) => s.value), "category");
    if (type === "text") {
      out.align = oneOf(out.align, ["left", "center", "right"] as const, "left");
      out.verticalAlign = oneOf(out.verticalAlign, ["top", "middle", "bottom"] as const, "middle");
    }
    elements.push(out as unknown as CardElement);
  }
  return {
    version: 1,
    background: {
      color: str(bg.color, "#FFFFFF"),
      image: str(bg.image, ""),
      fit: oneOf(bg.fit, FITS, "cover"),
    },
    elements,
  };
}

/** Dateinamen der Bilder, die eine Definition verwendet */
export function usedAssets(def: CardDefinition): Set<string> {
  const s = new Set<string>();
  if (def.background.image) s.add(def.background.image);
  for (const e of def.elements) if (e.type === "image" && e.asset) s.add(e.asset);
  return s;
}

// ---------------------------------------------------------------------------
// Anpassungen je Release (releases.card_overrides)
// ---------------------------------------------------------------------------

export const OVERRIDE_KEYS = ["x", "y", "width", "height", "rotation", "visible", "text"] as const;
type OverrideKey = (typeof OVERRIDE_KEYS)[number];

export type ElementOverride = Partial<Pick<TextElement, OverrideKey>>;
/** Element-ID → abweichende Werte */
export type CardOverrides = Record<string, ElementOverride>;

/** Gespeichertes JSON → Anpassungen (Unbekanntes wird verworfen) */
export function parseOverrides(raw: unknown): CardOverrides {
  const out: CardOverrides = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== "object") continue;
    const o: Record<string, unknown> = {};
    for (const k of OVERRIDE_KEYS) {
      const x = (v as Record<string, unknown>)[k];
      if (k === "visible" ? typeof x === "boolean" : k === "text" ? typeof x === "string" : typeof x === "number" && Number.isFinite(x)) {
        o[k] = x;
      }
    }
    if (Object.keys(o).length) out[id] = o as ElementOverride;
  }
  return out;
}

/** Vorlage + Anpassungen → Definition dieses Releases */
export function applyOverrides(def: CardDefinition, ov: CardOverrides): CardDefinition {
  return {
    ...def,
    elements: def.elements.map((e) => {
      const o = ov[e.id];
      if (!o) return e;
      const { text, ...geo } = o;
      return { ...e, ...geo, ...(e.type === "text" && text !== undefined ? { text } : {}) } as CardElement;
    }),
  };
}

/** Bearbeitete Definition gegen die Vorlage → nur die Abweichungen */
export function diffOverrides(template: CardDefinition, edited: CardDefinition): CardOverrides {
  const out: CardOverrides = {};
  const byId = new Map(edited.elements.map((e) => [e.id, e]));
  for (const t of template.elements) {
    const e = byId.get(t.id);
    if (!e) continue;
    const o: Record<string, unknown> = {};
    for (const k of OVERRIDE_KEYS) {
      if (k === "text" && t.type !== "text") continue;
      const a = (t as unknown as Record<string, unknown>)[k];
      const b = (e as unknown as Record<string, unknown>)[k];
      if (typeof a === "number" && typeof b === "number" ? Math.abs(a - b) > 1e-6 : a !== b) o[k] = b;
    }
    if (Object.keys(o).length) out[t.id] = o as ElementOverride;
  }
  return out;
}

/** auf 0,1 mm bzw. 0,1° runden */
export const round1 = (v: number) => Math.round(v * 10) / 10;

/**
 * Eine Änderung an einem Element in die Anpassungen einrechnen. Werte gleich
 * der Vorlage fallen weg, ebenso ein Element ohne Abweichung. Anpassungen für
 * Elemente, die die Vorlage nicht (mehr) hat, bleiben unberührt.
 */
export function setOverride(
  template: CardDefinition,
  ov: CardOverrides,
  id: string,
  patch: Partial<Record<OverrideKey, unknown>>,
): CardOverrides {
  const picked: Record<string, unknown> = {};
  for (const k of OVERRIDE_KEYS) if (k in patch) picked[k] = patch[k];
  const edited = applyOverrides(template, { ...ov, [id]: { ...ov[id], ...picked } as ElementOverride });
  const own = diffOverrides(template, edited)[id];
  const next = { ...ov };
  delete next[id];
  if (own) next[id] = own;
  return next;
}
