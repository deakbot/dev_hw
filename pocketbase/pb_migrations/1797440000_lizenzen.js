/// <reference path="../../data/dev/pb_data/types.d.ts" />
// Lizenzen statt Händler.
//
// Neue Achse der Einordnung, unabhängig von Kategorie → Serie → Unterserie:
//   licensors (Lizenzgeber, z. B. DC, Marvel)
//     → brands (Marken, z. B. „Batman: Classic TV Series“), je mit Logo
// releases bekommt "licensor" und "brand". Wie bei Kategorie und Serie wird
// der Lizenzgeber mitgespeichert, damit er sich ohne Marke wählen und
// direkt filtern lässt.
//
// Händler (retailers, releases.retailer) entfallen. Sie wurden nicht gebraucht.

const OWNER = '@request.auth.collectionName = "owner"';
const LOGO_MIMES = ["image/png", "image/svg+xml", "image/webp", "image/jpeg"];

function rules() {
  return { listRule: OWNER, viewRule: OWNER, createRule: OWNER, updateRule: OWNER, deleteRule: OWNER };
}

function timestamps() {
  return [
    { name: "created", type: "autodate", onCreate: true, onUpdate: false },
    { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
  ];
}

function logo() {
  return { name: "logo", type: "file", maxSelect: 1, maxSize: 5242880, mimeTypes: LOGO_MIMES, thumbs: ["160x0"], protected: true };
}

migrate((app) => {
  const licensors = new Collection(Object.assign({
    type: "base",
    name: "licensors",
    fields: [
      { name: "name", type: "text", required: true, max: 120, presentable: true },
      logo(),
      { name: "sort", type: "number", onlyInt: true },
      { name: "note", type: "text" },
    ].concat(timestamps()),
    indexes: ["CREATE UNIQUE INDEX idx_licensors_name ON licensors (name)"],
  }, rules()));
  app.save(licensors);

  const brands = new Collection(Object.assign({
    type: "base",
    name: "brands",
    fields: [
      { name: "name", type: "text", required: true, max: 160, presentable: true },
      { name: "licensor", type: "relation", collectionId: licensors.id, maxSelect: 1, required: true },
      logo(),
      { name: "note", type: "text" },
    ].concat(timestamps()),
    indexes: [
      // Derselbe Markenname darf bei verschiedenen Lizenzgebern vorkommen
      "CREATE UNIQUE INDEX idx_brands_licensor_name ON brands (licensor, name)",
    ],
  }, rules()));
  app.save(brands);

  const releases = app.findCollectionByNameOrId("releases");
  releases.fields.removeByName("retailer");
  releases.fields.add(new RelationField({ name: "licensor", collectionId: licensors.id, maxSelect: 1 }));
  releases.fields.add(new RelationField({ name: "brand", collectionId: brands.id, maxSelect: 1 }));
  releases.addIndex("idx_releases_brand", false, "brand", "");
  app.save(releases);

  app.delete(app.findCollectionByNameOrId("retailers"));
}, (app) => {
  const retailers = new Collection(Object.assign({
    type: "base",
    name: "retailers",
    fields: [
      { name: "name", type: "text", required: true, max: 120, presentable: true },
      { name: "edition", type: "text", max: 120 },
      { name: "note", type: "text" },
      logo(),
    ].concat(timestamps()),
    indexes: ["CREATE UNIQUE INDEX idx_retailers_name ON retailers (name)"],
  }, rules()));
  app.save(retailers);

  const releases = app.findCollectionByNameOrId("releases");
  releases.removeIndex("idx_releases_brand");
  releases.fields.removeByName("brand");
  releases.fields.removeByName("licensor");
  releases.fields.add(new RelationField({ name: "retailer", collectionId: retailers.id, maxSelect: 1 }));
  app.save(releases);

  app.delete(app.findCollectionByNameOrId("brands"));
  app.delete(app.findCollectionByNameOrId("licensors"));
});
