/// <reference path="../../data/dev/pb_data/types.d.ts" />
// Logos für die Einordnung und Kartenvorschau für die Galerie.
//
// - categories, subseries, retailers: neues Feld "logo"
// - series: Feld "image" heißt jetzt "logo" (einheitlich)
// - releases: "card_preview" = gerenderte Karte aus dem Card Designer
//   (wird beim Speichern im Card Designer erzeugt; die Galerie zeigt sie)

const LOGO_MIMES = ["image/png", "image/svg+xml", "image/webp", "image/jpeg"];

function logoField() {
  return new FileField({
    name: "logo",
    maxSelect: 1,
    maxSize: 5242880,
    mimeTypes: LOGO_MIMES,
    thumbs: ["160x0"],
    protected: true,
  });
}

migrate((app) => {
  for (const name of ["categories", "subseries", "retailers"]) {
    const c = app.findCollectionByNameOrId(name);
    c.fields.add(logoField());
    app.save(c);
  }

  const series = app.findCollectionByNameOrId("series");
  const image = series.fields.getByName("image");
  image.name = "logo";
  image.mimeTypes = LOGO_MIMES;
  image.maxSize = 5242880;
  image.thumbs = ["160x0"];
  app.save(series);

  const releases = app.findCollectionByNameOrId("releases");
  releases.fields.add(new FileField({
    name: "card_preview",
    maxSelect: 1,
    maxSize: 10485760,
    mimeTypes: ["image/png", "image/webp"],
    thumbs: ["240x0", "480x0"],
    protected: true,
  }));
  app.save(releases);
}, (app) => {
  for (const name of ["categories", "subseries", "retailers"]) {
    const c = app.findCollectionByNameOrId(name);
    c.fields.removeByName("logo");
    app.save(c);
  }

  const series = app.findCollectionByNameOrId("series");
  const logo = series.fields.getByName("logo");
  logo.name = "image";
  app.save(series);

  const releases = app.findCollectionByNameOrId("releases");
  releases.fields.removeByName("card_preview");
  app.save(releases);
});
