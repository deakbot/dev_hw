/// <reference path="../../data/dev/pb_data/types.d.ts" />
// Grundschema der Hot-Wheels-Verwaltung.
// Aufbau laut Feldkatalog (Projekt-Doc „feldkatalog-eingabemasken.md“):
//   Stammdaten  → Kategorien, Serien, Unterserien, Händler, Lackarten, Radtypen,
//                 Lagerorte, Error-Typen, Kartenvorlagen
//   Release     → das Produkt, wie Mattel es verpackt hat
//   Exemplar    → das physische Stück (Zustand, Kauf, Error, Fotos)
//   Login       → owner (einziger Datensatz) + auth_state (TOTP)

const OWNER = '@request.auth.collectionName = "owner"';

const IMAGE_MIMES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/avif"];

const CARD_TYPES = ["us_long", "intl_long", "short", "box", "clamshell", "none"];
const CONDITIONS = ["mint", "near_mint", "good", "damaged"];

function timestamps() {
  return [
    { name: "created", type: "autodate", onCreate: true, onUpdate: false },
    { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
  ];
}

function ownerRules() {
  return { listRule: OWNER, viewRule: OWNER, createRule: OWNER, updateRule: OWNER, deleteRule: OWNER };
}

function base(app, name, fields, indexes) {
  const c = new Collection(Object.assign({
    type: "base",
    name: name,
    fields: fields.concat(timestamps()),
    indexes: indexes || [],
  }, ownerRules()));
  app.save(c);
  return c;
}

function lookup(app, name, extra) {
  return base(app, name, [
    { name: "name", type: "text", required: true, max: 120, presentable: true },
    { name: "sort", type: "number", onlyInt: true },
  ].concat(extra || []), [
    "CREATE UNIQUE INDEX idx_" + name + "_name ON " + name + " (name)",
  ]);
}

migrate((app) => {
  // ---------------------------------------------------------------
  // Login
  // ---------------------------------------------------------------
  const owner = new Collection({
    type: "auth",
    name: "owner",
    listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null,
    passwordAuth: { enabled: false },
    authToken: { duration: 30 * 24 * 3600 },
    fields: timestamps(),
  });
  app.save(owner);

  const ownerRecord = new Record(owner);
  ownerRecord.setEmail("owner@hw.local");
  ownerRecord.setRandomPassword();
  ownerRecord.setVerified(true);
  app.save(ownerRecord);

  const authState = new Collection({
    type: "base",
    name: "auth_state",
    listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null,
    fields: [
      { name: "secret", type: "text", hidden: true },
      { name: "pending_secret", type: "text", hidden: true },
      { name: "digits", type: "number", onlyInt: true },
      { name: "period", type: "number", onlyInt: true },
      { name: "active", type: "bool" },
      { name: "last_step", type: "number", onlyInt: true },
      { name: "failed", type: "number", onlyInt: true },
      { name: "locked_until", type: "date" },
    ].concat(timestamps()),
  });
  app.save(authState);

  const state = new Record(authState);
  state.set("digits", 8);
  state.set("period", 30);
  state.set("active", false);
  state.set("last_step", 0);
  state.set("failed", 0);
  app.save(state);

  // ---------------------------------------------------------------
  // Stammdaten
  // ---------------------------------------------------------------
  const categories = base(app, "categories", [
    { name: "name", type: "text", required: true, max: 120, presentable: true },
    { name: "color", type: "text", max: 20 },
    { name: "sort", type: "number", onlyInt: true },
    { name: "note", type: "text" },
  ], ["CREATE UNIQUE INDEX idx_categories_name ON categories (name)"]);

  lookup(app, "paint_types");
  lookup(app, "wheel_types", [{ name: "note", type: "text" }]);
  lookup(app, "storage_locations", [{ name: "note", type: "text" }]);
  lookup(app, "error_types");

  const retailers = base(app, "retailers", [
    { name: "name", type: "text", required: true, max: 120, presentable: true },
    { name: "edition", type: "text", max: 120 },
    { name: "note", type: "text" },
  ], ["CREATE UNIQUE INDEX idx_retailers_name ON retailers (name)"]);

  const cardTemplates = base(app, "card_templates", [
    { name: "name", type: "text", required: true, max: 120, presentable: true },
    { name: "card_type", type: "select", values: CARD_TYPES, maxSelect: 1 },
    { name: "category", type: "relation", collectionId: categories.id, maxSelect: 1 },
    { name: "years", type: "text", max: 40 },
    { name: "width_mm", type: "number", min: 0 },
    { name: "height_mm", type: "number", min: 0 },
    { name: "definition", type: "json", maxSize: 2000000 },
    { name: "preview", type: "file", maxSelect: 1, maxSize: 10485760, mimeTypes: ["image/png", "image/webp"], protected: true },
    { name: "note", type: "text" },
  ]);

  const series = base(app, "series", [
    { name: "name", type: "text", required: true, max: 160, presentable: true },
    { name: "category", type: "relation", collectionId: categories.id, maxSelect: 1, required: true },
    { name: "year", type: "number", onlyInt: true },
    { name: "size", type: "number", onlyInt: true, min: 0 },
    { name: "card_template", type: "relation", collectionId: cardTemplates.id, maxSelect: 1 },
    { name: "image", type: "file", maxSelect: 1, maxSize: 26214400, mimeTypes: IMAGE_MIMES, thumbs: ["240x0"], protected: true },
    { name: "note", type: "text" },
  ], ["CREATE INDEX idx_series_category ON series (category)"]);

  const subseries = base(app, "subseries", [
    { name: "name", type: "text", required: true, max: 160, presentable: true },
    { name: "series", type: "relation", collectionId: series.id, maxSelect: 1, required: true },
    { name: "year", type: "number", onlyInt: true },
    { name: "note", type: "text" },
  ], ["CREATE INDEX idx_subseries_series ON subseries (series)"]);

  const paintTypes = app.findCollectionByNameOrId("paint_types");
  const wheelTypes = app.findCollectionByNameOrId("wheel_types");
  const locations = app.findCollectionByNameOrId("storage_locations");
  const errorTypes = app.findCollectionByNameOrId("error_types");

  // ---------------------------------------------------------------
  // Release
  // ---------------------------------------------------------------
  const releases = base(app, "releases", [
    // A – Identifikation
    { name: "name", type: "text", required: true, max: 200, presentable: true },
    { name: "year", type: "number", onlyInt: true, required: true, min: 1968, max: 2100 },
    { name: "toy_number", type: "text", max: 20 },
    { name: "assortment", type: "text", max: 40 },
    { name: "case_letter", type: "text", max: 3 },
    { name: "collector_no", type: "number", onlyInt: true, min: 0 },
    { name: "collector_total", type: "number", onlyInt: true, min: 0 },
    { name: "series_no", type: "number", onlyInt: true, min: 0 },
    { name: "series_total", type: "number", onlyInt: true, min: 0 },
    { name: "variant_no", type: "number", onlyInt: true, min: 1 },
    { name: "new_casting", type: "bool" },
    // B – Einordnung
    { name: "category", type: "relation", collectionId: categories.id, maxSelect: 1 },
    { name: "series", type: "relation", collectionId: series.id, maxSelect: 1 },
    { name: "subseries", type: "relation", collectionId: subseries.id, maxSelect: 1 },
    { name: "retailer", type: "relation", collectionId: retailers.id, maxSelect: 1 },
    { name: "pack_type", type: "select", maxSelect: 1,
      values: ["single", "2pack", "3pack", "5pack", "multipack", "team_transport", "boxset"] },
    // C – Seltenheit
    { name: "status", type: "select", maxSelect: 1, required: true,
      values: ["normal", "th", "sth", "chase", "limited"] },
    { name: "edition_size", type: "number", onlyInt: true, min: 0 },
    { name: "real_riders", type: "bool" },
    { name: "metal_metal", type: "bool" },
    // D – Aussehen
    { name: "body_color", type: "text", max: 120 },
    { name: "paint_type", type: "relation", collectionId: paintTypes.id, maxSelect: 1 },
    { name: "tampo", type: "text", max: 2000 },
    { name: "base_color", type: "text", max: 120 },
    { name: "base_material", type: "select", maxSelect: 1, values: ["metal", "plastic"] },
    { name: "window", type: "text", max: 120 },
    { name: "interior", type: "text", max: 120 },
    { name: "wheel_type", type: "relation", collectionId: wheelTypes.id, maxSelect: 1 },
    { name: "country", type: "text", max: 60 },
    { name: "base_code", type: "text", max: 20 },
    { name: "scale", type: "select", maxSelect: 1, values: ["1:64", "1:43", "1:24", "1:18", "1:50", "1:87", "other"] },
    // E – Karte
    { name: "card_type", type: "select", values: CARD_TYPES, maxSelect: 1 },
    { name: "card_template", type: "relation", collectionId: cardTemplates.id, maxSelect: 1 },
    { name: "card_overrides", type: "json", maxSize: 2000000 },
    // F – Sonstiges
    { name: "tags", type: "json", maxSize: 20000 },
    { name: "notes", type: "text", max: 10000 },
  ], [
    "CREATE INDEX idx_releases_name ON releases (name)",
    "CREATE INDEX idx_releases_year ON releases (year)",
    "CREATE INDEX idx_releases_toy_number ON releases (toy_number)",
    "CREATE INDEX idx_releases_series ON releases (series)",
    "CREATE INDEX idx_releases_status ON releases (status)",
  ]);

  // Selbstbezug: Release ist Teil eines Multipacks/Sets
  releases.fields.add(new RelationField({
    name: "parent", collectionId: releases.id, maxSelect: 1,
  }));
  app.save(releases);

  // ---------------------------------------------------------------
  // Exemplare und Fotos
  // ---------------------------------------------------------------
  const items = base(app, "items", [
    { name: "release", type: "relation", collectionId: releases.id, maxSelect: 1, required: true },
    { name: "packaging", type: "select", maxSelect: 1, required: true, values: ["sealed", "opened", "loose"] },
    { name: "card_condition", type: "select", maxSelect: 1, values: CONDITIONS },
    { name: "car_condition", type: "select", maxSelect: 1, values: CONDITIONS },
    { name: "is_error", type: "bool" },
    { name: "error_types", type: "relation", collectionId: errorTypes.id, maxSelect: 20 },
    { name: "error_note", type: "text", max: 5000 },
    { name: "serial_no", type: "text", max: 40 },
    { name: "purchase_date", type: "date" },
    { name: "price", type: "number", min: 0 },
    { name: "source", type: "text", max: 200 },
    { name: "location", type: "relation", collectionId: locations.id, maxSelect: 1 },
    { name: "note", type: "text", max: 5000 },
  ], [
    "CREATE INDEX idx_items_release ON items (release)",
    "CREATE INDEX idx_items_is_error ON items (is_error)",
  ]);

  base(app, "item_photos", [
    { name: "item", type: "relation", collectionId: items.id, maxSelect: 1, required: true, cascadeDelete: true },
    { name: "file", type: "file", maxSelect: 1, required: true, maxSize: 26214400, mimeTypes: IMAGE_MIMES,
      thumbs: ["160x160", "480x0", "1200x0"], protected: true },
    { name: "role", type: "select", maxSelect: 1, values: ["front", "back", "detail", "error", "loose", "other"] },
    { name: "sort", type: "number", onlyInt: true },
  ], ["CREATE INDEX idx_item_photos_item ON item_photos (item)"]);

  // ---------------------------------------------------------------
  // Einstellungen
  // ---------------------------------------------------------------
  const settings = app.settings();
  settings.meta.appName = "HW";
  settings.meta.hideControls = false;
  // Hinter Cloudflare Tunnel → NPM: echte Client-IP für Logs und Rate-Limits
  settings.trustedProxy.headers = ["CF-Connecting-IP", "X-Forwarded-For"];
  settings.trustedProxy.useLeftmostIP = true;
  settings.rateLimits.enabled = true;
  settings.rateLimits.rules = [
    { label: "/api/hw/login", maxRequests: 20, duration: 60, audience: "" },
    { label: "/api/", maxRequests: 600, duration: 60, audience: "" },
  ];
  app.save(settings);
}, (app) => {
  const names = [
    "item_photos", "items", "releases", "subseries", "series", "card_templates",
    "retailers", "error_types", "storage_locations", "wheel_types", "paint_types",
    "categories", "auth_state", "owner",
  ];
  for (const n of names) {
    try {
      app.delete(app.findCollectionByNameOrId(n));
    } catch (_) {
      // existiert nicht mehr
    }
  }
});
