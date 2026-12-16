// Ende-zu-Ende-Test für die Stammdaten: Nutzung zählen, Löschen nur ohne
// Verweise, Logo-Upload mit geschütztem Dateizugriff.
//
// Aufruf: PB_BIN=/usr/local/bin/pocketbase node --test pocketbase/tests/masterdata.e2e.mjs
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
const usage = async (collection) => (await api("GET", `/api/hw/usage/${collection}`)).data;

test("Nutzung: ohne Login 401, unbekannte Collection 404", async () => {
  assert.equal((await fetch(`${BASE}/api/hw/usage/categories`)).status, 401);
  assert.equal((await api("GET", "/api/hw/usage/releases")).status, 404);
  assert.equal((await api("GET", "/api/hw/usage/owner")).status, 404);
});

test("Nutzung zählt Einzel- und Mehrfachrelationen", async () => {
  const cat = await create("categories", { name: "Mainline" });
  const unused = await create("categories", { name: "Premium" });
  const ser = await create("collections", { name: "HW J-Imports", category: cat.id });
  const lic = await create("subseries", { name: "Mazda" });
  const rel = await create("releases", {
    name: "Mazda RX-7", year: 2024, status: "normal", category: cat.id, collection: ser.id, subseries: lic.id,
  });
  const e1 = await create("error_types", { name: "Falsche Räder" });
  const e2 = await create("error_types", { name: "Ohne Tampo" });
  await create("items", { release: rel.id, packaging: "sealed", is_error: true, error_types: [e1.id, e2.id] });
  await create("items", { release: rel.id, packaging: "loose", is_error: true, error_types: [e1.id] });

  const u = await usage("categories");
  assert.deepEqual(u[cat.id], { total: 2, by: { collections: 1, releases: 1 } });
  assert.equal(u[unused.id], undefined);

  const ue = await usage("error_types");
  assert.deepEqual(ue[e1.id], { total: 2, by: { items: 2 } });
  assert.deepEqual(ue[e2.id], { total: 1, by: { items: 1 } });
});

test("Löschen mit Verweisen wird abgewiesen, ohne Verweise erlaubt", async () => {
  const cat = (await api("GET", `/api/collections/categories/records?filter=${encodeURIComponent('name="Mainline"')}`)).data.items[0];
  const r = await del("categories", cat.id);
  assert.equal(r.status, 400);
  assert.match(r.data.message, /Wird noch verwendet: .*1 Kollektion/);
  assert.match(r.data.message, /1 Release/);

  // Optionaler Verweis: PocketBase würde ihn sonst still leeren
  const lic = (await api("GET", "/api/collections/subseries/records")).data.items[0];
  assert.equal((await del("subseries", lic.id)).status, 400);
  const rel = (await api("GET", "/api/collections/releases/records")).data.items[0];
  assert.equal(rel.subseries, lic.id);

  // Mehrfachrelation
  const err = (await api("GET", "/api/collections/error_types/records")).data.items[0];
  const re = await del("error_types", err.id);
  assert.equal(re.status, 400);
  assert.match(re.data.message, /Exemplar/);

  // Unbenutzt: löschbar
  const premium = (await api("GET", `/api/collections/categories/records?filter=${encodeURIComponent('name="Premium"')}`)).data.items[0];
  assert.equal((await del("categories", premium.id)).status, 204);
});

test("nach Entfernen der Verweise lässt sich löschen", async () => {
  for (const it of (await api("GET", "/api/collections/items/records")).data.items) {
    assert.equal((await del("items", it.id)).status, 204);
  }
  for (const rel of (await api("GET", "/api/collections/releases/records")).data.items) {
    assert.equal((await del("releases", rel.id)).status, 204);
  }
  const cat = (await api("GET", "/api/collections/categories/records")).data.items[0];
  // Kollektion zeigt noch auf die Kategorie
  assert.equal((await del("categories", cat.id)).status, 400);
  const ser = (await api("GET", "/api/collections/collections/records")).data.items[0];
  assert.equal((await del("collections", ser.id)).status, 204);
  assert.equal((await del("categories", cat.id)).status, 204);
  assert.deepEqual(await usage("categories"), {});
  const lic = (await api("GET", "/api/collections/subseries/records")).data.items[0];
  assert.equal((await del("subseries", lic.id)).status, 204);
});

