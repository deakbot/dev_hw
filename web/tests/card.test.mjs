// Card Designer: reine Logik ohne Browser (Node lädt die .ts-Dateien direkt).
//   npm test (im Repo-Wurzelordner)
import { test } from "node:test";
import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";
import {
  MAINLINE_SHORT_OUTLINE,
  SHAPE_PRESETS,
  applyOverrides,
  defaultOutline,
  diffOverrides,
  followCreatesCycle,
  followShifts,
  isPathData,
  logoBox,
  newElement,
  outlineFitHeight,
  parseDefinition,
  parseOverrides,
  placeSvgShape,
  resolveColor,
  resolveText,
  shapeFromPreset,
  sampleData,
  pointsToPath,
  rectToPath,
  setOverride,
  starterDefinition,
  svgSize,
  usedAssets,
} from "../src/lib/card/model.ts";
import { crc32, withDpi } from "../src/lib/card/png.ts";

test("Platzhalter: bekannte ersetzen, unbekannte stehen lassen", () => {
  const fields = { modellname: "Twin Mill", nr_in_serie: "5/10", serie: "" };
  assert.equal(resolveText("{modellname} · {nr_in_serie}", fields), "Twin Mill · 5/10");
  assert.equal(resolveText("{serie}|{gibtsnicht}", fields), "|{gibtsnicht}");
  assert.equal(resolveText("{jahr}", sampleData().fields), "2026");
});

test("Definition einlesen: Standardwerte, kaputte Einträge, doppelte IDs", () => {
  const def = parseDefinition({
    background: { color: "#123456", fit: "quatsch" },
    elements: [
      { type: "text", id: "a", text: "{modellname}", fontSize: "groß", align: "mittig" },
      { type: "text", id: "a" },
      { type: "unbekannt", id: "x" },
      null,
      { type: "logo", id: "l", source: "händler" },
    ],
  });
  assert.equal(def.background.color, "#123456");
  assert.equal(def.background.fit, "cover");
  assert.equal(def.elements.length, 3);
  const [t, t2, logo] = def.elements;
  assert.equal(t.text, "{modellname}");
  assert.equal(t.fontSize, 14, "ungültige Zahl → Standard");
  assert.equal(t.align, "left");
  assert.equal(t.visible, true);
  assert.notEqual(t2.id, "a", "doppelte ID wird ersetzt");
  assert.equal(logo.source, "category");
  assert.deepEqual(parseDefinition(null).elements, []);
});

test("Neigung: Standard 0, gespeicherte Werte bleiben, Begrenzung auf ±60°", () => {
  const def = parseDefinition({
    elements: [
      { type: "text", id: "a" },
      { type: "text", id: "b", skewY: -3, skewX: 12.5 },
      { type: "rect", id: "c", skewX: 89, skewY: -400 },
      { type: "logo", id: "d", skewX: "schräg" },
    ],
  });
  const [a, b, c, d] = def.elements;
  assert.deepEqual([a.skewX, a.skewY], [0, 0], "alte Vorlagen ohne Neigung");
  assert.deepEqual([b.skewX, b.skewY], [12.5, -3]);
  assert.deepEqual([c.skewX, c.skewY], [60, -60]);
  assert.equal(d.skewX, 0);
  assert.equal(newElement("text").skewY, 0);
});

test("Startvorlage ist vollständig und übersteht das Einlesen unverändert", () => {
  const def = starterDefinition(108, 165);
  assert.ok(def.elements.some((e) => e.type === "photo"));
  assert.ok(def.elements.some((e) => e.type === "flame"));
  assert.deepEqual(parseDefinition(JSON.parse(JSON.stringify(def))), def);
});

