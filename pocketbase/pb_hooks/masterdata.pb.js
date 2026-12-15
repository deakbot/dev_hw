/// <reference path="../../data/dev/pb_data/types.d.ts" />
// Stammdaten: Nutzung zählen und Löschen nur ohne Verweise.
//
//   GET /api/hw/usage/{collection}  → { "<id>": { total, by: { releases: n, … } } }
//
// Das Löschen eines Stammdatensatzes, auf den noch etwas zeigt, wird mit 400
// abgewiesen. Ohne diese Sperre würde PocketBase optionale Verweise still
// leeren (z. B. die Lackart in allen Releases). Dasselbe gilt für Releases:
// Löschen erst, wenn keine Exemplare und kein „Teil von“ mehr darauf zeigen.

routerAdd("GET", "/api/hw/usage/{collection}", (e) => {
  const refs = require(`${__hooks}/lib/refs.js`);
  const name = e.request.pathValue("collection");
  if (refs.MASTER.indexOf(name) < 0) {
    throw new NotFoundError("Unbekannte Stammdaten.");
  }
  return e.json(200, refs.usage(e.app, name));
}, $apis.requireAuth("owner"));

onRecordDelete((e) => {
  const refs = require(`${__hooks}/lib/refs.js`);
  const msg = refs.blockingMessage(e.app, e.record);
  if (msg) throw new BadRequestError(msg);
  e.next();
},
  "categories",
  "series",
  "subseries",
  "licensors",
  "brands",
  "paint_types",
  "wheel_types",
  "storage_locations",
  "error_types",
  "card_templates",
  // Releases: Exemplare (Pflichtverweis) und „Teil von“ anderer Releases
  // (optional, würde sonst still geleert)
  "releases",
);
