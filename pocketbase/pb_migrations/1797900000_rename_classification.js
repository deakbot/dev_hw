/// <reference path="../../data/dev/pb_data/types.d.ts" />
// Einordnung umbenennen (entschieden am 16.12.2026), in Datenbank und Code:
//
//   Collections   series → collections   (Kollektion, z. B. HW Dream Garage)
//                 subseries → series     (Serie, gehört zu einer Kollektion)
//                 licensors → subseries  (Unterserie, z. B. DC)
//   series.series                → series.collection (Kollektion der Serie)
//   releases.series              → releases.collection
//   releases.subseries           → releases.series
//   releases.licensor            → releases.subseries
//   releases.collector_no/_total → releases.year_no/_total        (Jahresnr., 105/250)
//   releases.series_no/_total    → releases.collection_no/_total  (Kollektionsnr., 3/5)
//
// Die Namen tauschen im Kreis, deshalb in dieser Reihenfolge und je Schritt
// gespeichert. Kartenvorlagen (definition) und Anpassungen je Release
// (card_overrides) werden mitgezogen: Platzhalter, Logo-Quellen, Farbquellen
// und die mitgelieferten Element- und Formnamen.

// Platzhalter alt → neu (in einem Durchgang ersetzt, damit nichts doppelt wandert)
const PLACEHOLDERS = {
  modellname: "modell",
  serie: "kollektion",
  unterserie: "serie",
  lizenzgeber: "unterserie",
  nr_in_serie: "kollektionsnr",
  kollektionsnr: "jahresnr",
};
const LOGO_SOURCES = { series: "collection", subseries: "series", licensor: "subseries" };
const COLOR_SOURCES = { series_band: "collection_band", series_text: "collection_text" };
// Namen, die der Card Designer selbst vergibt (Startvorlage, Elemente, Formvorlagen)
const NAMES = {
  "Logo Serie": "Logo Kollektion",
  "Logo Unterserie": "Logo Serie",
  "Logo Lizenzgeber": "Logo Unterserie",
  "Serie": "Kollektion",
  "Nr. in Serie": "Kollektionsnr.",
  "Kollektionsnr.": "Jahresnr.",
  "Modellname": "Modell",
  "Serienband": "Kollektionsband",
  "Serienband 2021 (breiter Kopf)": "Kollektionsband 2021 (breiter Kopf)",
  "Serienband 2024 (schmal)": "Kollektionsband 2024 (schmal)",
};

function invert(map) {
  const out = {};
  Object.keys(map).forEach((k) => (out[map[k]] = k));
  return out;
}

function mapText(text, placeholders) {
  return text.replace(/\{([a-z_]+)\}/g, (all, key) => (placeholders[key] ? "{" + placeholders[key] + "}" : all));
}

function rewriteCards(app, m) {
  const templates = app.findAllRecords("card_templates");
  for (let i = 0; i < templates.length; i++) {
    const rec = templates[i];
    const raw = rec.getString("definition");
    if (!raw) continue;
    const def = JSON.parse(raw);
    if (!def || !Array.isArray(def.elements)) continue;
    def.elements.forEach((e) => {
      if (!e) return;
      if (typeof e.text === "string") e.text = mapText(e.text, m.placeholders);
      if (e.type === "logo" && m.logos[e.source]) e.source = m.logos[e.source];
      if (m.colors[e.fillSource]) e.fillSource = m.colors[e.fillSource];
      if (m.names[e.name]) e.name = m.names[e.name];
      if (m.names[e.shapeName]) e.shapeName = m.names[e.shapeName];
    });
    rec.set("definition", def);
    app.save(rec);
  }
  const releases = app.findAllRecords("releases");
  for (let i = 0; i < releases.length; i++) {
    const rec = releases[i];
    const raw = rec.getString("card_overrides");
    if (!raw || raw === "null") continue;
    const ov = JSON.parse(raw);
    if (!ov || typeof ov !== "object") continue;
    Object.keys(ov).forEach((k) => {
      if (ov[k] && typeof ov[k].text === "string") ov[k].text = mapText(ov[k].text, m.placeholders);
    });
    rec.set("card_overrides", ov);
    app.save(rec);
  }
}

