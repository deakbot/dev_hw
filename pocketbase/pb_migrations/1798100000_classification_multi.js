/// <reference path="../../data/dev/pb_data/types.d.ts" />
// Mehrfache Verknüpfungen der Einordnung (entschieden am 16.12.2026):
//
//   Serie       kann zu mehreren Kollektionen gehören      series.collection → series.collections
//   Unterserie  kann zu mehreren Serien und Kollektionen   subseries.series (mehrfach),
//               gehören                                    subseries.collection → subseries.collections
//
// Alle optional. Vorhandene Einzelwerte übernimmt PocketBase als Liste.
// Die Indizes auf den Einzelspalten entfallen (Mehrfachrelationen sind JSON).
// Runter: wieder einzeln, es bleibt jeweils der erste Eintrag.

const MANY = 999;

function relation(app, collection, from, to, maxSelect) {
  const c = app.findCollectionByNameOrId(collection);
  const f = c.fields.getByName(from);
  f.name = to;
  f.maxSelect = maxSelect;
  app.save(c);
}

function setIndexes(app, collection, indexes) {
  const c = app.findCollectionByNameOrId(collection);
  c.indexes = indexes;
  app.save(c);
}

migrate((app) => {
  setIndexes(app, "series", []);
  setIndexes(app, "subseries", ["CREATE UNIQUE INDEX idx_subseries_name ON subseries (name)"]);
  relation(app, "series", "collection", "collections", MANY);
  relation(app, "subseries", "series", "series", MANY);
  relation(app, "subseries", "collection", "collections", MANY);
}, (app) => {
  relation(app, "subseries", "collections", "collection", 1);
  relation(app, "subseries", "series", "series", 1);
  relation(app, "series", "collections", "collection", 1);
  setIndexes(app, "series", ["CREATE INDEX idx_series_collection ON series (collection)"]);
  setIndexes(app, "subseries", [
    "CREATE UNIQUE INDEX idx_subseries_name ON subseries (name)",
    "CREATE INDEX idx_subseries_series ON subseries (series)",
    "CREATE INDEX idx_subseries_collection ON subseries (collection)",
  ]);
});
