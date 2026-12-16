// Einordnung: Verknüpfungen Kollektion → Serie → Unterserie (optional, mehrfach).
//   npm test (im Repo-Wurzelordner)
import { test } from "node:test";
import assert from "node:assert/strict";
import { fits, parentsOf, pick } from "../src/lib/classification.ts";

// Kollektionen: Batman und Garage (Mainline), Boulevard (Premium)
// Serien: TV (Batman), Mehrfach (Batman und Garage), Frei (ohne Kollektion)
// Unterserien: DC (frei), Classic (Serie TV), Mix (Kollektion Garage),
//   Beide (Serie TV, Kollektion Batman), Weit (Serien TV und Mehrfach)
const lists = {
  collections: [
    { id: "batman", category: "main" },
    { id: "garage", category: "main" },
    { id: "boulevard", category: "premium" },
  ],
  series: [
    { id: "tv", collections: ["batman"] },
    { id: "mehrfach", collections: ["batman", "garage"] },
    { id: "frei", collections: [] },
  ],
  subseries: [
    { id: "dc", series: [], collections: [] },
    { id: "classic", series: ["tv"], collections: [] },
    { id: "mix", series: [], collections: ["garage"] },
    { id: "beide", series: ["tv"], collections: ["batman"] },
    { id: "weit", series: ["tv", "mehrfach"], collections: [] },
  ],
};
const rec = (level, id) => lists[{ collection: "collections", series: "series", subseries: "subseries" }[level]].find((r) => r.id === id);

test("Eltern auch mittelbar und mehrfach", () => {
  assert.deepEqual(parentsOf("subseries", rec("subseries", "classic"), "collection", lists), ["batman"]);
  assert.deepEqual(parentsOf("subseries", rec("subseries", "weit"), "collection", lists), ["batman", "garage"]);
  assert.deepEqual(parentsOf("subseries", rec("subseries", "weit"), "category", lists), ["main"]);
  assert.deepEqual(parentsOf("subseries", rec("subseries", "mix"), "series", lists), []);
  assert.deepEqual(parentsOf("series", rec("series", "frei"), "collection", lists), []);
  // Einzelwert wird wie eine Liste behandelt
  assert.deepEqual(parentsOf("series", { id: "x", collections: "garage" }, "collection", lists), ["garage"]);
});

test("Passt: ohne Verknüpfung immer, sonst wenn der gewählte Elternteil dabei ist", () => {
  const garage = { category: "main", collection: "garage" };
  assert.equal(fits("series", rec("series", "tv"), garage, lists), false);
  assert.equal(fits("series", rec("series", "mehrfach"), garage, lists), true);
  assert.equal(fits("series", rec("series", "frei"), garage, lists), true);
  assert.equal(fits("subseries", rec("subseries", "dc"), garage, lists), true);
  assert.equal(fits("subseries", rec("subseries", "classic"), garage, lists), false);
  assert.equal(fits("subseries", rec("subseries", "weit"), garage, lists), true);
  assert.equal(fits("subseries", rec("subseries", "weit"), { series: "frei" }, lists), false);
  assert.equal(fits("collection", rec("collection", "boulevard"), garage, lists), false);
});

test("Wählen übernimmt eindeutige Eltern", () => {
  assert.deepEqual(pick("subseries", "classic", {}, lists), { category: "main", collection: "batman", series: "tv", subseries: "classic" });
  // Mehrere Serien: Serie bleibt offen, Kollektion nur, wenn eindeutig
  assert.deepEqual(pick("subseries", "weit", {}, lists), { category: "main", collection: "", series: "", subseries: "weit" });
  // Schnittmenge: Serie Mehrfach (Batman, Garage) + Unterserie Mix (Garage) → Garage
  assert.deepEqual(pick("subseries", "mix", { series: "mehrfach" }, lists), {
    category: "main", collection: "garage", series: "mehrfach", subseries: "mix",
  });
  // Passender Elternteil bleibt, auch wenn mehrere möglich wären
  assert.deepEqual(pick("series", "mehrfach", { collection: "garage" }, lists), { category: "main", collection: "garage", series: "mehrfach" });
  // Unterserie ohne Verknüpfung: Eltern bleiben (die Kategorie folgt der gewählten Kollektion)
  assert.deepEqual(pick("subseries", "dc", { collection: "garage" }, lists), { category: "main", collection: "garage", subseries: "dc" });
});

test("Wählen leert, was nicht mehr passt", () => {
  const sel = { category: "main", collection: "batman", series: "tv", subseries: "classic" };
  assert.deepEqual(pick("collection", "garage", sel, lists), { category: "main", collection: "garage", series: "", subseries: "" });
  assert.deepEqual(pick("category", "premium", sel, lists), { category: "premium", collection: "", series: "", subseries: "" });
  // Serie in mehreren Kollektionen bleibt beim Wechsel zwischen ihnen
  assert.deepEqual(pick("collection", "garage", { collection: "batman", series: "mehrfach" }, lists), {
    category: "main", collection: "garage", series: "mehrfach",
  });
  // Gewählte Serie, die nicht zur Kollektion passt: Kollektion wird geleert
  assert.deepEqual(pick("series", "tv", { category: "main", collection: "garage" }, lists), { category: "main", collection: "batman", series: "tv" });
  // Leeren entfernt nur den Eintrag selbst
  assert.deepEqual(pick("series", "", sel, lists), { ...sel, series: "" });
});
