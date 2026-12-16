/// <reference path="../../data/dev/pb_data/types.d.ts" />
// Verknüpfungen der Einordnung (entschieden am 16.12.2026):
//
//   Serie       kann zu einer Kollektion gehören  (series.collection, nicht mehr Pflicht)
//   Unterserie  kann zu einer Serie und/oder Kollektion gehören
//               (subseries.series, subseries.collection, beide optional)
//
// Runter: Unterserie ohne Verknüpfungen, Serie braucht wieder eine Kollektion
// (scheitert, solange Serien ohne Kollektion existieren).

migrate((app) => {
  const collections = app.findCollectionByNameOrId("collections");
  const series = app.findCollectionByNameOrId("series");
  series.fields.getByName("collection").required = false;
  app.save(series);

  const subseries = app.findCollectionByNameOrId("subseries");
  subseries.fields.add(new RelationField({ name: "series", collectionId: series.id, maxSelect: 1 }));
  subseries.fields.add(new RelationField({ name: "collection", collectionId: collections.id, maxSelect: 1 }));
  subseries.addIndex("idx_subseries_series", false, "series", "");
  subseries.addIndex("idx_subseries_collection", false, "collection", "");
  app.save(subseries);
}, (app) => {
  const subseries = app.findCollectionByNameOrId("subseries");
  subseries.removeIndex("idx_subseries_series");
  subseries.removeIndex("idx_subseries_collection");
  subseries.fields.removeByName("series");
  subseries.fields.removeByName("collection");
  app.save(subseries);

  const series = app.findCollectionByNameOrId("series");
  series.fields.getByName("collection").required = true;
  app.save(series);
});
