// Verweise auf Stammdaten: Wer zeigt auf einen Datensatz?
// Wird in den Handlern per require(`${__hooks}/lib/refs.js`) geladen.
//
// Die Verweise werden aus dem Schema ermittelt (alle Relationsfelder, die auf
// die Collection zeigen). Neue Collections oder Felder sind damit automatisch
// erfasst.

// Stammdaten-Collections, die vor dem Löschen geprüft werden
var MASTER = [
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
];

// Anzeigenamen für die Meldung (Einzahl, Mehrzahl)
var LABELS = {
  releases: ["Release", "Releases"],
  items: ["Exemplar", "Exemplare"],
  series: ["Serie", "Serien"],
  subseries: ["Unterserie", "Unterserien"],
  brands: ["Marke", "Marken"],
  card_templates: ["Kartenvorlage", "Kartenvorlagen"],
};

function label(collection, n) {
  var l = LABELS[collection] || [collection, collection];
  return n + " " + (n === 1 ? l[0] : l[1]);
}

// Alle Relationsfelder, die auf die Collection mit dieser ID zeigen
function referencingFields(app, collectionId) {
  var out = [];
  var all = app.findAllCollections();
  for (var i = 0; i < all.length; i++) {
    var c = all[i];
    // Views (z. B. release_stats) sind berechnet und keine echten Verweise
    if (c.system || c.type === "view") continue;
    var fields = c.fields;
    for (var j = 0; j < fields.length; j++) {
      var f = fields[j];
      if (f.type() === "relation" && f.collectionId === collectionId) {
        out.push({ collection: c.name, field: f.name, multiple: f.isMultiple() });
      }
    }
  }
  return out;
}

// SQL-Quelle der Verweise: eine Zeile je (Datensatz, verwiesene ID).
// Einzelrelationen stehen als Text in der Spalte, Mehrfachrelationen als JSON-Array.
function refSource(r) {
  if (r.multiple) {
    return "SELECT je.value AS ref FROM {{" + r.collection + "}} t, " +
      "json_each(CASE WHEN json_valid(t.[[" + r.field + "]]) THEN t.[[" + r.field + "]] ELSE '[]' END) je";
  }
  return "SELECT [[" + r.field + "]] AS ref FROM {{" + r.collection + "}} WHERE [[" + r.field + "]] != ''";
}

// Nutzung aller Datensätze einer Collection:
// { "<id>": { total: 3, by: { releases: 2, series: 1 } } }
function usage(app, collectionName) {
  var col = app.findCollectionByNameOrId(collectionName);
  var refs = referencingFields(app, col.id);
  var result = {};
  for (var i = 0; i < refs.length; i++) {
    var r = refs[i];
    var rows = arrayOf(new DynamicModel({ ref: "", n: 0 }));
    app.db()
      .newQuery("SELECT ref, COUNT(*) AS n FROM (" + refSource(r) + ") GROUP BY ref")
      .all(rows);
    for (var k = 0; k < rows.length; k++) {
      var id = rows[k].ref;
      var n = rows[k].n;
      if (!result[id]) result[id] = { total: 0, by: {} };
      result[id].total += n;
      result[id].by[r.collection] = (result[id].by[r.collection] || 0) + n;
    }
  }
  return result;
}

// Verweise auf genau einen Datensatz: { releases: 2, series: 1 }
function countFor(app, record) {
  var refs = referencingFields(app, record.collection().id);
  var by = {};
  for (var i = 0; i < refs.length; i++) {
    var r = refs[i];
    var row = new DynamicModel({ n: 0 });
    app.db()
      .newQuery("SELECT COUNT(*) AS n FROM (" + refSource(r) + ") WHERE ref = {:id}")
      .bind({ id: record.id })
      .one(row);
    if (row.n > 0) by[r.collection] = (by[r.collection] || 0) + row.n;
  }
  return by;
}

// Meldung, wenn der Datensatz noch verwendet wird, sonst ""
function blockingMessage(app, record) {
  var by = countFor(app, record);
  var parts = [];
  for (var c in by) parts.push(label(c, by[c]));
  if (!parts.length) return "";
  return "Wird noch verwendet: " + parts.join(", ") + ". Erst dort ändern, dann löschen.";
}

module.exports = {
  MASTER: MASTER,
  usage: usage,
  countFor: countFor,
  blockingMessage: blockingMessage,
};