test("Logo: Upload, Abruf nur mit File-Token, Entfernen", async () => {
  // 1×1-PNG
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64",
  );
  const form = new FormData();
  form.append("name", "Collectors");
  form.append("logo", new Blob([png], { type: "image/png" }), "logo.png");
  const r = await fetch(`${BASE}/api/collections/categories/records`, { method: "POST", headers: { cookie }, body: form });
  assert.equal(r.status, 200);
  const rec = await r.json();
  assert.match(rec.logo, /^logo_\w+\.png$/);

  const url = `${BASE}/api/files/categories/${rec.id}/${rec.logo}`;
  assert.notEqual((await fetch(url)).status, 200);

  const tok = await fetch(`${BASE}/api/files/token`, { method: "POST", headers: { cookie } });
  assert.equal(tok.status, 200);
  const { token } = await tok.json();
  const file = await fetch(`${url}?token=${token}`);
  assert.equal(file.status, 200);
  assert.equal(file.headers.get("content-type"), "image/png");

  const rm = await api("PATCH", `/api/collections/categories/records/${rec.id}`, { logo: null });
  assert.equal(rm.status, 200);
  assert.equal(rm.data.logo, "");
});

test("Einordnung Kollektion → Serie, Unterserie: Nutzung und Löschsperre; Marken, Lackarten, Radtypen, Lagerorte und Händler entfallen", async () => {
  for (const name of ["retailers", "brands", "paint_types", "wheel_types", "storage_locations", "licensors"]) {
    assert.equal((await api("GET", `/api/collections/${name}/records`)).status, 404, name);
  }
  assert.equal((await api("GET", "/api/hw/usage/brands")).status, 404);

  const dc = await create("subseries", { name: "DC" });
  const cat = await create("categories", { name: "Mainline 2" });
  const ser = await create("collections", { name: "Batman", category: cat.id });
  const rel = await create("releases", {
    name: "BATMAN: Classic TV Series", year: 2026, status: "normal",
    category: cat.id, collection: ser.id, subseries: dc.id,
  });
  assert.equal(rel.brand, undefined);
  assert.equal(rel.paint_type, undefined);

  // Serie kann zu mehreren Kollektionen gehören, Unterserie zu mehreren Serien
  // und/oder Kollektionen (alles optional); Jahresnr. 105/250 und Kollektionsnr. 3/5 am Release
  const ser2 = await create("collections", { name: "DC Comics", category: cat.id });
  const sr = await create("series", { name: "BATMAN: Classic TV Series", collections: [ser.id, ser2.id] });
  assert.deepEqual(sr.collections, [ser.id, ser2.id]);
  const free = await create("series", { name: "Ohne Kollektion" });
  assert.deepEqual(free.collections, []);
  const both = await create("subseries", { name: "Classic", series: [sr.id, free.id], collections: [ser2.id] });
  assert.deepEqual([both.series, both.collections], [[sr.id, free.id], [ser2.id]]);
  assert.deepEqual((await usage("series"))[sr.id], { total: 1, by: { subseries: 1 } });
  assert.deepEqual((await usage("collections"))[ser2.id], { total: 2, by: { series: 1, subseries: 1 } });
  assert.equal((await del("series", sr.id)).status, 400);
  assert.equal((await del("subseries", both.id)).status, 204);
  // Release bleibt bei je einer Serie (PocketBase speichert aus einer Liste nur einen Wert)
  const two = await api("PATCH", `/api/collections/releases/records/${rel.id}`, { series: [sr.id, free.id] });
  assert.equal(two.status, 200);
  assert.equal(typeof two.data.series, "string");
  assert.equal((await api("PATCH", `/api/collections/releases/records/${rel.id}`, { series: "" })).status, 200);
  assert.equal((await del("series", free.id)).status, 204);
  const upd = await api("PATCH", `/api/collections/releases/records/${rel.id}`, {
    series: sr.id, year_no: 105, year_total: 250, collection_no: 3, collection_total: 5,
  });
  assert.equal(upd.status, 200);
  assert.deepEqual(
    [upd.data.series, upd.data.year_no, upd.data.year_total, upd.data.collection_no, upd.data.collection_total],
    [sr.id, 105, 250, 3, 5],
  );
  assert.deepEqual((await usage("collections"))[ser.id], { total: 2, by: { releases: 1, series: 1 } });
  assert.equal((await del("collections", ser.id)).status, 400);

  assert.deepEqual((await usage("subseries"))[dc.id], { total: 1, by: { releases: 1 } });
  const r = await del("subseries", dc.id);
  assert.equal(r.status, 400);
  assert.match(r.data.message, /1 Release/);

  assert.equal((await del("releases", rel.id)).status, 204);
  assert.equal((await del("series", sr.id)).status, 204);
  assert.equal((await del("collections", ser2.id)).status, 204);
  assert.equal((await del("subseries", dc.id)).status, 204);
  assert.equal((await del("collections", ser.id)).status, 204);
  assert.equal((await del("categories", cat.id)).status, 204);
});
