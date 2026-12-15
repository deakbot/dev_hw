// Ende-zu-Ende-Test für die Sammlung: Kennzahlen je Release (View
// release_stats) und die Filter, die die Sammlung daraus baut.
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
  const isForm = body instanceof FormData;
  const r = await fetch(`${BASE}${path}`, {
    method,
    headers: { cookie, ...(body && !isForm ? { "Content-Type": "application/json" } : {}) },
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  });
  const text = await r.text();
  return { status: r.status, data: text ? JSON.parse(text) : null };
}

const create = async (collection, body) => {
  const r = await api("POST", `/api/collections/${collection}/records`, body);
  assert.equal(r.status, 200, `${collection} anlegen: ${JSON.stringify(r.data)}`);
  return r.data;
};

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

async function photo(item, role, name) {
  const fd = new FormData();
  fd.append("item", item);
  fd.append("role", role);
  fd.append("file", new Blob([PNG], { type: "image/png" }), name);
  return create("item_photos", fd);
}

/** IDs der Releases, die der Filter liefert, sortiert nach Name */
async function names(filter) {
  const q = new URLSearchParams({ filter, sort: "name", perPage: "200", fields: "name" });
  const r = await api("GET", `/api/collections/releases/records?${q}`);
  assert.equal(r.status, 200, `Filter ${filter}: ${JSON.stringify(r.data)}`);
  return r.data.items.map((x) => x.name);
}

const S = "release_stats_via_release";

test("release_stats: Anzahl, Error, Fotos, Titelfoto, Lagerorte", async () => {
  const box = await create("storage_locations", { name: "Box 1", sort: 2 });
  const vitrine = await create("storage_locations", { name: "Vitrine A", sort: 1 });

  const a = await create("releases", { name: "A Twin Mill", year: 2025, status: "normal" });
  const b = await create("releases", { name: "B Bone Shaker", year: 2026, status: "th" });
  const c = await create("releases", { name: "C Camaro", year: 2026, status: "normal" });

  const a1 = await create("items", { release: a.id, packaging: "sealed", location: box.id });
  const a2 = await create("items", { release: a.id, packaging: "loose", location: vitrine.id, is_error: true });
  await create("items", { release: a.id, packaging: "sealed", location: box.id });
  const b1 = await create("items", { release: b.id, packaging: "opened" });

  await photo(a1.id, "back", "rueck.png");
  const front = await photo(a2.id, "front", "vorne.png");

  const r = await api("GET", `/api/collections/release_stats/records?perPage=50`);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const by = Object.fromEntries(r.data.items.map((s) => [s.id, s]));

  assert.equal(by[a.id].items, 3);
  assert.equal(by[a.id].errors, 1);
  assert.equal(by[a.id].packed, 2);
  assert.equal(by[a.id].loose, 1);
  assert.equal(by[a.id].photos, 2);
  // Vorderseite wird Titelfoto, auch wenn es nicht das erste Foto ist
  assert.equal(by[a.id].cover, front.id);
  assert.equal(by[a.id].cover_file, front.file);
  assert.equal(by[a.id].locations, "Vitrine A, Box 1");

  assert.equal(by[b.id].items, 1);
  assert.equal(by[b.id].photos, 0);
  assert.equal(by[b.id].cover, "");
  assert.equal(by[b.id].locations, "");

  assert.equal(by[c.id].items, 0);

  // Titelfoto ist über item_photos abrufbar (geschützt → Token)
  const tok = await api("POST", "/api/files/token");
  const img = await fetch(`${BASE}/api/files/item_photos/${by[a.id].cover}/${by[a.id].cover_file}?token=${tok.data.token}`);
  assert.equal(img.status, 200);

  // Filter wie in der Sammlung, über die Rückverknüpfung der View
  assert.deepEqual(await names(`${S}.items ?> 1`), ["A Twin Mill"]);
  assert.deepEqual(await names(`${S}.photos ?> 0`), ["A Twin Mill"]);
  assert.deepEqual(await names(`${S}.photos ?= 0`), ["B Bone Shaker", "C Camaro"]);
  assert.deepEqual(await names(`${S}.items ?= 0`), ["C Camaro"]);
  assert.deepEqual(await names(`${S}.loose ?> 0`), ["A Twin Mill"]);
  assert.deepEqual(await names(`${S}.packed ?> 0`), ["A Twin Mill", "B Bone Shaker"]);

  // Exemplar-Felder direkt über die Rückverknüpfung
  assert.deepEqual(await names(`items_via_release.is_error ?= true`), ["A Twin Mill"]);
  assert.deepEqual(await names(`items_via_release.location ?= "${vitrine.id}"`), ["A Twin Mill"]);
  assert.deepEqual(await names(`items_via_release.packaging ?= "opened"`), ["B Bone Shaker"]);

  // Kennzahlen mit der Liste laden
  const list = await api("GET", `/api/collections/releases/records?sort=name&expand=${S}`);
  assert.equal(list.data.items[0].expand[S][0].items, 3);

  // Exemplare der gefilterten Releases zählen (Kopfzeile der Sammlung):
  // derselbe Filter mit Präfix "release."
  const it = await api("GET", `/api/collections/items/records?perPage=1&filter=${encodeURIComponent(`release.${S}.items ?> 1`)}`);
  assert.equal(it.data.totalItems, 3);
  assert.equal(b1.release, b.id);
});

test("die View zählt nicht als Verweis: Release ohne Exemplare bleibt löschbar", async () => {
  const r = await create("releases", { name: "Ohne Exemplar", year: 2026, status: "normal" });
  assert.equal((await api("DELETE", `/api/collections/releases/records/${r.id}`)).status, 204);
});

test("release_stats ist nur angemeldet lesbar und nicht beschreibbar", async () => {
  const anon = await fetch(`${BASE}/api/collections/release_stats/records`);
  const body = await anon.json();
  assert.ok(anon.status !== 200 || body.items.length === 0);
  const w = await api("POST", "/api/collections/release_stats/records", { items: 5 });
  assert.notEqual(w.status, 200);
});