test("Anpassungen: nur Abweichungen speichern und wieder anwenden", () => {
  const tpl = parseDefinition({
    elements: [
      newElement("text", { id: "name", text: "{modellname}", x: 5, y: 150 }),
      newElement("flame", { id: "flame", x: 80, y: 50 }),
      newElement("rect", { id: "band", y: 30 }),
    ],
  });
  const edited = structuredClone(tpl);
  edited.elements[0].y = 148.5;
  edited.elements[0].text = "Twin Mill III";
  edited.elements[1].visible = false;
  edited.elements[2].fill = "#FF0000"; // keine Anpassung je Release, wird nicht übernommen

  const ov = diffOverrides(tpl, edited);
  assert.deepEqual(ov, { name: { y: 148.5, text: "Twin Mill III" }, flame: { visible: false } });

  const applied = applyOverrides(tpl, ov);
  assert.equal(applied.elements[0].y, 148.5);
  assert.equal(applied.elements[0].text, "Twin Mill III");
  assert.equal(applied.elements[1].visible, false);
  assert.equal(applied.elements[2].fill, tpl.elements[2].fill);
  assert.deepEqual(diffOverrides(tpl, tpl), {});
  // Anpassung für ein Element, das es in der Vorlage nicht mehr gibt, schadet nicht
  assert.equal(applyOverrides(tpl, { weg: { x: 1 } }).elements.length, 3);
});

test("Anpassungen einlesen: Unbekanntes und falsche Typen verwerfen", () => {
  assert.deepEqual(
    parseOverrides({ a: { x: 3, fill: "#000", visible: "ja" }, b: { visible: false, text: 5 }, c: "x", d: {} }),
    { a: { x: 3 }, b: { visible: false } },
  );
  assert.deepEqual(parseOverrides(null), {});
  assert.deepEqual(parseOverrides([1, 2]), {});
});

test("Verwendete Bilder", () => {
  const def = parseDefinition({
    background: { image: "bg_1.png" },
    elements: [{ type: "image", asset: "flamme_2.svg" }, { type: "image", asset: "" }, { type: "logo" }],
  });
  assert.deepEqual([...usedAssets(def)].sort(), ["bg_1.png", "flamme_2.svg"]);
});

// 1×1-PNG, wie ein Browser sie erzeugt (ohne pHYs)
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

function chunks(buf) {
  const out = [];
  for (let at = 8; at < buf.length; ) {
    const len = buf.readUInt32BE(at);
    const type = buf.toString("latin1", at + 4, at + 8);
    out.push({ type, data: buf.subarray(at + 8, at + 8 + len), crc: buf.readUInt32BE(at + 8 + len), raw: buf.subarray(at + 4, at + 8 + len) });
    at += 12 + len;
  }
  return out;
}

test("CRC-32 nach PNG-Norm", () => {
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
});

test("PNG mit 300 dpi: pHYs hinter IHDR, gültige Prüfsumme, Bild unverändert", () => {
  const out = Buffer.from(withDpi(new Uint8Array(PNG), 300));
  const list = chunks(out);
  assert.deepEqual(list.map((c) => c.type), ["IHDR", "pHYs", "IDAT", "IEND"]);
  const phys = list[1];
  assert.equal(phys.data.readUInt32BE(0), 11811); // 300 dpi = 11811 Pixel je Meter
  assert.equal(phys.data.readUInt32BE(4), 11811);
  assert.equal(phys.data[8], 1);
  for (const c of list) assert.equal(c.crc, crc32(c.raw), `CRC ${c.type}`);
  assert.deepEqual(inflateSync(list[2].data), inflateSync(chunks(PNG)[1].data));

  // Erneut anwenden ersetzt den Chunk statt einen zweiten anzuhängen
  const again = chunks(Buffer.from(withDpi(new Uint8Array(out), 72)));
  assert.equal(again.filter((c) => c.type === "pHYs").length, 1);
  assert.equal(again[1].data.readUInt32BE(0), 2835);
  assert.throws(() => withDpi(new Uint8Array([1, 2, 3]), 300));
});

