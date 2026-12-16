// Card Designer: Datenmodell einer Kartenvorlage und der Anpassungen je
// Release. Reine Logik ohne Abhängigkeiten (Tests: web/tests/card.test.mjs).
//
// Einheiten: Positionen und Größen in mm, Schriftgröße in pt, Drehung in Grad
// um die linke obere Ecke, Neigung in Grad um die Mitte des Rahmens. Die Reihenfolge der Elemente ist die
// Zeichenreihenfolge (das letzte liegt oben).

export const PT_MM = 25.4 / 72;

export type Fit = "contain" | "cover" | "stretch";
export type LogoSource = "category" | "series" | "subseries" | "licensor" | "brand";
export type CardStatus = "normal" | "th" | "sth" | "chase" | "limited";
/** Woher eine Farbe kommt: fest aus der Vorlage oder von der Serie (feste Farbe als Ersatz) */
export type ColorSource = "fixed" | "series_band" | "series_text";
/** Lage des Bandhintergrunds: im Rahmen wie ein Bild oder wie auf der ganzen Karte */
export type PatternFit = Fit | "card";

export interface ElementBase {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  /**
   * Neigung in Grad um die Mitte des Rahmens (wie CSS skewX/skewY):
   * skewX verschiebt unten nach rechts (positiv) bzw. links, skewY senkt die
   * rechte Seite (positiv) bzw. hebt sie (negativ, z. B. −3° für die Nr. im
   * Serienband). Der Rahmen selbst bleibt gerade.
   */
  skewX: number;
  skewY: number;
  opacity: number;
  visible: boolean;
  locked: boolean;
  /**
   * Nachrücken: ID des Elements, unter dem dieses steht ("" = keins). Ist es
   * auf der Karte leer (kein Logo, leerer Text, ausgeblendet …), rückt dieses
   * Element an seine Oberkante; verschiebt es sich, wandert dieses mit.
   */
  follow: string;
}

/** Grenze der Neigung in Grad (tan wächst gegen 90° ins Unendliche) */
export const SKEW_MAX = 60;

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
  fillSource: ColorSource;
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

/**
 * Größe des Logos: im Rahmen (einpassen, füllen, strecken) oder mit der Höhe
 * des Rahmens und der Breite aus dem Seitenverhältnis des Logos. Dann darf es
 * seitlich über den Rahmen (und das Serienband) hinausragen.
 */
export type LogoSizing = "frame" | "height";

