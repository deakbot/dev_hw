// Einordnung: Verknüpfungen Kollektion → Serie → Unterserie (optional).
//   npm test (im Repo-Wurzelordner)
import { test } from "node:test";
import assert from "node:assert/strict";
import { fits, linksOf, pick } from "../src/lib/classification.ts";

// Mainline: Kollektion Batman (mit Serie TV Series), Kollektion Dream Garage
// Unterserien: DC (frei), Classic (an der Serie), Garage-Mix (an der Kollektion), Doppelt (an beiden)
const lists = {
  collections: [
    { id: "batman", category: "main" },
    { id: "garage", category: "main" },
    { id: "boulevard", category: "premium" },
  ],
  series: [
    { id: "tv", collection: "batman" },
    { id: "frei", collection: "" },
  ],
  subseries: [
    { id: "dc" },
    { id: "classic", series: "tv" },
    { id: "mix", collection: "garage" },
    { id: "beide", series: "tv", collection: "batman" },
  ],
};
const rec = (level, id) => lists[{ collection: "collections", series: "series", subseries: "subseries" }[level]].find((r) => r.id === id);

test("Eltern auch mittelbar: Unterserie → Serie → Kollektion → Kategorie", () => {
  assert.deepEqual(linksOf("subseries", rec("subseries", "classic"), lists), { category: "main", collection: "batman", series: "tv" });
  assert.deepEqual(linksOf("subseries", rec("subseries", "mix"), lists), { category: "main", collection: "garage", series: undefined });
  assert.deepEqual(linksOf("subseries", rec("subseries", "dc"), lists), { category: undefined, collection: undefined, series: undefined });
  assert.deepEqual(linksOf("series", rec("series", "frei"), lists), { category: undefined, collection: undefined, series: undefined });
});

test("Passt: ohne Verknüpfung immer, sonst nur gleiche Eltern", () => {
  const sel = { category: "main", collection: "garage" };
  assert.equal(fits("series", rec("series", "tv"), sel, lists), false);
  assert.equal(fits("series", rec("series", "frei"), sel, lists), true);
  assert.equal(fits("subseries", rec("subseries", "dc"), sel, lists), true);
  assert.equal(fits("subseries", rec("subseries", "mix"), sel, lists), true);
  assert.equal(fits("subseries", rec("subseries", "classic"), sel, lists), false);
  assert.equal(fits("collection", rec("collection", "boulevard"), sel, lists), false);
  assert.equal(fits("subseries", rec("subseries", "beide"), { series: "frei" }, lists), false);
});

test("Wählen übernimmt die Eltern", () => {
  assert.deepEqual(pick("subseries", "classic", {}, lists), { category: "main", collection: "batman", series: "tv", subseries: "classic" });
  assert.deepEqual(pick("subseries", "mix", { series: "frei" }, lists), { category: "main", collection: "garage", series: "frei", subseries: "mix" });
  // Unterserie ohne Verknüpfung ändert nichts an den Eltern
  assert.deepEqual(pick("subseries", "dc", { collection: "garage" }, lists), { collection: "garage", subseries: "dc" });
  // Serie ohne Kollektion behält die gewählte Kollektion
  assert.deepEqual(pick("series", "frei", { collection: "garage" }, lists), { collection: "garage", series: "frei" });
});

test("Wählen leert, was nicht mehr passt", () => {
  const sel = { category: "main", collection: "batman", series: "tv", subseries: "classic" };
  assert.deepEqual(pick("collection", "garage", sel, lists), { category: "main", collection: "garage", series: "", subseries: "" });
  assert.deepEqual(pick("category", "premium", sel, lists), { category: "premium", collection: "", series: "", subseries: "" });
  // freie Serie und freie Unterserie bleiben
  assert.deepEqual(pick("collection", "garage", { series: "frei", subseries: "dc" }, lists), { category: "main", collection: "garage", series: "frei", subseries: "dc" });
  // Leeren entfernt nur den Eintrag selbst
  assert.deepEqual(pick("series", "", sel, lists), { ...sel, series: "" });
});
