// Ende-zu-Ende-Test für den Card Designer: Vorlage mit Bildern und
// Vorschau so speichern, wie es das Frontend tut (multipart mit
// @jsonPayload), ungenutzte Bilder entfernen, Löschsperre, Anpassungen und
// Kartenvorschau am Release.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startPocketBase } from "./helpers.mjs";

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
    elements: [{ id: "name", type: "text", text: "{modellname}", x: 6, y: 145, width: 96, height: 14 }],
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
  const series = await create("series", { name: "Car Culture", category: cat.id, card_template: tpl.id });
  const rel = await create("releases", { name: "Nissan Skyline", year: 2026, status: "normal", card_template: tpl.id });

  const r = await del("card_templates", tpl.id);
  assert.equal(r.status, 400);
  assert.match(r.data.message, /1 Release/);
  assert.match(r.data.message, /1 Serie/);

  const usage = await api("GET", "/api/hw/usage/card_templates");
  assert.equal(usage.data[tpl.id].total, 2);

  assert.equal((await del("releases", rel.id)).status, 204);
  assert.equal((await del("series", series.id)).status, 204);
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