export interface LogoElement extends ElementBase {
  type: "logo";
  source: LogoSource;
  /** nur bei sizing "frame" */
  fit: Fit;
  sizing: LogoSizing;
  /** bei sizing "height": Anker im Rahmen (links bündig, mittig, rechts bündig) */
  align: "left" | "center" | "right";
  /** bei sizing "height": größte Breite in mm, 0 = ohne Grenze. Breitere Logos werden kleiner (mittig in der Höhe). */
  maxWidth: number;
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

/**
 * Vektorform aus einem SVG-Pfad (Serienband, Reiter …). Der Pfad hat eigene
 * Einheiten; der Ausschnitt pathX/pathY/pathWidth/pathHeight wird auf den
 * Rahmen gestreckt.
 */
export interface ShapeElement extends ElementBase {
  type: "shape";
  /** Herkunft, z. B. „Serienband 2024“ oder der Dateiname */
  shapeName: string;
  /** SVG-Pfaddaten (d), "" = noch keine Form */
  path: string;
  pathX: number;
  pathY: number;
  pathWidth: number;
  pathHeight: number;
  evenOdd: boolean;
  fill: string;
  fillSource: ColorSource;
  stroke: string;
  /** mm, 0 = keine Kontur */
  strokeWidth: number;
  /** Bandhintergrund der Serie in die Form legen */
  pattern: boolean;
  patternFit: PatternFit;
}

export type CardElement =
  | ShapeElement
  | TextElement
  | ImageElement
  | LogoElement
  | PhotoElement
  | FlameElement
  | RectElement
  | EllipseElement;

export type ElementType = CardElement["type"];

/**
 * Umriss der Karte (Stanzform). Der Pfad hat eigene Einheiten und wird auf
 * die Kartengröße skaliert (width × height des Pfads → Breite × Höhe der
 * Karte). Alles außerhalb bleibt transparent.
 */
export interface CardOutline {
  /** Anzeigename, z. B. „Mainline Short Card“ oder der Dateiname */
  name: string;
  /** SVG-Pfaddaten (d) */
  path: string;
  /** Ursprung und Größe des Pfads in seinen Einheiten (viewBox) */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Füllregel evenodd statt nonzero (Löcher in der Form) */
  evenOdd: boolean;
}

export interface CardDefinition {
  version: 1;
  background: { color: string; image: string; fit: Fit };
  /** null = Rechteck */
  outline: CardOutline | null;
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

/** Gestaltung aus der Serie: Farben als #RRGGBB, Bandhintergrund als URL ("" = keine Angabe) */
export interface SeriesStyle {
  band: string;
  text: string;
  pattern: string;
}

/** Inhalt einer Karte: Texte, Status, Bilder als URL ("" = keins) */
export interface CardData {
  fields: Partial<Record<PlaceholderKey, string>>;
  status: CardStatus;
  logos: Partial<Record<LogoSource, string>>;
  photo: string;
  series: SeriesStyle;
  /** Musterwerte: fehlende Logos gelten beim Nachrücken als vorhanden (Platzhalter), damit beim Gestalten nichts übereinanderliegt */
  sample?: boolean;
}

export function sampleData(status: CardStatus = "th"): CardData {
  const fields: CardData["fields"] = {};
  for (const p of PLACEHOLDERS) fields[p.key] = p.sample;
  return { fields, status, logos: {}, photo: "", series: { band: "", text: "", pattern: "" }, sample: true };
}

export const COLOR_SOURCES: { value: ColorSource; label: string }[] = [
  { value: "fixed", label: "Fest" },
  { value: "series_band", label: "Bandfarbe der Serie" },
  { value: "series_text", label: "Schriftfarbe der Serie" },
];

/** Farbe eines Elements: von der Serie, wenn gewählt und gesetzt, sonst die feste */
export function resolveColor(fill: string, source: ColorSource, series: SeriesStyle): string {
  const v = source === "series_band" ? series.band : source === "series_text" ? series.text : "";
  return v || fill;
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
  short: { width: 108, height: 109 },
  box: { width: 90, height: 140 },
  clamshell: { width: 108, height: 165 },
  none: { width: 108, height: 165 },
};

// ---------------------------------------------------------------------------
// Kartenumriss
// ---------------------------------------------------------------------------

/**
 * Umriss der Mainline Short Card aus dem Vorgängerprojekt: Pfad aus
 * blister.svg (727 × 684), die abgerundeten unteren Ecken aus blister.png
 * nachgemessen (Bézier, rechts etwas größer als links, Abweichung ≈ 1 px bei
 * 1514 px Breite). Gleichmäßig auf 108 mm Breite skaliert und unten
 * verlängert, damit die Karte 108 × 109 mm misst und der Aufhänger nicht
 * verzerrt wird.
 */
export const MAINLINE_SHORT_OUTLINE: CardOutline = {
  name: "Mainline Short Card",
  path:
    "M.74,67.33L74.67.58c.42-.38.96-.58,1.52-.58h410.27c.59,0,1.15.23,1.57.64l13.71,13.27c.44.43.69,1.02.69,1.64" +
    "v80.59c0,.64-.27,1.26-.75,1.69l-10.29,9.29c-.42.38-.96.58-1.52.58h-88.89c-9.53,0-17.25-7.75-17.25-17.3v-7.71" +
    "c0-11.1-8.98-20.1-20.05-20.1h0c-11.52,0-20.86,9.38-20.83,20.93l.09,45.32c.02,12.35,10.01,22.34,22.33,22.34h249" +
    "c.56,0,1.1-.21,1.52-.58l41.73-37.67c1.49-1.34,3.42-2.09,5.43-2.09h57.11c3.83,0,6.93,3.11,6.93,6.95" +
    "v579.36c0,24.14,-12.9,36.58,-37.93,36.58H34.09c-25.23,0,-34.09,-8.26,-34.09,-31.77V69.02" +
    "c0-.64.27-1.26.75-1.69Z",
  x: 0,
  y: 0,
  width: 727,
  height: 733.73,
  evenOdd: false,
};

// ---------------------------------------------------------------------------
// Formen (Element „Form“)
// ---------------------------------------------------------------------------

/**
 * Raster der Vorlagen: 727 Einheiten = Kartenbreite, wie im Vorgängerprojekt
 * und in MAINLINE_SHORT_OUTLINE (gleichmäßig skaliert, Unterkante 733,73).
 */
export const SHAPE_RASTER = 727;

export interface ShapePreset {
  value: string;
  label: string;
  /** Elementname beim Einfügen */
  name: string;
  path: string;
  /** umschließende Box im Raster */
  x: number;
  y: number;
  width: number;
  height: number;
  fill: string;
  fillSource: ColorSource;
}

const TAB_OLD = "M665 119H727V166H608Z";
const TAB_NEW = "M660.5 110.4H721.2Q727 110.4 727 116.2V150.7H614Z";

/**
 * Serienband rechts (Form je Jahrgang, Farbe von der Serie) und Reiter für
 * die Kollektionsnr. oben rechts (Farbe je Jahrgang). Bänder aus
 * 2021_collection.svg und 2024_collection.svg bis zur Unterkante der Short
 * Card verlängert, Reiter aus den series-number-PNGs nachgezeichnet.
 */
export const SHAPE_PRESETS: ShapePreset[] = [
  {
    value: "band_2021",
    label: "Serienband 2021 (breiter Kopf)",
    name: "Serienband",
    path: "M727 210.94V733.73H673.13L673.12 266.59L631.81 274.05L631.83 229.99Z",
    x: 631.81, y: 210.94, width: 95.19, height: 522.79,
    fill: "#FFFFFF",
    fillSource: "series_band",
  },
  {
    value: "band_2024",
    label: "Serienband 2024 (schmal)",
    name: "Serienband",
    path: "M727 238.69V733.73H661V244.69Z",
    x: 661, y: 238.69, width: 66, height: 495.04,
    fill: "#FFFFFF",
    fillSource: "series_band",
  },
  { value: "tab_2017", label: "Reiter 2017 (orange)", name: "Reiter", path: TAB_OLD, x: 608, y: 119, width: 119, height: 47, fill: "#D55626", fillSource: "fixed" },
  { value: "tab_2018", label: "Reiter 2018–2022 (weiß)", name: "Reiter", path: TAB_OLD, x: 608, y: 119, width: 119, height: 47, fill: "#FFFFFF", fillSource: "fixed" },
  {
    value: "tab_2020",
    label: "Reiter 2020 (orange, Balken)",
    name: "Reiter",
    path: "M660.5 110.4H721.2Q727 110.4 727 116.2V188.6H476.5V150.7H614Z",
    x: 476.5, y: 110.4, width: 250.5, height: 78.2,
    fill: "#E84E1B",
    fillSource: "fixed",
  },
  { value: "tab_2023", label: "Reiter 2023 (blau)", name: "Reiter", path: TAB_NEW, x: 614, y: 110.4, width: 113, height: 40.3, fill: "#359ED9", fillSource: "fixed" },
  { value: "tab_2024", label: "Reiter 2024 (weiß)", name: "Reiter", path: TAB_NEW, x: 614, y: 110.4, width: 113, height: 40.3, fill: "#FFFFFF", fillSource: "fixed" },
];

/** Werte eines Form-Elements aus einer Vorlage, an der Stelle auf einer Karte dieser Breite */
export function shapeFromPreset(p: ShapePreset, cardWidth: number): Partial<ShapeElement> {
  const k = cardWidth / SHAPE_RASTER;
  return {
    name: p.name,
    shapeName: p.label,
    path: p.path,
    pathX: p.x,
    pathY: p.y,
    pathWidth: p.width,
    pathHeight: p.height,
    evenOdd: false,
    fill: p.fill,
    fillSource: p.fillSource,
    x: round1(p.x * k),
    y: round1(p.y * k),
    width: round1(p.width * k),
    height: round1(p.height * k),
  };
}

type Box = { x: number; y: number; width: number; height: number };

/**
 * Lage einer Form aus einer SVG-Datei. Hat die viewBox etwa das
 * Seitenverhältnis der Karte (±15 %), ist das SVG im Kartenraster gezeichnet
 * (wie im Vorgängerprojekt): Die Form kommt an ihre Stelle, gleichmäßig auf
 * die Kartenbreite skaliert. Sonst bleibt sie im bisherigen Rahmen (Lage und
 * Breite), die Höhe folgt dem Seitenverhältnis der Form.
 */
export function placeSvgShape(view: Box, box: Box, card: { width: number; height: number }, frame: { x: number; y: number; width: number }): Box {
  const ratio = card.width / card.height;
  if (Math.abs(view.width / view.height - ratio) / ratio <= 0.15) {
    const k = card.width / view.width;
    return {
      x: round1((box.x - view.x) * k),
      y: round1((box.y - view.y) * k),
      width: round1(box.width * k),
      height: round1(box.height * k),
    };
  }
  return { x: frame.x, y: frame.y, width: frame.width, height: round1((frame.width * box.height) / box.width) };
}

export const OUTLINE_PRESETS: { value: string; outline: CardOutline }[] = [
  { value: "mainline_short", outline: MAINLINE_SHORT_OUTLINE },
];

/** Umriss, mit dem eine neue Vorlage dieses Kartentyps startet */
export function defaultOutline(cardType: string): CardOutline | null {
  return cardType === "short" ? MAINLINE_SHORT_OUTLINE : null;
}

/** Nur Zeichen der SVG-Pfadsyntax, keine Riesenpfade */
export function isPathData(d: string): boolean {
  return d.length > 0 && d.length <= 200_000 && /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s+-]+$/.test(d) && /^\s*[Mm]/.test(d);
}

export function parseOutline(raw: unknown): CardOutline | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const path = typeof o.path === "string" ? o.path.trim() : "";
  const width = num(o.width, 0);
  const height = num(o.height, 0);
  if (!isPathData(path) || width <= 0 || height <= 0) return null;
  return {
    name: typeof o.name === "string" && o.name.trim() ? o.name.trim().slice(0, 120) : "Eigene Kontur",
    path,
    x: num(o.x, 0),
    y: num(o.y, 0),
    width,
    height,
    evenOdd: o.evenOdd === true,
  };
}