test("Anpassung setzen: Abweichung bleibt, Rückkehr zur Vorlage entfernt sie", async () => {
  const { setOverride } = await import("../src/lib/card/model.ts");
  const def = parseDefinition({
    elements: [
      { id: "t", type: "text", text: "{modellname}", x: 5, y: 5 },
      { id: "r", type: "rect", x: 0, y: 0 },
    ],
  });
  let ov = setOverride(def, {}, "t", { x: 7, text: "Eigener Text" });
  assert.deepEqual(ov, { t: { x: 7, text: "Eigener Text" } });
  ov = setOverride(def, ov, "r", { visible: false, text: "ignoriert" });
  assert.deepEqual(ov.r, { visible: false });
  // zurück auf den Wert der Vorlage → nur noch der Text weicht ab
  ov = setOverride(def, ov, "t", { x: 5 });
  assert.deepEqual(ov.t, { text: "Eigener Text" });
  ov = setOverride(def, ov, "t", { text: "{modellname}" });
  assert.equal("t" in ov, false);
  // Anpassungen für Elemente einer anderen Vorlage bleiben stehen
  const kept = setOverride(def, { fremd: { x: 1 } }, "r", { y: 3 });
  assert.deepEqual(kept, { fremd: { x: 1 }, r: { y: 3 } });
});

test("Kontur: Mainline Short Card passt auf 108 × 109 mm, übersteht das Einlesen", () => {
  const o = MAINLINE_SHORT_OUTLINE;
  assert.ok(isPathData(o.path));
  assert.equal(outlineFitHeight(o, 108, 109), null, "keine Verzerrung bei 108 × 109");
  assert.equal(outlineFitHeight(o, 108, 165), 109, "Long-Card-Maße → Höhe 109 vorschlagen");
  assert.equal(defaultOutline("short"), o);
  assert.equal(defaultOutline("us_long"), null);
  const def = starterDefinition(108, 109, o);
  assert.deepEqual(parseDefinition(JSON.parse(JSON.stringify(def))), def);
  assert.equal(starterDefinition(108, 165).outline, null);
});

test("Kontur einlesen: ungültige Werte → Rechteck (null)", () => {
  const base = { name: "X", path: "M0 0H10V10Z", width: 10, height: 10 };
  assert.equal(parseDefinition({}).outline, null, "alte Vorlagen ohne Kontur");
  assert.deepEqual(parseDefinition({ outline: base }).outline, { ...base, x: 0, y: 0, evenOdd: false });
  assert.equal(parseDefinition({ outline: { ...base, width: 0 } }).outline, null);
  assert.equal(parseDefinition({ outline: { ...base, path: "M0 0<script>" } }).outline, null);
  assert.equal(parseDefinition({ outline: { ...base, path: "L0 0" } }).outline, null, "muss mit M beginnen");
  assert.equal(parseDefinition({ outline: { ...base, name: "" } }).outline.name, "Eigene Kontur");
});

test("SVG-Hilfen: Polygon, Rechteck, viewBox", () => {
  assert.equal(pointsToPath("727 210.94 673 684, 631.8 252"), "M727 210.94L673 684L631.8 252Z");
  assert.equal(pointsToPath("1 2"), "", "zu wenige Punkte");
  assert.equal(pointsToPath("1 2 x 4"), "");
  assert.equal(rectToPath(1, 2, 3, 4), "M1 2H4V6H1Z");
  assert.equal(rectToPath(0, 0, 0, 4), "");
  assert.deepEqual(svgSize("0 0 727 684", null, null), { x: 0, y: 0, w: 727, h: 684 });
  assert.deepEqual(svgSize("10,5,100,50", "1", "1"), { x: 10, y: 5, w: 100, h: 50 });
  assert.deepEqual(svgSize(null, "108mm", "109mm"), { x: 0, y: 0, w: 108, h: 109 });
  assert.equal(svgSize("0 0 0 0", null, null), null);
});

// ---------------------------------------------------------------------------
// Formen und Farben der Serie
// ---------------------------------------------------------------------------

test("Farbquelle: Serie, wenn gesetzt, sonst die feste Farbe", () => {
  const series = { band: "#1D1D1B", text: "", pattern: "" };
  assert.equal(resolveColor("#FFFFFF", "series_band", series), "#1D1D1B");
  assert.equal(resolveColor("#FFFFFF", "series_text", series), "#FFFFFF", "Serie ohne Schriftfarbe");
  assert.equal(resolveColor("#FFFFFF", "fixed", series), "#FFFFFF");
  assert.deepEqual(sampleData().series, { band: "", text: "", pattern: "" });
});

