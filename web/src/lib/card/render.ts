// Card Designer: zeichnet eine Karte mit Konva. Derselbe Code dient dem
// Editor (Elemente verschiebbar, Platzhalter sichtbar), der Kartenvorschau
// für die Galerie und dem Export in Originalgröße.
//
// Die Karte wird in mm aufgebaut. Der Aufrufer skaliert die Gruppe auf
// Pixel (Editor: Zoom, Export: 300 dpi).

import Konva from "konva";
import {
  LOGO_SOURCES,
  followShifts,
  PT_MM,
  resolveColor,
  logoBox,
  resolveText,
  type CardData,
  type CardElement,
  type CardOutline,
  type CardSpec,
  type Fit,
  type LogoSource,
  type PatternFit,
  type ShapeElement,
  type TextElement,
} from "@/lib/card/model";
import { fontStyle } from "@/lib/card/fonts";

export interface CardImages {
  /** Bilder der Vorlage nach Dateiname */
  assets: Record<string, HTMLImageElement>;
  logos: Partial<Record<LogoSource, HTMLImageElement>>;
  photo?: HTMLImageElement;
  /** Bandhintergrund der Serie */
  pattern?: HTMLImageElement;
}

// ---------------------------------------------------------------------------
// Bilder laden
// ---------------------------------------------------------------------------

const cache = new Map<string, Promise<HTMLImageElement | null>>();

/** Schlüssel ohne File-Token: Der Token wechselt alle paar Minuten, die Datei nicht. */
function cacheKey(url: string): string {
  try {
    const u = new URL(url, window.location.href);
    u.searchParams.delete("token");
    return u.toString();
  } catch {
    return url;
  }
}

export function loadImage(url: string): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  const key = cacheKey(url);
  let p = cache.get(key);
  if (!p) {
    p = new Promise((resolve) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => resolve(img);
      img.onerror = () => {
        cache.delete(key);
        resolve(null);
      };
      img.src = url;
    });
    cache.set(key, p);
  }
  return p;
}

/** Alle Bilder, die eine Karte braucht. Fehlende bleiben leer. */
export async function loadCardImages(
  spec: CardSpec,
  data: CardData,
  assetUrl: (name: string) => string,
): Promise<CardImages> {
  const def = spec.definition;
  const names = new Set<string>();
  if (def.background.image) names.add(def.background.image);
  for (const e of def.elements) if (e.type === "image" && e.asset) names.add(e.asset);

  const out: CardImages = { assets: {}, logos: {} };
  await Promise.all([
    ...[...names].map(async (n) => {
      const img = await loadImage(assetUrl(n));
      if (img) out.assets[n] = img;
    }),
    ...LOGO_SOURCES.map(async ({ value }) => {
      const img = await loadImage(data.logos[value] ?? "");
      if (img) out.logos[value] = img;
    }),
    (async () => {
      out.photo = (await loadImage(data.photo)) ?? undefined;
    })(),
    (async () => {
      out.pattern = def.elements.some((e) => e.type === "shape" && e.pattern)
        ? ((await loadImage(data.series.pattern)) ?? undefined)
        : undefined;
    })(),
  ]);
  return out;
}

// ---------------------------------------------------------------------------
// Aufbau
// ---------------------------------------------------------------------------

export interface BuildOptions {
  /** Editor: Elemente ziehbar, leere Bild- und Logo-Rahmen sichtbar */
  editing: boolean;
  /** false: nicht auf Umriss bzw. Kartenrand zuschneiden (Editor zeigt Überstand blass) */
  clip?: boolean;
}

export const FLAME_COLOR = { th: "#C9CED6", sth: "#E8B931" } as const;
const FLAME_PATH = "M12 5c2 3 4 4 4 8a4 4 0 0 1-8 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-4 0-7z";
const HINT = "#8A97A8";

/** Pfad d mit dem Ausschnitt x/y/pw/ph, gestreckt auf w × h */
function scaledPath(d: string, x: number, y: number, pw: number, ph: number, w: number, h: number): Path2D {
  const p = new Path2D();
  p.addPath(new Path2D(d), new DOMMatrix().scale(w / pw, h / ph).translate(-x, -y));
  return p;
}

/** Umriss als Path2D in mm, auf die Kartengröße skaliert */
export function outlinePath(o: CardOutline, width: number, height: number): Path2D {
  return scaledPath(o.path, o.x, o.y, o.width, o.height, width, height);
}

