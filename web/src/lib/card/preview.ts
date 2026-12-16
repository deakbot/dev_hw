// Card Designer: Kartenvorschau eines Releases (releases.card_preview).
// Vorlage (eigene oder die der Kollektion) + Anpassungen + Daten des Releases →
// WebP. Läuft im Browser, weil Konva einen Canvas braucht. Dieses Modul zieht
// Konva und die Schriften nach sich und wird nur per import() geladen
// (lib/cardRefresh.ts).

import { ClientResponseError } from "pocketbase";
import { pb } from "@/lib/pb";
import type { ReleaseRecord } from "@/lib/releases";
import { applyOverrides, parseOverrides, type CardSpec } from "@/lib/card/model";
import {
  CARD_EXPAND,
  assetUrlOf,
  cardDataOf,
  specOf,
  templateIdOf,
  type CardRelease,
  type TemplateRecord,
} from "@/lib/card/data";
import { loadCardImages } from "@/lib/card/render";
import { cardPreview } from "@/lib/card/export";

/** Vorlage samt Anpassungen des Releases als Kartenspezifikation */
export function releaseSpec(t: TemplateRecord, r: Pick<CardRelease, "card_overrides">): CardSpec {
  const spec = specOf(t);
  return { ...spec, definition: applyOverrides(spec.definition, parseOverrides(r.card_overrides)) };
}

const templates = new Map<string, Promise<TemplateRecord | null>>();

/** Vorlage laden, bei Sammelläufen nur einmal je Vorlage */
function loadTemplate(id: string, reuse: boolean): Promise<TemplateRecord | null> {
  let p = reuse ? templates.get(id) : undefined;
  if (!p) {
    p = pb
      .collection("card_templates")
      .getOne<TemplateRecord>(id)
      .catch((err) => {
        if (err instanceof ClientResponseError && err.status === 404) return null;
        throw err;
      });
    templates.set(id, p);
  }
  return p;
}

/**
 * Vorschau eines Releases neu erzeugen und speichern. Ohne Vorlage wird eine
 * alte Vorschau entfernt (die Galerie zeigt dann die Platzhalter-Karte).
 * Liefert den geänderten Datensatz oder null, wenn nichts zu tun war.
 */
export async function refreshCardPreview(releaseId: string, opts: { reuseTemplates?: boolean } = {}): Promise<ReleaseRecord | null> {
  const col = pb.collection("releases");
  const r = await col.getOne<CardRelease>(releaseId, { expand: CARD_EXPAND });
  const tid = templateIdOf(r);
  const t = tid ? await loadTemplate(tid, !!opts.reuseTemplates) : null;
  if (!t) {
    return r.card_preview ? col.update<ReleaseRecord>(r.id, { card_preview: null }) : null;
  }
  const token = await pb.files.getToken();
  const spec = releaseSpec(t, r);
  const data = cardDataOf(r, token);
  const images = await loadCardImages(spec, data, assetUrlOf(t, token));
  const file = await cardPreview(spec, data, images);
  return col.update<ReleaseRecord>(r.id, { card_preview: file });
}

/** Für Sammelläufe: Vorlagen aus dem letzten Lauf vergessen */
export function forgetTemplates() {
  templates.clear();
}
