// Card Designer: Kartenumriss und Formen (Element „Form“) aus einer SVG-Datei lesen.
//
// Übernommen werden alle Pfade, Polygone, Polylinien und Rechtecke außerhalb
// von <defs>, <clipPath>, <mask> und unsichtbaren Gruppen. Sie ergeben
// zusammen einen Pfad. Die Größe kommt aus der viewBox (sonst width/height).
// Transformationen werden nicht umgerechnet: Die Datei wird dann abgelehnt.
//
// Die Hilfsfunktionen ohne DOM liegen in model.ts und sind getestet.

import {
  isPathData,
  placeSvgShape,
  pointsToPath,
  rectToPath,
  svgSize,
  type CardOutline,
  type ShapeElement,
} from "@/lib/card/model";

const SKIP = new Set(["defs", "clippath", "mask", "pattern", "symbol", "marker", "lineargradient", "radialgradient", "style", "title", "desc", "metadata"]);

function hidden(el: Element): boolean {
  return el.getAttribute("display") === "none" || el.getAttribute("visibility") === "hidden" || el.getAttribute("opacity") === "0";
}

/** SVG-Text → Umriss. Wirft einen Fehler mit verständlicher Meldung. */
export function parseOutlineSvg(text: string, name: string): CardOutline {
  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  const svg = doc.documentElement;
  if (svg.nodeName.toLowerCase() !== "svg" || doc.getElementsByTagName("parsererror").length) {
    throw new Error("Die Datei ist kein gültiges SVG.");
  }
  const size = svgSize(svg.getAttribute("viewBox"), svg.getAttribute("width"), svg.getAttribute("height"));
  if (!size) throw new Error("Das SVG hat keine viewBox und keine Größe.");

  const parts: string[] = [];
  let evenOdd = false;
  let transformed = false;
  const walk = (el: Element) => {
    const tag = el.nodeName.toLowerCase();
    if (SKIP.has(tag) || hidden(el)) return;
    if (el !== svg && el.hasAttribute("transform")) transformed = true;
    const num = (a: string) => parseFloat(el.getAttribute(a) ?? "0") || 0;
    let d = "";
    if (tag === "path") d = (el.getAttribute("d") ?? "").trim();
    else if (tag === "polygon" || tag === "polyline") d = pointsToPath(el.getAttribute("points") ?? "");
    else if (tag === "rect") d = rectToPath(num("x"), num("y"), num("width"), num("height"));
    if (d) {
      parts.push(d);
      if (el.getAttribute("fill-rule") === "evenodd") evenOdd = true;
    }
    for (const child of Array.from(el.children)) walk(child);
  };
  walk(svg);

  if (transformed) throw new Error("Das SVG enthält Transformationen. Bitte vorher in Pfade umwandeln (Illustrator: Objekt → Umwandeln).");
  if (!parts.length) throw new Error("Im SVG wurde keine Form gefunden (Pfad, Polygon oder Rechteck).");
  const path = parts.join(" ");
  if (!isPathData(path)) throw new Error("Der Pfad im SVG ist zu groß oder enthält unbekannte Zeichen.");
  return {
    name: name.replace(/\.svg$/i, "").slice(0, 120) || "Eigene Kontur",
    path,
    x: size.x,
    y: size.y,
    width: size.w,
    height: size.h,
    evenOdd,
  };
}

/** Umschließende Box eines Pfads (in seinen Einheiten), null bei leerer Fläche */
export function pathBBox(d: string): { x: number; y: number; width: number; height: number } | null {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("style", "position:absolute;left:0;top:0;width:0;height:0;overflow:hidden;visibility:hidden");
  const p = document.createElementNS(NS, "path");
  p.setAttribute("d", d);
  svg.appendChild(p);
  document.body.appendChild(svg);
  try {
    const b = p.getBBox();
    return b.width > 0 && b.height > 0 ? { x: b.x, y: b.y, width: b.width, height: b.height } : null;
  } finally {
    svg.remove();
  }
}

/**
 * SVG-Datei → Werte eines Form-Elements. Der Ausschnitt ist die umschließende
 * Box der Form, die Lage regelt placeSvgShape. Wirft wie parseOutlineSvg.
 */
export function shapeFromSvg(
  text: string,
  name: string,
  card: { width: number; height: number },
  frame: { x: number; y: number; width: number },
): Partial<ShapeElement> {
  const o = parseOutlineSvg(text, name);
  const view = { x: o.x, y: o.y, width: o.width, height: o.height };
  const box = pathBBox(o.path) ?? view;
  return {
    shapeName: o.name,
    path: o.path,
    pathX: box.x,
    pathY: box.y,
    pathWidth: box.width,
    pathHeight: box.height,
    evenOdd: o.evenOdd,
    ...placeSvgShape(view, box, card, frame),
  };
}
