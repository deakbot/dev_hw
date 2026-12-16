// Card Designer: reine Logik ohne Browser (Node lädt die .ts-Dateien direkt).
//   npm test (im Repo-Wurzelordner)
import { test } from "node:test";
import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";
import {
  MAINLINE_SHORT_OUTLINE,
  applyOverrides,
  defaultOutline,
  diffOverrides,
  isPathData,
  newElement,
  outlineFitHeight,
  parseDefinition,
  parseOverrides,
  resolveText,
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