/** "10,20 30 40" → "M10 20L30 40Z" (Polygon geschlossen, Polylinie auch: Umriss ist eine Fläche) */
export function pointsToPath(points: string): string {
  const n = points.trim().split(/[\s,]+/).map(Number);
  if (n.length < 4 || n.some((v) => !Number.isFinite(v))) return "";
  const pairs: string[] = [];
  for (let i = 0; i + 1 < n.length; i += 2) pairs.push(`${n[i]} ${n[i + 1]}`);
  return `M${pairs.join("L")}Z`;
}

export function rectToPath(x: number, y: number, w: number, h: number): string {
  if (!(w > 0 && h > 0)) return "";
  return `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
}

/** viewBox "minX minY w h" bzw. width/height (ohne Einheit oder px/mm/pt) */
export function svgSize(viewBox: string | null, width: string | null, height: string | null): { x: number; y: number; w: number; h: number } | null {
  const vb = (viewBox ?? "").trim().split(/[\s,]+/).map(Number);
  if (vb.length === 4 && vb.every(Number.isFinite) && vb[2] > 0 && vb[3] > 0) return { x: vb[0], y: vb[1], w: vb[2], h: vb[3] };
  const w = parseFloat(width ?? "");
  const h = parseFloat(height ?? "");
  return w > 0 && h > 0 ? { x: 0, y: 0, w, h } : null;
}

/**
 * Weicht das Seitenverhältnis von Umriss und Karte ab (mehr als 1 %), wird der
 * Umriss verzerrt. Liefert dann die Höhe, die zur Breite passt, sonst null.
 */
export function outlineFitHeight(o: CardOutline, width: number, height: number): number | null {
  const fit = Math.round(((width * o.height) / o.width) * 10) / 10;
  return Math.abs(fit - height) / height > 0.01 ? fit : null;
}

/**
 * Lage des Logos im Rahmen (mm, relativ zur linken oberen Ecke des Rahmens)
 * bei sizing "height": Höhe des Rahmens, Breite aus dem Seitenverhältnis,
 * waagerecht nach align verankert. x darf negativ bzw. die Breite größer als
 * der Rahmen sein. null, wenn das Bild keine eigene Größe meldet (SVG ohne
 * width/height) oder das Element den Rahmen nutzt.
 */
export function logoBox(
  e: Pick<LogoElement, "sizing" | "align" | "maxWidth" | "width" | "height">,
  imgWidth: number,
  imgHeight: number,
): { x: number; y: number; width: number; height: number } | null {
  if (e.sizing !== "height" || !(imgWidth > 0) || !(imgHeight > 0)) return null;
  let height = e.height;
  let width = (height * imgWidth) / imgHeight;
  if (e.maxWidth > 0 && width > e.maxWidth) {
    height *= e.maxWidth / width;
    width = e.maxWidth;
  }
  const x = e.align === "left" ? 0 : e.align === "right" ? e.width - width : (e.width - width) / 2;
  return { x, y: (e.height - height) / 2, width, height };
}

// ---------------------------------------------------------------------------
// Nachrücken
// ---------------------------------------------------------------------------

/**
 * Senkrechte Verschiebung (mm) je Element durch Nachrücken. Steht ein Element
 * unter einem leeren, rückt es an dessen (selbst schon verschobene)
 * Oberkante; unter einem nicht leeren wandert es mit dessen Verschiebung.
 * Ketten wirken über mehrere Stufen, Kreise zählen nicht. Nur Elemente mit
 * Verschiebung ≠ 0 stehen in der Map.
 */
export function followShifts(
  elements: readonly Pick<ElementBase, "id" | "y" | "follow">[],
  isEmpty: (id: string) => boolean,
): Map<string, number> {
  const byId = new Map(elements.map((e) => [e.id, e]));
  const memo = new Map<string, number>();
  const shift = (id: string, path: Set<string>): number => {
    const known = memo.get(id);
    if (known !== undefined) return known;
    const e = byId.get(id)!;
    const t = e.follow ? byId.get(e.follow) : undefined;
    let d = 0;
    if (t && !path.has(t.id)) {
      path.add(id);
      const base = shift(t.id, path);
      path.delete(id);
      d = isEmpty(t.id) ? t.y + base - e.y : base;
    }
    memo.set(id, d);
    return d;
  };
  const out = new Map<string, number>();
  for (const e of elements) {
    const d = shift(e.id, new Set());
    if (Math.abs(d) > 1e-9) out.set(e.id, d);
  }
  return out;
}

/** Würde „id folgt target“ einen Kreis schließen? (target steht schon unter id) */
export function followCreatesCycle(elements: readonly Pick<ElementBase, "id" | "follow">[], id: string, target: string): boolean {
  const byId = new Map(elements.map((e) => [e.id, e]));
  const seen = new Set<string>();
  for (let cur: string | undefined = target; cur; cur = byId.get(cur)?.follow) {
    if (cur === id) return true;
    if (seen.has(cur)) return false;
    seen.add(cur);
  }
  return false;
}

// ---------------------------------------------------------------------------
// Elemente anlegen und einlesen
// ---------------------------------------------------------------------------

export const ELEMENT_LABEL: Record<ElementType, string> = {
  shape: "Form",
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
  skewX: 0,
  skewY: 0,
  opacity: 1,
  visible: true,
  locked: false,
  follow: "",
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
    fillSource: "fixed",
    align: "left",
    verticalAlign: "middle",
    letterSpacing: 0,
    lineHeight: 1,
    stroke: "#000000",
    strokeWidth: 0,
  },
  image: { type: "image", asset: "", fit: "contain" },
  logo: { type: "logo", source: "category", fit: "contain", sizing: "height", align: "center", maxWidth: 0 },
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
  shape: {
    type: "shape",
    shapeName: "",
    path: "",
    pathX: 0,
    pathY: 0,
    pathWidth: 100,
    pathHeight: 100,
    evenOdd: false,
    fill: "#FFFFFF",
    fillSource: "fixed",
    stroke: "#000000",
    strokeWidth: 0,
    pattern: false,
    patternFit: "cover",
  },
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
  return { version: 1, background: { color: "#1F6FD1", image: "", fit: "cover" }, outline: null, elements: [] };
}

/** Erste Vorlage im Aufbau einer Mainline-Karte, als Ausgangspunkt */
export function starterDefinition(width: number, height: number, outline: CardOutline | null = null): CardDefinition {
  const m = 6;
  const w = width - 2 * m;
  return {
    version: 1,
    background: { color: "#1F6FD1", image: "", fit: "cover" },
    outline,
    elements: [
      newElement("logo", { name: "Logo Kategorie", source: "category", sizing: "frame", x: m, y: m, width: w * 0.55, height: 22 }),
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
const COLOR_SOURCE_VALUES = ["fixed", "series_band", "series_text"] as const;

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
    for (const k of ["skewX", "skewY"]) out[k] = Math.max(-SKEW_MAX, Math.min(SKEW_MAX, out[k] as number));
    if ("fit" in out) out.fit = oneOf(out.fit, FITS, "contain");
    if (type === "logo") {
      out.source = oneOf(out.source, LOGO_SOURCES.map((s) => s.value), "category");
      // Vorlagen von vor der Größenart passen das Logo in den Rahmen ein
      out.sizing = oneOf(e.sizing, ["frame", "height"] as const, "frame");
      out.align = oneOf(out.align, ["left", "center", "right"] as const, "center");
      out.maxWidth = Math.max(0, out.maxWidth as number);
    }
    if ("fillSource" in out) out.fillSource = oneOf(out.fillSource, COLOR_SOURCE_VALUES, "fixed");
    if (type === "shape") {
      out.patternFit = oneOf(out.patternFit, [...FITS, "card"] as const, "cover");
      out.path = (out.path as string).trim();
      if (!isPathData(out.path as string) || !((out.pathWidth as number) > 0) || !((out.pathHeight as number) > 0)) {
        Object.assign(out, { path: "", pathX: 0, pathY: 0, pathWidth: 100, pathHeight: 100 });
      }
    }
    if (type === "text") {
      out.align = oneOf(out.align, ["left", "center", "right"] as const, "left");
      out.verticalAlign = oneOf(out.verticalAlign, ["top", "middle", "bottom"] as const, "middle");
    }
    elements.push(out as unknown as CardElement);
  }
  // Nachrücken nur unter vorhandenen anderen Elementen
  const ids = new Set(elements.map((e) => e.id));
  for (const e of elements) if (e.follow === e.id || !ids.has(e.follow)) e.follow = "";
  return {
    version: 1,
    background: {
      color: str(bg.color, "#FFFFFF"),
      image: str(bg.image, ""),
      fit: oneOf(bg.fit, FITS, "cover"),
    },
    outline: parseOutline(src.outline),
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