/** Karte als Konva-Gruppe in mm (0,0 = linke obere Ecke der Karte) */
export function buildCard(spec: CardSpec, data: CardData, images: CardImages, opts: BuildOptions): Konva.Group {
  const { width, height, definition: def } = spec;
  const card = new Konva.Group({ name: "card" });
  if (opts.clip !== false) {
    if (def.outline) {
      const path = outlinePath(def.outline, width, height);
      const rule: CanvasFillRule = def.outline.evenOdd ? "evenodd" : "nonzero";
      card.clipFunc(() => [path, rule]);
    } else {
      card.clip({ x: 0, y: 0, width, height });
    }
  }

  card.add(new Konva.Rect({ width, height, fill: def.background.color || "#FFFFFF", listening: false }));
  const bg = def.background.image ? images.assets[def.background.image] : undefined;
  if (bg) card.add(fitted(bg, width, height, def.background.fit));

  const ctx: Ctx = { data, images, opts, cardWidth: width };
  const shifts = cardShifts(spec, data, images);
  for (const e of def.elements) {
    if (!e.visible) continue;
    const dy = shifts.get(e.id) ?? 0;
    // Die Zeichenfläche rechnet die Verschiebung beim Ziehen wieder heraus (cardShifts)
    const node = buildElement(dy ? { ...e, y: e.y + dy } : e, ctx);
    if (node) card.add(node);
  }
  return card;
}

/**
 * Ist das Element auf dieser Karte leer? Ausgeblendet, Logo oder Bild fehlt,
 * Text ohne Inhalt, Form ohne Pfad, Flamme ohne TH/STH. Fotobereich, Rechteck
 * und Ellipse sind nie leer. Bei Musterwerten gelten fehlende Logos als da.
 */
export function isElementEmpty(e: CardElement, data: CardData, images: CardImages): boolean {
  if (!e.visible) return true;
  switch (e.type) {
    case "logo":
      return !images.logos[e.source] && !data.sample;
    case "image":
      return !(e.asset && images.assets[e.asset]);
    case "text":
      return resolveText(e.text, data.fields).trim() === "";
    case "shape":
      return !e.path;
    case "flame":
      return data.status !== "th" && data.status !== "sth";
    default:
      return false;
  }
}

/** Verschiebung je Element durch Nachrücken (mm, nur ≠ 0) */
export function cardShifts(spec: CardSpec, data: CardData, images: CardImages): Map<string, number> {
  const els = spec.definition.elements;
  if (!els.some((e) => e.follow)) return new Map();
  const byId = new Map(els.map((e) => [e.id, e]));
  return followShifts(els, (id) => isElementEmpty(byId.get(id)!, data, images));
}

/** Was jedes Element zum Zeichnen braucht */
interface Ctx {
  data: CardData;
  images: CardImages;
  opts: BuildOptions;
  cardWidth: number;
}

function buildElement(e: CardElement, ctx: Ctx): Konva.Group | null {
  const { opts } = ctx;
  const { width: w, height: h } = e;
  const g = new Konva.Group({
    id: e.id,
    name: "element",
    x: e.x,
    y: e.y,
    rotation: e.rotation,
    opacity: e.opacity,
    draggable: opts.editing && !e.locked,
    listening: opts.editing,
  });
  // Unsichtbare Fläche in Größe des Rahmens: Klickfläche und Maß für den Transformer
  g.add(new Konva.Rect({ name: "frame", width: w, height: h, fill: "transparent" }));
  if (!e.skewX && !e.skewY) return fillElement(g, e, ctx);
  // Neigung nur am Inhalt, um die Mitte des Rahmens. Der Rahmen bleibt gerade,
  // damit Transformer und Fangen weiter mit Breite × Höhe rechnen.
  const content = new Konva.Group({
    x: w / 2,
    y: h / 2,
    offsetX: w / 2,
    offsetY: h / 2,
    skewX: Math.tan((e.skewX * Math.PI) / 180),
    skewY: Math.tan((e.skewY * Math.PI) / 180),
    listening: false,
  });
  if (!fillElement(content, e, ctx)) return null;
  g.add(content);
  return g;
}