test("Form einlesen: Standardwerte, ungültiger Pfad, Farbquelle", () => {
  const def = parseDefinition({
    elements: [
      { type: "shape", id: "a", path: "M727 238.69V733.73H661V244.69Z", pathX: 661, pathY: 238.69, pathWidth: 66, pathHeight: 495.04, fillSource: "series_band", pattern: true, patternFit: "card" },
      { type: "shape", id: "b", path: "M0 0<script>", pathWidth: 10, pathHeight: 10, fillSource: "quatsch", patternFit: "quatsch" },
      { type: "shape", id: "c", path: "M0 0H1V1Z", pathWidth: 0, pathHeight: 1 },
      { type: "text", id: "d" },
    ],
  });
  const [a, b, c, d] = def.elements;
  assert.equal(a.fillSource, "series_band");
  assert.equal(a.patternFit, "card");
  assert.equal(a.pattern, true);
  assert.equal(a.pathX, 661);
  assert.equal(b.path, "", "kaputter Pfad → keine Form");
  assert.equal(b.fillSource, "fixed");
  assert.equal(b.patternFit, "cover");
  assert.equal(c.path, "", "Ausschnitt ohne Breite → keine Form");
  assert.equal(c.pathWidth, 100);
  assert.equal(d.fillSource, "fixed", "alte Texte bleiben fest gefärbt");
  const shape = newElement("shape");
  assert.deepEqual(parseDefinition(JSON.parse(JSON.stringify({ elements: [shape] }))).elements[0], shape);
});

test("Formvorlagen: gültige Pfade, Bänder bis zur Unterkante der Short Card", () => {
  for (const p of SHAPE_PRESETS) {
    assert.ok(isPathData(p.path), p.value);
    // Alle Koordinaten des Pfads liegen in der umschließenden Box
    const n = p.path.match(/-?\d+(\.\d+)?/g).map(Number);
    assert.ok(n.every((v) => v >= Math.min(p.x, p.y) - 0.01 && v <= Math.max(p.x + p.width, p.y + p.height) + 0.01), p.value);
  }
  const band = shapeFromPreset(SHAPE_PRESETS.find((p) => p.value === "band_2024"), 108);
  assert.equal(band.fillSource, "series_band");
  assert.equal(band.x, 98.2);
  assert.equal(band.y, 35.5);
  assert.equal(band.width, 9.8);
  assert.equal(Math.round((band.y + band.height) * 10) / 10, 109, "endet an der Unterkante");
  const tab = shapeFromPreset(SHAPE_PRESETS.find((p) => p.value === "tab_2024"), 108);
  assert.deepEqual([tab.x, tab.y, tab.width, tab.height], [91.2, 16.4, 16.8, 6], "Reiter wie series-number-2024.png");
  assert.equal(tab.fillSource, "fixed");
});

test("Form aus SVG: Kartenraster an ihre Stelle, sonst im Rahmen mit Seitenverhältnis", () => {
  const card = { width: 108, height: 109 };
  const frame = { x: 10, y: 20, width: 30 };
  // 2024_collection.svg: viewBox 727 × 684, Band rechts
  assert.deepEqual(
    placeSvgShape({ x: 0, y: 0, width: 727, height: 684 }, { x: 661, y: 238.69, width: 66, height: 445.31 }, card, frame),
    { x: 98.2, y: 35.5, width: 9.8, height: 66.2 },
  );
  // Symbol 24 × 24 mit Form 12 × 6
  assert.deepEqual(placeSvgShape({ x: 0, y: 0, width: 24, height: 12 }, { x: 6, y: 3, width: 12, height: 6 }, card, frame), {
    x: 10, y: 20, width: 30, height: 15,
  });
});

// ---------------------------------------------------------------------------
// Fangen (lib/card/snap.ts)
// ---------------------------------------------------------------------------

import { anchorAxes, anchorsX, elementBox, outlineEdges, snapAxis, snapLines } from "../src/lib/card/snap.ts";

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);
const nearBox = (b, [l, t, r, u]) => {
  near(b.left, l);
  near(b.top, t);
  near(b.right, r);
  near(b.bottom, u);
};

