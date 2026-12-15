// Ende-zu-Ende-Test für Releases und Exemplare: Pflichtfelder, leere Zahlen,
// Löschsperre bei Exemplaren und „Teil von“, Fotos werden mit dem Exemplar
// gelöscht.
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

test("Release: Pflichtfelder, leere Zahlen und Auswahlen", async () => {
  const missing = await api("POST", "/api/collections/releases/records", { name: "Ohne Jahr", status: "normal" });
  assert.equal(missing.status, 400);
  assert.ok(missing.data.data.year);

  const noStatus = await api("POST", "/api/collections/releases/records", { name: "Ohne Status", year: 2026 });
  assert.equal(noStatus.status, 400);
  assert.ok(noStatus.data.data.status);

  // So speichert der Editor „keine Angabe“: Zahlen 0, Auswahlen leer
  const rel = await create("releases", {
    name: "Bone Shaker", year: 2026, status: "th",
    variant_no: 0, collector_no: 0, series_no: 0, edition_size: 0,
    pack_type: "", scale: "", card_type: "", base_material: "",
    tags: ["Flammen", "Hot Rod"],
  });
  assert.equal(rel.variant_no, 0);
  assert.deepEqual(rel.tags, ["Flammen", "Hot Rod"]);

  const bad = await api("PATCH", `/api/collections/releases/records/${rel.id}`, { status: "super" });
  assert.equal(bad.status, 400);
});

test("Release mit Exemplar oder als „Teil von“ lässt sich nicht löschen", async () => {
  const pack = await create("releases", { name: "5-Pack Track Day", year: 2025, status: "normal", pack_type: "5pack" });
  const car = await create("releases", { name: "Twin Mill", year: 2025, status: "normal", parent: pack.id });
  const item = await create("items", { release: car.id, packaging: "sealed" });

  const r1 = await del("releases", pack.id);
  assert.equal(r1.status, 400);
  assert.match(r1.data.message, /Wird noch verwendet: 1 Release/);
  assert.equal((await api("GET", `/api/collections/releases/records/${car.id}`)).data.parent, pack.id);

  const r2 = await del("releases", car.id);
  assert.equal(r2.status, 400);
  assert.match(r2.data.message, /1 Exemplar/);

  assert.equal((await del("items", item.id)).status, 204);
  assert.equal((await del("releases", car.id)).status, 204);
  assert.equal((await del("releases", pack.id)).status, 204);
});

test("Exemplar: Fotos hochladen, mit dem Exemplar löschen", async () => {
  const rel = await create("releases", { name: "Mazda RX-7", year: 2024, status: "normal" });
  const item = await create("items", { release: rel.id, packaging: "loose", is_error: false });

  const missing = await api("POST", "/api/collections/items/records", { release: rel.id });
  assert.equal(missing.status, 400);
  assert.ok(missing.data.data.packaging);

  const form = new FormData();
  form.append("item", item.id);
  form.append("role", "front");
  form.append("sort", "1");
  form.append("file", new Blob([PNG], { type: "image/png" }), "front.png");
  const up = await fetch(`${BASE}/api/collections/item_photos/records`, { method: "POST", headers: { cookie }, body: form });
  assert.equal(up.status, 200);
  const photo = await up.json();
  assert.match(photo.file, /^front_\w+\.png$/);

  // Ohne Datei kein Foto
  const empty = await api("POST", "/api/collections/item_photos/records", { item: item.id, role: "back" });
  assert.equal(empty.status, 400);

  assert.equal((await del("items", item.id)).status, 204);
  assert.equal((await api("GET", `/api/collections/item_photos/records/${photo.id}`)).status, 404);
  assert.equal((await del("releases", rel.id)).status, 204);
});

test("Exemplar: so wie der Editor speichert (Datum, Preis, leere Auswahlen)", async () => {
  const rel = await create("releases", { name: "Twin Mill", year: 2025, status: "normal" });
  const err = await create("error_types", { name: "Räder gemischt" });
  const item = await create("items", {
    release: rel.id, packaging: "loose", card_condition: "", car_condition: "good",
    is_error: true, error_types: [err.id], error_note: "vorne 5SP, hinten 10SP",
    serial_no: "", purchase_date: "2026-12-15 00:00:00.000Z", price: 1.49, source: "Börse", location: "", note: "",
  });
  assert.equal(item.purchase_date.slice(0, 10), "2026-12-15");
  assert.equal(item.price, 1.49);
  assert.deepEqual(item.error_types, [err.id]);

  // Error abwählen: Typen und Beschreibung werden geleert, Datum entfernt
  const off = await api("PATCH", `/api/collections/items/records/${item.id}`, {
    is_error: false, error_types: [], error_note: "", purchase_date: "", price: 0,
  });
  assert.equal(off.status, 200);
  assert.deepEqual(off.data.error_types, []);
  assert.equal(off.data.purchase_date, "");

  assert.equal((await del("items", item.id)).status, 204);
  assert.equal((await del("releases", rel.id)).status, 204);
  assert.equal((await del("error_types", err.id)).status, 204);
});