function renameCollection(app, from, to, indexes) {
  const c = app.findCollectionByNameOrId(from);
  c.name = to;
  app.save(c);
  c.indexes = indexes;
  app.save(c);
}

function renameField(app, collection, from, to) {
  const c = app.findCollectionByNameOrId(collection);
  c.fields.getByName(from).name = to;
  app.save(c);
}

function setIndexes(app, collection, indexes) {
  const c = app.findCollectionByNameOrId(collection);
  c.indexes = indexes;
  app.save(c);
}

// Ohne Index auf den umbenannten Spalten (SQLite ändert sie sonst nicht mit)
const RELEASE_INDEXES_BASE = [
  "CREATE INDEX idx_releases_name ON releases (name)",
  "CREATE INDEX idx_releases_year ON releases (year)",
  "CREATE INDEX idx_releases_toy_number ON releases (toy_number)",
  "CREATE INDEX idx_releases_status ON releases (status)",
];
const RELEASE_INDEXES_UP = [
  "CREATE INDEX idx_releases_name ON releases (name)",
  "CREATE INDEX idx_releases_year ON releases (year)",
  "CREATE INDEX idx_releases_toy_number ON releases (toy_number)",
  "CREATE INDEX idx_releases_collection ON releases (collection)",
  "CREATE INDEX idx_releases_status ON releases (status)",
];
const RELEASE_INDEXES_DOWN = [
  "CREATE INDEX idx_releases_name ON releases (name)",
  "CREATE INDEX idx_releases_year ON releases (year)",
  "CREATE INDEX idx_releases_toy_number ON releases (toy_number)",
  "CREATE INDEX idx_releases_series ON releases (series)",
  "CREATE INDEX idx_releases_status ON releases (status)",
];

migrate((app) => {
  // Felder zuerst (Relationen hängen an IDs, nicht an Namen); Indizes auf
  // umbenannten Spalten vorher weg, danach neu
  setIndexes(app, "releases", RELEASE_INDEXES_BASE);
  setIndexes(app, "subseries", []);
  renameField(app, "releases", "series", "collection");
  renameField(app, "releases", "subseries", "series");
  renameField(app, "releases", "licensor", "subseries");
  renameField(app, "releases", "collector_no", "year_no");
  renameField(app, "releases", "collector_total", "year_total");
  renameField(app, "releases", "series_no", "collection_no");
  renameField(app, "releases", "series_total", "collection_total");
  setIndexes(app, "releases", RELEASE_INDEXES_UP);
  renameField(app, "subseries", "series", "collection");

  renameCollection(app, "series", "collections", ["CREATE INDEX idx_collections_category ON collections (category)"]);
  renameCollection(app, "subseries", "series", ["CREATE INDEX idx_series_collection ON series (collection)"]);
  renameCollection(app, "licensors", "subseries", ["CREATE UNIQUE INDEX idx_subseries_name ON subseries (name)"]);

  rewriteCards(app, { placeholders: PLACEHOLDERS, logos: LOGO_SOURCES, colors: COLOR_SOURCES, names: NAMES });
}, (app) => {
  rewriteCards(app, {
    placeholders: invert(PLACEHOLDERS),
    logos: invert(LOGO_SOURCES),
    colors: invert(COLOR_SOURCES),
    names: invert(NAMES),
  });

  renameCollection(app, "subseries", "licensors", ["CREATE UNIQUE INDEX idx_licensors_name ON licensors (name)"]);
  renameCollection(app, "series", "subseries", []);
  renameCollection(app, "collections", "series", ["CREATE INDEX idx_series_category ON series (category)"]);

  setIndexes(app, "releases", RELEASE_INDEXES_BASE);
  renameField(app, "subseries", "collection", "series");
  setIndexes(app, "subseries", ["CREATE INDEX idx_subseries_series ON subseries (series)"]);
  renameField(app, "releases", "collection_total", "series_total");
  renameField(app, "releases", "collection_no", "series_no");
  renameField(app, "releases", "year_total", "collector_total");
  renameField(app, "releases", "year_no", "collector_no");
  renameField(app, "releases", "subseries", "licensor");
  renameField(app, "releases", "series", "subseries");
  renameField(app, "releases", "collection", "series");
  setIndexes(app, "releases", RELEASE_INDEXES_DOWN);
});
