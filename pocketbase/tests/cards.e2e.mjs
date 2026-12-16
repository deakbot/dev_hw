// Ende-zu-Ende-Test für den Card Designer: Vorlage mit Bildern und
// Vorschau so speichern, wie es das Frontend tut (multipart mit
// @jsonPayload), ungenutzte Bilder entfernen, Löschsperre, Anpassungen und
// Kartenvorschau am Release.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startPocketBase } from "./helpers.mjs";
import { referencing, usingTemplate, withCard } from "../../web/src/lib/card/filters.ts";

let pb;
let BASE;
let cookie;

before(async () => {
  pb = await startPocketBase();
  BASE = pb.base;
  cookie = await pb.session();
});

after(() => pb?.stop());

async function api(method, path, body) {
  const r = await fetch(`${BASE}${path}`, {
    method,
    headers: { cookie, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  return { status: r.status, data: text ? JSON.parse(text) : null };
}

/** multipart wie das PocketBase-SDK: Dateien als Teile, alles andere in @jsonPayload */
async function multipart(method, path, json, files) {
  const form = new FormData();
  for (const [field, name, type, bytes = PNG] of files) form.append(field, new Blob([bytes], { type }), name);
  form.append("@jsonPayload", JSON.stringify(json));
  const r = await fetch(`${BASE}${path}`, { method, headers: { cookie }, body: form });
  return { status: r.status, data: await r.json() };
}

const create = async (collection, body) => {
  const r = await api("POST", `/api/collections/${collection}/records`, body);
  assert.equal(r.status, 200, `${collection} anlegen: ${JSON.stringify(r.data)}`);
  return r.data;
};
const del = (collection, id) => api("DELETE", `/api/collections/${collection}/records/${id}`);

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

test("Vorlage: Bilder hochladen, Definition und Vorschau speichern, ungenutzte Bilder entfernen", async () => {
  const tpl = await create("card_templates", {
    name: "Mainline 2026", card_type: "us_long", width_mm: 108, height_mm: 165, years: "2026",
    definition: { version: 1, background: { color: "#1F6FD1", image: "", fit: "cover" }, elements: [] },
  });
  const url = `/api/collections/card_templates/records/${tpl.id}`;

  // Bilder einzeln anhängen (assets+), wie der Editor beim Hochladen
  const a = await multipart("PATCH", url, {}, [["assets+", "hintergrund.png", "image/png"]]);
  assert.equal(a.status, 200, JSON.stringify(a.data));
  const b = await multipart("PATCH", url, {}, [["assets+", "flamme.png", "image/png"]]);
  assert.equal(b.data.assets.length, 2);
  const [bg, flame] = b.data.assets;
  assert.match(bg, /^hintergrund_\w+\.png$/);

  // Speichern: Definition als JSON, Vorschau als Datei, ungenutztes Bild weg
  const definition = {
    version: 1,
    background: { color: "#1F6FD1", image: bg, fit: "cover" },
    elements: [{ id: "name", type: "text", text: "{modell}", x: 6, y: 145, width: 96, height: 14 }],
  };
  const saved = await multipart("PATCH", url, { name: "Mainline 2026", definition, "assets-": [flame] }, [
    ["preview", "karte.webp", "image/webp"],
  ]);
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
  assert.deepEqual(saved.data.assets, [bg]);
  assert.deepEqual(saved.data.definition, definition);
  assert.match(saved.data.preview, /^karte_\w+\.webp$/);

  // Dateien sind geschützt: ohne Token kein Zugriff
  const file = await fetch(`${BASE}/api/files/card_templates/${tpl.id}/${bg}`);
  assert.equal(file.status, 404);

  // Kein PDF oder anderes als Bild (PocketBase prüft den Inhalt, nicht die Angabe)
  const pdfBytes = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
  const pdf = await multipart("PATCH", url, {}, [["assets+", "x.png", "image/png", pdfBytes]]);
  assert.equal(pdf.status, 400);

  assert.equal((await del("card_templates", tpl.id)).status, 204);
});

test("Vorlage in Verwendung lässt sich nicht löschen", async () => {
  const tpl = await create("card_templates", { name: "Premium 2026", card_type: "us_long" });
  const cat = await create("categories", { name: "Premium" });
  const collection = await create("collections", { name: "Car Culture", category: cat.id, card_template: tpl.id });
  const rel = await create("releases", { name: "Nissan Skyline", year: 2026, status: "normal", card_template: tpl.id });

  const r = await del("card_templates", tpl.id);
  assert.equal(r.status, 400);
  assert.match(r.data.message, /1 Release/);
  assert.match(r.data.message, /1 Kollektion/);

  const usage = await api("GET", "/api/hw/usage/card_templates");
  assert.equal(usage.data[tpl.id].total, 2);

  assert.equal((await del("releases", rel.id)).status, 204);
  assert.equal((await del("collections", collection.id)).status, 204);
  assert.equal((await del("card_templates", tpl.id)).status, 204);
  assert.equal((await del("categories", cat.id)).status, 204);
});

test("Release: Anpassungen und Kartenvorschau speichern", async () => {
  const tpl = await create("card_templates", { name: "Mainline 2025", card_type: "us_long" });
  const rel = await create("releases", { name: "Twin Mill", year: 2025, status: "sth", card_template: tpl.id });

  const overrides = { name: { y: 148.5, text: "Twin Mill III" }, flame: { visible: false } };
  const r = await multipart("PATCH", `/api/collections/releases/records/${rel.id}`, { card_overrides: overrides }, [
    ["card_preview", "karte.png", "image/png"],
  ]);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(r.data.card_overrides, overrides);
  assert.match(r.data.card_preview, /^karte_\w+\.png$/);

  // Neue Vorschau ersetzt die alte (ein Feld, eine Datei)
  const r2 = await multipart("PATCH", `/api/collections/releases/records/${rel.id}`, {}, [
    ["card_preview", "karte.webp", "image/webp"],
  ]);
  assert.match(r2.data.card_preview, /^karte_\w+\.webp$/);

  // Zurücksetzen: Anpassungen leer, Vorschau entfernt
  const reset = await api("PATCH", `/api/collections/releases/records/${rel.id}`, { card_overrides: null, card_preview: null });
  assert.equal(reset.status, 200);
  assert.equal(reset.data.card_overrides, null);
  assert.equal(reset.data.card_preview, "");

  assert.equal((await del("releases", rel.id)).status, 204);
  assert.equal((await del("card_templates", tpl.id)).status, 204);
});

test("Kartenvorschauen: betroffene Releases finden (Vorlage, Kollektion, Stammdaten)", async () => {
  const t1 = await create("card_templates", { name: "Mainline 2024", card_type: "us_long" });
  const t2 = await create("card_templates", { name: "Mainline 2023", card_type: "us_long" });
  const cat = await create("categories", { name: "Mainline" });
  const withTpl = await create("collections", { name: "HW Flames", category: cat.id, card_template: t1.id });
  const without = await create("collections", { name: "HW Art Cars", category: cat.id });
  const rel = (name, extra) => create("releases", { name, year: 2024, status: "normal", ...extra });
  const own = await rel("Eigene Vorlage", { card_template: t1.id });
  const viaCollection = await rel("Über die Kollektion", { collection: withTpl.id, category: cat.id });
  const overridden = await rel("Andere Vorlage trotz Kollektion", { collection: withTpl.id, category: cat.id, card_template: t2.id });
  const plain = await rel("Kollektion ohne Vorlage", { collection: without.id, category: cat.id });
  const bare = await rel("Ganz ohne", {});
  // alte Vorschau ohne Vorlage → muss gefunden werden, damit sie entfernt wird
  const stale = await multipart("POST", "/api/collections/releases/records", { name: "Alte Vorschau", year: 2024, status: "normal" }, [
    ["card_preview", "karte.png", "image/png"],
  ]);
  assert.equal(stale.status, 200, JSON.stringify(stale.data));

  const find = async (filter) => {
    const r = await api("GET", `/api/collections/releases/records?perPage=200&fields=id&filter=${encodeURIComponent(filter)}`);
    assert.equal(r.status, 200, `${filter}: ${JSON.stringify(r.data)}`);
    return new Set(r.data.items.map((x) => x.id));
  };
  const ids = (...recs) => new Set(recs.map((x) => x.id));

  assert.deepEqual(await find(withCard("")), ids(own, viaCollection, overridden, stale.data));
  assert.deepEqual(await find(withCard(usingTemplate(t1.id))), ids(own, viaCollection));
  assert.deepEqual(await find(withCard(usingTemplate(t2.id))), ids(overridden));
  assert.deepEqual(await find(withCard(referencing("collections", withTpl.id))), ids(viaCollection, overridden));
  assert.deepEqual(await find(withCard(referencing("collections", without.id))), ids());
  assert.deepEqual(await find(withCard(referencing("categories", cat.id))), ids(viaCollection, overridden));
  assert.equal(referencing("error_types", cat.id), "");
  assert.throws(() => usingTemplate('x" || id != "'), /Ungültige ID/);

  for (const r of [own, viaCollection, overridden, plain, bare, stale.data]) assert.equal((await del("releases", r.id)).status, 204);
  for (const s of [withTpl, without]) assert.equal((await del("collections", s.id)).status, 204);
  for (const t of [t1, t2]) assert.equal((await del("card_templates", t.id)).status, 204);
  assert.equal((await del("categories", cat.id)).status, 204);
});

test("Kollektion: Bandfarbe, Schriftfarbe und Bandhintergrund für die Karte", async () => {
  const cat = await create("categories", { name: "Mainline Band" });
  const ser = await create("collections", { name: "Batman", category: cat.id, year: 2024, band_color: "#1D1D1B", text_color: "#FDCD00" });
  assert.equal(ser.band_color, "#1D1D1B");
  assert.equal(ser.text_color, "#FDCD00");

  // Nur #RRGGBB oder leer
  const bad = await api("PATCH", `/api/collections/collections/records/${ser.id}`, { band_color: "gelb" });
  assert.equal(bad.status, 400);
  assert.ok(bad.data.data.band_color);
  const empty = await api("PATCH", `/api/collections/collections/records/${ser.id}`, { text_color: "" });
  assert.equal(empty.status, 200);
  assert.equal(empty.data.text_color, "");

  // Bandhintergrund als SVG, geschützt wie die Logos
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 66 495"><rect width="6" height="495" fill="#FDCD00"/></svg>');
  const up = await multipart("PATCH", `/api/collections/collections/records/${ser.id}`, {}, [["band_pattern", "batman.svg", "image/svg+xml", svg]]);
  assert.equal(up.status, 200, JSON.stringify(up.data));
  assert.match(up.data.band_pattern, /^batman_\w+\.svg$/);
  const file = await fetch(`${BASE}/api/files/collections/${ser.id}/${up.data.band_pattern}`);
  assert.equal(file.status, 404);

  assert.equal((await del("collections", ser.id)).status, 204);
  assert.equal((await del("categories", cat.id)).status, 204);
});
