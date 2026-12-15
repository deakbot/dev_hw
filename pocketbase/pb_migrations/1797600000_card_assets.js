/// <reference path="../../data/dev/pb_data/types.d.ts" />
// Card Designer: Bilder einer Kartenvorlage.
//
// card_templates.assets nimmt die Bilder auf, die eine Vorlage verwendet
// (Hintergrund, Flammen-Grafik, Schriftzüge …). Die Elemente in
// card_templates.definition verweisen über den Dateinamen darauf. Beim
// Speichern im Card Designer werden nicht mehr verwendete Bilder entfernt.

migrate((app) => {
  const c = app.findCollectionByNameOrId("card_templates");
  c.fields.add(new FileField({
    name: "assets",
    maxSelect: 99,
    maxSize: 26214400,
    mimeTypes: ["image/png", "image/svg+xml", "image/webp", "image/jpeg"],
    thumbs: ["160x160"],
    protected: true,
  }));
  app.save(c);
}, (app) => {
  const c = app.findCollectionByNameOrId("card_templates");
  c.fields.removeByName("assets");
  app.save(c);
});
