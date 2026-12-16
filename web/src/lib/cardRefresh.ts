// Kartenvorschauen (releases.card_preview) nach Änderungen erneuern.
// Liegt im Haupt-Bundle; das Rendern (Konva, Schriften) wird erst beim
// ersten Aufruf nachgeladen.
//
// Auslöser:
//   Release gespeichert, Exemplar-Fotos geändert  → refreshCard (still)
//   Vorlage gespeichert, Stammdaten geändert       → refreshCards (mit Fortschritt)
//   Card Designer „Alle Vorschauen erneuern“      → refreshCards("")

import type { QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { pb } from "@/lib/pb";
import type { ReleaseRecord } from "@/lib/releases";
import { withCard } from "@/lib/card/filters";

const renderer = () => import("@/lib/card/preview");

function applied(queryClient: QueryClient, rec: ReleaseRecord) {
  queryClient.setQueryData(["release", rec.id], rec);
  queryClient.invalidateQueries({ queryKey: ["release", rec.id, "card"], exact: true });
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

// Läufe nacheinander, damit sich zwei Läufe nicht gegenseitig überschreiben
let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job);
  queue = run.catch(() => undefined);
  return run;
}

/** Karte eines Releases erneuern, still im Hintergrund. Fehler nur als Hinweis. */
export function refreshCard(queryClient: QueryClient, releaseId: string): Promise<void> {
  return enqueue(async () => {
    try {
      const { refreshCardPreview } = await renderer();
      const rec = await refreshCardPreview(releaseId);
      if (rec) {
        applied(queryClient, rec);
        queryClient.invalidateQueries({ queryKey: ["releases"] });
      }
    } catch (err) {
      toast.warning("Kartenvorschau konnte nicht erneuert werden.", { description: message(err) });
    }
  });
}

/**
 * Karten aller Releases zum Filter erneuern (nur solche mit Vorlage oder
 * alter Vorschau). Zeigt den Fortschritt, sobald es etwas zu tun gibt.
 */
export function refreshCards(queryClient: QueryClient, filter: string, opts: { announceEmpty?: boolean } = {}): Promise<void> {
  return enqueue(async () => {
    let ids: string[];
    try {
      const list = await pb.collection("releases").getFullList<{ id: string }>({ filter: withCard(filter), fields: "id" });
      ids = list.map((r) => r.id);
    } catch (err) {
      toast.error("Kartenvorschauen: Releases konnten nicht geladen werden.", { description: message(err) });
      return;
    }
    if (!ids.length) {
      if (opts.announceEmpty) toast.info("Keine Karten zu erneuern.");
      return;
    }

    const n = ids.length;
    const tid = toast.loading(`Kartenvorschauen: 0 von ${n}`);
    let failed = 0;
    try {
      const mod = await renderer();
      mod.forgetTemplates();
      for (let i = 0; i < n; i++) {
        try {
          const rec = await mod.refreshCardPreview(ids[i], { reuseTemplates: true });
          if (rec) applied(queryClient, rec);
        } catch {
          failed++;
        }
        toast.loading(`Kartenvorschauen: ${i + 1} von ${n}`, { id: tid });
      }
    } catch (err) {
      toast.error("Kartenvorschauen konnten nicht erzeugt werden.", { id: tid, description: message(err) });
      return;
    }
    queryClient.invalidateQueries({ queryKey: ["releases"] });
    if (failed) toast.warning(`Kartenvorschauen: ${n - failed} von ${n} erneuert, ${failed} fehlgeschlagen.`, { id: tid });
    else toast.success(n === 1 ? "Kartenvorschau erneuert." : `${n} Kartenvorschauen erneuert.`, { id: tid });
  });
}