test("Fangen: umschließende Box, Drehung um die linke obere Ecke", () => {
  nearBox(elementBox({ x: 10, y: 20, width: 30, height: 5, rotation: 0 }), [10, 20, 40, 25]);
  // −90°: das Element liegt senkrecht über dem Drehpunkt
  nearBox(elementBox({ x: 10, y: 50, width: 30, height: 5, rotation: -90 }), [10, 20, 15, 50]);
  nearBox(elementBox({ x: 10, y: 50, width: 30, height: 5, rotation: 270 }), [10, 20, 15, 50]);
  // 90°: rechts vom Drehpunkt wird es nach links umgeklappt
  nearBox(elementBox({ x: 10, y: 20, width: 30, height: 5, rotation: 90 }), [5, 20, 10, 50]);
  const s = Math.SQRT1_2 * 10;
  nearBox(elementBox({ x: 0, y: 0, width: 10, height: 10, rotation: 45 }), [-s, 0, s, 2 * s]);
});

test("Fangen: nächste Linie innerhalb der Toleranz", () => {
  assert.deepEqual(snapAxis([10, 15, 20], [0, 54, 108], 1), null);
  assert.deepEqual(snapAxis([53.5, 60], [0, 54, 108], 1), { delta: 0.5, line: 54 });
  // Nächster Anker gewinnt
  const hit = snapAxis(anchorsX({ left: 0.8, top: 0, right: 53.7, bottom: 1 }), [0, 54], 1);
  near(hit.delta, 0.3);
  assert.equal(hit.line, 54);
});

test("Fangen: Linien aus Karte und anderen Elementen ohne Doppelte", () => {
  const l = snapLines(100, 50, [{ left: 0, top: 10, right: 20, bottom: 20 }], { xs: [100, 30], ys: [] });
  assert.deepEqual(l.xs, [0, 50, 100, 10, 20, 30]);
  assert.deepEqual(l.ys, [0, 25, 50, 10, 15, 20]);
});

test("Fangen: gerade Kanten der Kontur", () => {
  const box = { path: "M0 0 H10 V5 L0 5 Z", x: 0, y: 0, width: 10, height: 5 };
  const e = outlineEdges(box, 20, 10);
  assert.deepEqual([...e.xs].sort((a, b) => a - b), [0, 20]);
  assert.deepEqual([...e.ys].sort((a, b) => a - b), [0, 10]);
  // Bogen mit Flags ohne Trenner, relative Befehle, Kurven zählen nicht
  const arc = outlineEdges({ path: "M0 0a5 5 0 0110 0h10c0 5 0 5 0 10v10", x: 0, y: 0, width: 40, height: 40 }, 40, 40);
  assert.deepEqual(arc, { xs: [20], ys: [0] });
  // Ursprung der viewBox wird abgezogen
  const shifted = outlineEdges({ path: "M10 10 H30", x: 10, y: 10, width: 20, height: 20 }, 40, 40);
  assert.deepEqual(shifted, { xs: [], ys: [0] });

  const m = outlineEdges(MAINLINE_SHORT_OUTLINE, 108, 109);
  for (const x of [0, 108]) assert.ok(m.xs.some((v) => Math.abs(v - x) < 0.01), `senkrechte Kante bei ${x}`);
  for (const y of [0, 109]) assert.ok(m.ys.some((v) => Math.abs(v - y) < 0.01), `waagerechte Kante bei ${y}`);
  // Aufhänger: senkrechte Kanten innerhalb der Karte
  assert.ok(m.xs.some((v) => v > 50 && v < 100));
});

test("Fangen: Griffe beim Größe-Ändern", () => {
  assert.deepEqual(anchorAxes("bottom-right", 33), { x: true, y: true });
  assert.deepEqual(anchorAxes("middle-right", 0), { x: true, y: false });
  assert.deepEqual(anchorAxes("middle-right", 180), { x: true, y: false });
  assert.deepEqual(anchorAxes("middle-right", -90), { x: false, y: true });
  assert.deepEqual(anchorAxes("top-center", 270), { x: true, y: false });
  assert.deepEqual(anchorAxes("top-center", 15), { x: false, y: false });
  assert.deepEqual(anchorAxes("rotater", 0), { x: false, y: false });
});

