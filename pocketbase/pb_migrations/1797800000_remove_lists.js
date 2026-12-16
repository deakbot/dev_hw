/// <reference path="../../data/dev/pb_data/types.d.ts" />
// Weg mit Lackarten, Radtypen, Lagerorten und Marken (entschieden am 16.12.2026).
//
//   releases.paint_type, releases.wheel_type, releases.brand  entfallen
//   items.location                                            entfällt
//   paint_types, wheel_types, storage_locations, brands       werden gelöscht
//   release_stats                                             ohne Spalte "locations"
//
// Die Marke geht im Modell auf (Freitext am Release, z. B. „BATMAN: Classic
// TV Series“). In den Kartenvorlagen fallen Logo-Elemente mit der Quelle
// "brand" weg, der Platzhalter {marke} wird leer.
//
// Runter legt Felder und Collections leer wieder an; die Daten sind verloren.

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

// Gemeinsamer Teil der Kennzahlen-View (siehe 1797500000_release_stats.js)
const STATS = `
SELECT
  r.id AS id,
  r.id AS release,
  CAST((SELECT COUNT(*) FROM items i WHERE i.release = r.id) AS INTEGER) AS items,
  CAST((SELECT COUNT(*) FROM items i WHERE i.release = r.id AND i.is_error = TRUE) AS INTEGER) AS errors,
  CAST((SELECT COUNT(*) FROM items i WHERE i.release = r.id AND i.packaging != 'loose') AS INTEGER) AS packed,
  CAST((SELECT COUNT(*) FROM items i WHERE i.release = r.id AND i.packaging = 'loose') AS INTEGER) AS loose,
  CAST((SELECT COUNT(*) FROM item_photos p JOIN items i ON i.id = p.item WHERE i.release = r.id) AS INTEGER) AS photos,
  CAST(COALESCE((
    SELECT p.id FROM item_photos p JOIN items i ON i.id = p.item
    WHERE i.release = r.id
    ORDER BY (p.role = 'front') DESC, i.created, p.sort, p.created LIMIT 1
  ), '') AS TEXT) AS cover,
  CAST(COALESCE((
    SELECT p.file FROM item_photos p JOIN items i ON i.id = p.item
    WHERE i.release = r.id
    ORDER BY (p.role = 'front') DESC, i.created, p.sort, p.created LIMIT 1
  ), '') AS TEXT) AS cover_file`;

const QUERY_WITHOUT_LOCATIONS = STATS + `
FROM releases r
`;

const QUERY_WITH_LOCATIONS = STATS + `,
  CAST(COALESCE((
    SELECT GROUP_CONCAT(name, ', ') FROM (
      SELECT DISTINCT l.name AS name FROM items i JOIN storage_locations l ON l.id = i.location
      WHERE i.release = r.id ORDER BY l.sort, l.name
    )
  ), '') AS TEXT) AS locations
FROM releases r
`;

// Kartenvorlagen: Marken-Logos entfernen, {marke} leeren
function dropBrand(app) {
  const templates = app.findAllRecords("card_templates");
  for (let i = 0; i < templates.length; i++) {
    const rec = templates[i];
    const raw = rec.getString("definition");
    if (!raw) continue;
    const def = JSON.parse(raw);
    if (!def || !Array.isArray(def.elements)) continue;
    let changed = false;
    def.elements = def.elements.filter((e) => {
      if (e && e.type === "logo" && e.source === "brand") {
        changed = true;
        return false;
      }
      return true;
    });
    def.elements.forEach((e) => {
      if (e && typeof e.text === "string" && e.text.indexOf("{marke}") >= 0) {
        e.text = e.text.split("{marke}").join("");
        changed = true;
      }
    });
    if (changed) {
      rec.set("definition", def);
      app.save(rec);
    }
  }
  const releases = app.findAllRecords("releases");
  for (let i = 0; i < releases.length; i++) {
    const rec = releases[i];
    const raw = rec.getString("card_overrides");
    if (!raw || raw.indexOf("{marke}") < 0) continue;
    const ov = JSON.parse(raw);
    if (!ov || typeof ov !== "object") continue;
    Object.keys(ov).forEach((k) => {
      if (ov[k] && typeof ov[k].text === "string") ov[k].text = ov[k].text.split("{marke}").join("");
    });
    rec.set("card_overrides", ov);
    app.save(rec);
  }
}

migrate((app) => {
  dropBrand(app);

  const stats = app.findCollectionByNameOrId("release_stats");
  stats.viewQuery = QUERY_WITHOUT_LOCATIONS;
  app.save(stats);

  const releases = app.findCollectionByNameOrId("releases");
  releases.removeIndex("idx_releases_brand");
  releases.fields.removeByName("brand");
  releases.fields.removeByName("paint_type");
  releases.fields.removeByName("wheel_type");
  app.save(releases);

  const items = app.findCollectionByNameOrId("items");
  items.fields.removeByName("location");
  app.save(items);

  ["brands", "paint_types", "wheel_types", "storage_locations"].forEach((name) => {
    app.delete(app.findCollectionByNameOrId(name));
  });
}, (app) => {
  function lookup(name, extra) {
    const c = new Collection(Object.assign({
      type: "base",
      name: name,
      fields: [
        { name: "name", type: "text", required: true, max: 120, presentable: true },
        { name: "sort", type: "number", onlyInt: true },
      ].concat(extra || [], timestamps()),
      indexes: ["CREATE UNIQUE INDEX idx_" + name + "_name ON " + name + " (name)"],
    }, rules()));
    app.save(c);
    return c;
  }
  const paintTypes = lookup("paint_types");
  const wheelTypes = lookup("wheel_types", [{ name: "note", type: "text" }]);
  const locations = lookup("storage_locations", [{ name: "note", type: "text" }]);

  const licensors = app.findCollectionByNameOrId("licensors");
  const brands = new Collection(Object.assign({
    type: "base",
    name: "brands",
    fields: [
      { name: "name", type: "text", required: true, max: 160, presentable: true },
      { name: "licensor", type: "relation", collectionId: licensors.id, maxSelect: 1, required: true },
      { name: "logo", type: "file", maxSelect: 1, maxSize: 5242880, mimeTypes: LOGO_MIMES, thumbs: ["160x0"], protected: true },
      { name: "note", type: "text" },
    ].concat(timestamps()),
    indexes: ["CREATE UNIQUE INDEX idx_brands_licensor_name ON brands (licensor, name)"],
  }, rules()));
  app.save(brands);

  const releases = app.findCollectionByNameOrId("releases");
  releases.fields.add(new RelationField({ name: "paint_type", collectionId: paintTypes.id, maxSelect: 1 }));
  releases.fields.add(new RelationField({ name: "wheel_type", collectionId: wheelTypes.id, maxSelect: 1 }));
  releases.fields.add(new RelationField({ name: "brand", collectionId: brands.id, maxSelect: 1 }));
  releases.addIndex("idx_releases_brand", false, "brand", "");
  app.save(releases);

  const items = app.findCollectionByNameOrId("items");
  items.fields.add(new RelationField({ name: "location", collectionId: locations.id, maxSelect: 1 }));
  app.save(items);

  const stats = app.findCollectionByNameOrId("release_stats");
  stats.viewQuery = QUERY_WITH_LOCATIONS;
  app.save(stats);
});