/** Inhalt eines Elements im Rahmen 0,0 – w×h in die Gruppe g. null = nichts zeichnen. */
function fillElement<G extends Konva.Group>(g: G, e: CardElement, ctx: Ctx): G | null {
  const { data, images, opts } = ctx;
  const { width: w, height: h } = e;

  switch (e.type) {
    case "rect":
      g.add(new Konva.Rect({
        width: w,
        height: h,
        fill: e.fill,
        stroke: e.stroke,
        strokeWidth: e.strokeWidth,
        strokeEnabled: e.strokeWidth > 0,
        cornerRadius: Math.min(e.cornerRadius, w / 2, h / 2),
        listening: false,
      }));
      break;
    case "ellipse":
      g.add(new Konva.Ellipse({
        x: w / 2,
        y: h / 2,
        radiusX: w / 2,
        radiusY: h / 2,
        fill: e.fill,
        stroke: e.stroke,
        strokeWidth: e.strokeWidth,
        strokeEnabled: e.strokeWidth > 0,
        listening: false,
      }));
      break;
    case "text":
      g.add(textNode(e, resolveText(e.text, data.fields), resolveColor(e.fill, e.fillSource, data.series)));
      break;
    case "shape":
      if (e.path) shapeNodes(g, e, ctx);
      else if (opts.editing) g.add(placeholderBox(w, h, "Form"));
      break;
    case "image": {
      const img = e.asset ? images.assets[e.asset] : undefined;
      if (img) g.add(fitted(img, w, h, e.fit));
      else if (opts.editing) g.add(placeholderBox(w, h, "Bild"));
      break;
    }
    case "logo": {
      const img = images.logos[e.source];
      const box = img ? logoBox(e, img.naturalWidth, img.naturalHeight) : null;
      // Höhe fest: ohne Zuschnitt, darf über den Rahmen hinausragen
      if (img && box) g.add(new Konva.Image({ image: img, ...box, listening: false }));
      else if (img) g.add(fitted(img, w, h, e.sizing === "height" ? "contain" : e.fit));
      else if (opts.editing) {
        const label = LOGO_SOURCES.find((s) => s.value === e.source)?.label ?? "";
        g.add(placeholderBox(w, h, `Logo ${label}`));
      }
      break;
    }
    case "photo": {
      const r = Math.min(e.cornerRadius, w / 2, h / 2);
      g.add(new Konva.Rect({ width: w, height: h, fill: e.fill, cornerRadius: r, listening: false }));
      const p = Math.max(0, Math.min(e.padding, w / 2 - 1, h / 2 - 1));
      if (data.photo && images.photo) {
        const inner = fitted(images.photo, w - 2 * p, h - 2 * p, e.fit);
        inner.position({ x: p, y: p });
        g.add(inner);
      } else if (opts.editing) {
        const ph = placeholderBox(w - 2 * p, h - 2 * p, "Foto");
        ph.position({ x: p, y: p });
        g.add(ph);
      }
      if (e.strokeWidth > 0) {
        g.add(new Konva.Rect({
          width: w,
          height: h,
          stroke: e.stroke,
          strokeWidth: e.strokeWidth,
          cornerRadius: r,
          listening: false,
        }));
      }
      break;
    }
    case "flame": {
      const tone = data.status === "th" || data.status === "sth" ? data.status : null;
      // Nur bei TH/STH. Im Editor bleibt die Position blass sichtbar.
      if (!tone && !opts.editing) return null;
      const s = Math.min(w, h) / 24;
      const color = FLAME_COLOR[tone ?? "th"];
      const icon = new Konva.Group({
        x: (w - 24 * s) / 2,
        y: (h - 24 * s) / 2,
        scaleX: s,
        scaleY: s,
        opacity: tone ? 1 : 0.3,
        listening: false,
      });
      icon.add(new Konva.Circle({ x: 12, y: 12, radius: 11, fill: "rgba(0,0,0,0.35)", stroke: color, strokeWidth: 2 }));
      icon.add(new Konva.Path({ data: FLAME_PATH, fill: color }));
      g.add(icon);
      break;
    }
  }
  return g;
}

/**
 * Form: Fläche, darüber der Bandhintergrund der Serie (auf die Form
 * zugeschnitten), oben die Kontur. Gezeichnet wird ein Path2D direkt, damit
 * die Kontur trotz ungleicher Streckung überall gleich dick (mm) bleibt.
 */
function shapeNodes(g: Konva.Group, e: ShapeElement, { data, images, cardWidth }: Ctx) {
  const { width: w, height: h } = e;
  const path = scaledPath(e.path, e.pathX, e.pathY, e.pathWidth, e.pathHeight, w, h);
  const rule: CanvasFillRule = e.evenOdd ? "evenodd" : "nonzero";
  const fill = resolveColor(e.fill, e.fillSource, data.series);
  if (fill) {
    g.add(new Konva.Shape({
      listening: false,
      sceneFunc: (c) => {
        c.setAttr("fillStyle", fill);
        c.fill(path, rule);
      },
    }));
  }
  if (e.pattern && images.pattern) {
    const clip = new Konva.Group({ listening: false, clipFunc: () => [path, rule] });
    clip.add(patternNode(images.pattern, e, e.patternFit, cardWidth));
    g.add(clip);
  }
  if (e.strokeWidth > 0) {
    g.add(new Konva.Shape({
      listening: false,
      sceneFunc: (c) => {
        c.setAttr("strokeStyle", e.stroke);
        c.setAttr("lineWidth", e.strokeWidth);
        c.setAttr("lineJoin", "miter");
        c.stroke(path);
      },
    }));
  }
}

/**
 * Bandhintergrund: im Rahmen wie ein Bild oder „wie auf der Karte“ (Bild in
 * Kartenbreite, linke obere Ecke auf der Karte; für SVGs im Kartenraster des
 * Vorgängerprojekts, gilt für Formen ohne Drehung).
 */
