/// <reference path="../../data/dev/pb_data/types.d.ts" />
// Kennzahlen je Release für die Sammlung (Galerie, Tabelle, Filter).
//
// View-Collection "release_stats", eine Zeile je Release mit derselben ID:
//   release    dieselbe ID noch einmal; PocketBase erkennt sie als Relation auf
//              releases, dadurch gibt es die Rückverknüpfung release_stats_via_release
//   items      Anzahl Exemplare (Duplikate: items > 1)
//   errors     davon Error-Exemplare
//   packed     davon verpackt (originalverpackt oder geöffnet)
//   loose      davon lose
//   photos     Anzahl Fotos aller Exemplare (mit/ohne Foto)
//   cover      ID des Titelfotos (Vorderseite bevorzugt), sonst leer
//   cover_file Dateiname des Titelfotos (URL über item_photos/<cover>/<cover_file>)
//   locations  Lagerorte der Exemplare, kommagetrennt
//
// Filter auf Releases (z. B. Duplikate):   release_stats_via_release.items ?> 1
// Kennzahlen mitladen:                     expand=release_stats_via_release
// (@collection.release_stats wäre nur für Superuser erlaubt.)
// Eine View rechnet bei jeder Abfrage neu, die Werte können nicht veralten.

const OWNER = '@request.auth.collectionName = "owner"';

const QUERY = `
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
  ), '') AS TEXT) AS cover_file,
  CAST(COALESCE((
    SELECT GROUP_CONCAT(name, ', ') FROM (
      SELECT DISTINCT l.name AS name FROM items i JOIN storage_locations l ON l.id = i.location
      WHERE i.release = r.id ORDER BY l.sort, l.name
    )
  ), '') AS TEXT) AS locations
FROM releases r
`;

migrate((app) => {
  const view = new Collection({
    type: "view",
    name: "release_stats",
    listRule: OWNER,
    viewRule: OWNER,
    viewQuery: QUERY,
  });
  app.save(view);
}, (app) => {
  app.delete(app.findCollectionByNameOrId("release_stats"));
});
