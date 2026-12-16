/// <reference path="../../data/dev/pb_data/types.d.ts" />
// Card Designer: Gestaltung der Serie auf der Karte.
//
// series.band_color und series.text_color (#RRGGBB, leer = Farbe der
// Vorlage) färben Formen und Texte, deren Farbquelle die Serie ist.
// series.band_pattern ist der Bandhintergrund (Muster im Serienband), den
// eine Form der Vorlage auf ihre Fläche zuschneidet.

const COLOR = "^#[0-9A-Fa-f]{6}$";

migrate((app) => {
  const c = app.findCollectionByNameOrId("series");
  c.fields.add(new TextField({ name: "band_color", max: 7, pattern: COLOR }));
  c.fields.add(new TextField({ name: "text_color", max: 7, pattern: COLOR }));
  c.fields.add(new FileField({
    name: "band_pattern",
    maxSelect: 1,
    maxSize: 5242880,
    mimeTypes: ["image/png", "image/svg+xml", "image/webp", "image/jpeg"],
    thumbs: ["240x0"],
    protected: true,
  }));
  app.save(c);
}, (app) => {
  const c = app.findCollectionByNameOrId("series");
  for (const name of ["band_color", "text_color", "band_pattern"]) c.fields.removeByName(name);
  app.save(c);
});