function patternNode(img: HTMLImageElement, e: ShapeElement, fit: PatternFit, cardWidth: number): Konva.Group | Konva.Image {
  if (fit !== "card") return fitted(img, e.width, e.height, fit);
  const iw = img.naturalWidth || cardWidth;
  const ih = img.naturalHeight || cardWidth;
  const s = cardWidth / iw;
  return new Konva.Image({ image: img, x: -e.x, y: -e.y, width: cardWidth, height: ih * s, listening: false });
}

function textNode(e: TextElement, raw: string, fill: string): Konva.Text {
  const text = e.uppercase ? raw.toUpperCase() : raw;
  const base = {
    text,
    fontFamily: e.font,
    fontStyle: fontStyle(e.italic, e.fontWeight),
    fill,
    align: e.align,
    verticalAlign: e.verticalAlign,
    lineHeight: e.lineHeight,
    stroke: e.stroke,
    strokeWidth: e.strokeWidth,
    strokeEnabled: e.strokeWidth > 0,
    fillAfterStrokeEnabled: true,
    listening: false,
  };
  let size = e.fontSize * PT_MM;
  if (e.shrink && text) {
    // Einzeilig (je Absatz) und so lange kleiner, bis der Text in den Rahmen passt
    for (let i = 0; i < 4; i++) {
      const probe = new Konva.Text({ ...base, fontSize: size, letterSpacing: e.letterSpacing * PT_MM * (size / (e.fontSize * PT_MM)), wrap: "none" });
      const f = Math.min(1, e.width / Math.max(probe.width(), 1e-6), e.height / Math.max(probe.height(), 1e-6));
      probe.destroy();
      if (f >= 0.999) break;
      size *= f * 0.995;
    }
  }
  return new Konva.Text({
    ...base,
    fontSize: size,
    letterSpacing: e.letterSpacing * PT_MM * (size / (e.fontSize * PT_MM)),
    width: e.width,
    height: e.height,
    wrap: e.shrink ? "none" : "word",
  });
}

/** Bild im Rahmen w×h: einpassen, füllen (beschnitten) oder strecken */
function fitted(img: HTMLImageElement, w: number, h: number, fit: Fit): Konva.Group {
  // SVG ohne eigene Größe meldet 0 × 0: dann auf den Rahmen strecken
  const iw = img.naturalWidth || w;
  const ih = img.naturalHeight || h;
  const g = new Konva.Group({ listening: false, clipX: 0, clipY: 0, clipWidth: w, clipHeight: h });
  if (fit === "stretch" || !img.naturalWidth || !img.naturalHeight) {
    g.add(new Konva.Image({ image: img, width: w, height: h }));
    return g;
  }
  const s = fit === "cover" ? Math.max(w / iw, h / ih) : Math.min(w / iw, h / ih);
  g.add(new Konva.Image({ image: img, x: (w - iw * s) / 2, y: (h - ih * s) / 2, width: iw * s, height: ih * s }));
  return g;
}

/** Gestrichelter Rahmen mit Beschriftung für leere Bild- und Logo-Plätze */
function placeholderBox(w: number, h: number, label: string): Konva.Group {
  const g = new Konva.Group({ listening: false });
  g.add(new Konva.Rect({ width: w, height: h, stroke: HINT, strokeWidth: 0.3, dash: [1.5, 1], fill: "rgba(7,9,12,0.25)" }));
  const size = Math.max(1.5, Math.min(3.2, h / 3, w / Math.max(label.length * 0.7, 1)));
  g.add(new Konva.Text({
    width: w,
    height: h,
    text: label.toUpperCase(),
    fontFamily: "IBM Plex Mono",
    fontSize: size,
    letterSpacing: size * 0.08,
    fill: "#E6EDF5",
    align: "center",
    verticalAlign: "middle",
  }));
  return g;
}

// ---------------------------------------------------------------------------
// Ausgabe als Bild
// ---------------------------------------------------------------------------

/** Karte als Canvas mit pxPerMm Pixeln je mm (300 dpi ≈ 11,81) */
export function renderToCanvas(spec: CardSpec, data: CardData, images: CardImages, pxPerMm: number): HTMLCanvasElement {
  const container = document.createElement("div");
  const width = Math.round(spec.width * pxPerMm);
  const height = Math.round(spec.height * pxPerMm);
  const stage = new Konva.Stage({ container, width, height });
  try {
    const layer = new Konva.Layer({ listening: false });
    stage.add(layer);
    const card = buildCard(spec, data, images, { editing: false });
    card.scale({ x: width / spec.width, y: height / spec.height });
    layer.add(card);
    return layer.toCanvas({ pixelRatio: 1 });
  } finally {
    stage.destroy();
  }
}

export function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Bild konnte nicht erzeugt werden."))), type, quality),
  );
}