test("Logo: Höhe fest, Breite aus dem Logo, Anker und Höchstbreite", () => {
  const e = newElement("logo", { width: 20, height: 10 });
  assert.equal(e.sizing, "height");
  // 3:1 → 30 × 10, mittig: ragt 5 mm zu beiden Seiten hinaus
  assert.deepEqual(logoBox(e, 300, 100), { x: -5, y: 0, width: 30, height: 10 });
  assert.deepEqual(logoBox({ ...e, align: "left" }, 300, 100), { x: 0, y: 0, width: 30, height: 10 });
  assert.deepEqual(logoBox({ ...e, align: "right" }, 300, 100), { x: -10, y: 0, width: 30, height: 10 });
  // schmales Logo bleibt schmal, Höhe gleich
  assert.deepEqual(logoBox(e, 50, 100), { x: 7.5, y: 0, width: 5, height: 10 });
  // Höchstbreite 24: 30 → 24, Höhe 8, mittig in der Höhe
  assert.deepEqual(logoBox({ ...e, maxWidth: 24 }, 300, 100), { x: -2, y: 1, width: 24, height: 8 });
  // SVG ohne eigene Größe und Rahmen-Modus: kein eigenes Maß
  assert.equal(logoBox(e, 0, 0), null);
  assert.equal(logoBox({ ...e, sizing: "frame" }, 300, 100), null);
});

test("Logo einlesen: alte Vorlagen behalten den Rahmen", () => {
  const def = parseDefinition({
    elements: [
      { type: "logo", id: "a", source: "series", fit: "cover" },
      { type: "logo", id: "b", source: "series", sizing: "height", align: "rechts", maxWidth: -3 },
    ],
  });
  const [a, b] = def.elements;
  assert.equal(a.sizing, "frame");
  assert.equal(a.fit, "cover");
  assert.equal(b.sizing, "height");
  assert.equal(b.align, "center");
  assert.equal(b.maxWidth, 0);
  assert.equal(starterDefinition(108, 109).elements.find((x) => x.type === "logo").sizing, "frame");
});

test("Nachrücken: leerer Vorgänger, Ketten, Mitwandern, Kreise", () => {
  const els = [
    { id: "lic", y: 30, follow: "" },
    { id: "ser", y: 45, follow: "lic" },
    { id: "name", y: 60, follow: "ser" },
    { id: "frei", y: 80, follow: "" },
  ];
  const empty = (ids) => (id) => ids.includes(id);
  // alles da: nichts rückt
  assert.equal(followShifts(els, empty([])).size, 0);
  // ohne Lizenzlogo: Serienlogo an dessen Oberkante, Name wandert mit
  assert.deepEqual([...followShifts(els, empty(["lic"]))], [["ser", -15], ["name", -15]]);
  // ohne Serienlogo: nur der Name rückt
  assert.deepEqual([...followShifts(els, empty(["ser"]))], [["name", -15]]);
  // beide leer: Name ganz nach oben
  assert.deepEqual([...followShifts(els, empty(["lic", "ser"]))], [["ser", -15], ["name", -30]]);
  // Reihenfolge der Liste egal
  assert.deepEqual(new Map(followShifts([...els].reverse(), empty(["lic"]))), new Map([["ser", -15], ["name", -15]]));
  // Kreis und unbekanntes Ziel: keine Endlosschleife
  const loop = [{ id: "a", y: 0, follow: "b" }, { id: "b", y: 10, follow: "a" }, { id: "c", y: 5, follow: "x" }];
  assert.ok(followShifts(loop, empty(["a", "b"])) instanceof Map);
  assert.equal(followCreatesCycle(els, "lic", "name"), true);
  assert.equal(followCreatesCycle(els, "name", "lic"), false);
  assert.equal(followCreatesCycle(els, "frei", "name"), false);
});

test("Nachrücken einlesen: nur vorhandene andere Elemente, Musterwerte", () => {
  const def = parseDefinition({
    elements: [
      { type: "logo", id: "a", source: "licensor" },
      { type: "logo", id: "b", source: "series", follow: "a" },
      { type: "text", id: "c", follow: "c" },
      { type: "text", id: "d", follow: "weg" },
      { type: "text", id: "e" },
    ],
  });
  assert.deepEqual(def.elements.map((e) => e.follow), ["", "a", "", "", ""]);
  assert.equal(sampleData().sample, true);
});
