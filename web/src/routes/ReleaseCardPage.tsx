// Karte eines Releases: die Vorlage (eigene oder die der Kollektion) mit den Daten
// des Releases. Anpassbar sind nur Lage, Größe, Drehung, Sichtbarkeit und
// Text je Element. Gespeichert werden nur die Abweichungen
// (releases.card_overrides), dazu die Vorschau für die Galerie.

import { useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useBlocker, useParams } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClientResponseError } from "pocketbase";
import { toast } from "sonner";
import { ChevronLeft, Maximize, Minus, Pencil, Plus, Redo2, RotateCcw, Undo2 } from "lucide-react";
import { pb } from "@/lib/pb";
import type { ReleaseRecord } from "@/lib/releases";
import {
  applyOverrides,
  parseOverrides,
  setOverride,
  type CardOverrides,
  type CardSpec,
} from "@/lib/card/model";
import {
  assetUrlOf,
  cardDataOf,
  cardReleaseQuery,
  fileSlug,
  specOf,
  templateIdOf,
  templateQuery,
  type CardRelease,
  type TemplateRecord,
} from "@/lib/card/data";
import { refreshCardPreview } from "@/lib/card/preview";
import { cardPdf, cardPng, download } from "@/lib/card/export";
import { useFileToken } from "@/hooks/useFileToken";
import { useHistory } from "@/hooks/useHistory";
import { CardStage, type GeometryPatch } from "@/components/card/CardStage";
import { ElementList } from "@/components/card/ElementList";
import { ElementInspector, type ElementPatch } from "@/components/card/Inspector";
import { PanelGroup } from "@/components/card/controls";
import { ExportMenu, IconButton } from "@/components/card/toolbar";
import { useCardImages, useCardKeys } from "@/components/card/hooks";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export function ReleaseCardPage() {
  const { id } = useParams({ from: "/app/release/$id/karte" });
  const rel = useQuery(cardReleaseQuery(id));
  const tid = rel.data ? templateIdOf(rel.data) : "";
  const tpl = useQuery({ ...templateQuery(tid), enabled: !!tid });

  const failed = rel.isError ? rel.error : tpl.isError ? tpl.error : null;
  if (failed) {
    const notFound = failed instanceof ClientResponseError && failed.status === 404;
    return (
      <Notice>
        {notFound ? (rel.isError ? "Release nicht gefunden." : "Die Kartenvorlage gibt es nicht mehr.") : "Laden fehlgeschlagen."}
        <BackLinks id={id} />
      </Notice>
    );
  }
  if (!rel.data || (tid && !tpl.data)) return <p className="text-sm text-muted-foreground">Lädt …</p>;
  if (!tid || !tpl.data) {
    return (
      <Notice>
        <span>
          „{rel.data.name}“ hat noch keine Kartenvorlage. Im Release-Editor unter „Karte“ eine Vorlage wählen oder der Kollektion
          eine Vorlage geben.
        </span>
        <BackLinks id={id} />
      </Notice>
    );
  }
  return <ReleaseCardEditor key={`${id}:${tid}`} release={rel.data} template={tpl.data} />;
}

function Notice({ children }: { children: ReactNode }) {
  return <div className="flex flex-col items-start gap-4 border border-dashed p-8 text-sm text-muted-foreground">{children}</div>;
}

function BackLinks({ id }: { id: string }) {
  return (
    <div className="flex flex-wrap gap-3">
      <Link to="/release/$id" params={{ id }} search={{ von: undefined }} className={buttonVariants({ variant: "outline" })}>
        Zum Release
      </Link>
      <Link to="/karten" className={buttonVariants({ variant: "outline" })}>
        Zum Card Designer
      </Link>
    </div>
  );
}

const fmt = (v: number) => String(v).replace(".", ",");

/** Vergleichbare Form der Anpassungen, unabhängig von der Reihenfolge der Schlüssel */
function canonical(ov: CardOverrides): string {
  return JSON.stringify(
    Object.keys(ov)
      .sort()
      .map((id) => [id, Object.entries(ov[id]).sort(([a], [b]) => a.localeCompare(b))]),
  );
}

function ReleaseCardEditor({ release, template }: { release: CardRelease; template: TemplateRecord }) {
  const queryClient = useQueryClient();
  const token = useFileToken();
  // Stand beim Öffnen; spätere Abrufe des Releases überschreiben die Bearbeitung nicht
  const [initial] = useState(() => parseOverrides(release.card_overrides));
  const history = useHistory<CardOverrides>(initial);
  const overrides = history.value;
  const [saved, setSaved] = useState(initial);
  const dirty = overrides !== saved && canonical(overrides) !== canonical(saved);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);

  // Vorlage live aus der Abfrage: Änderungen an der Vorlage erscheinen sofort
  const base = useMemo(() => specOf(template), [template]);
  const spec: CardSpec = useMemo(() => ({ ...base, definition: applyOverrides(base.definition, overrides) }), [base, overrides]);
  const data = useMemo(() => cardDataOf(release, token), [release, token]);
  const assetUrl = useMemo(() => assetUrlOf(template, token), [template, token]);
  const images = useCardImages(spec, data, assetUrl, token);

  const ids = new Set(base.definition.elements.map((e) => e.id));
  const changed = new Set(Object.keys(overrides).filter((k) => ids.has(k)));
  const elements = spec.definition.elements;
  const selected = elements.find((e) => e.id === selectedId) ?? null;

  const update = (id: string, patch: ElementPatch | GeometryPatch, key?: string) =>
    history.set((ov) => setOverride(base.definition, ov, id, patch), key);

  function resetElement(id: string) {
    history.set((ov) => {
      const next = { ...ov };
      delete next[id];
      return next;
    });
  }

  useCardKeys({
    selected,
    undo: history.undo,
    redo: history.redo,
    deselect: () => setSelectedId(null),
    move: (id, x, y) => update(id, { x, y }, `${id}.nudge`),
  });

  // --- Speichern und Export -----------------------------------------------
  const leaving = useRef(false);
  const blocker = useBlocker({
    shouldBlockFn: () => dirty && !leaving.current,
    enableBeforeUnload: () => dirty && !leaving.current,
    withResolver: true,
  });

  const save = useMutation({
    mutationFn: async (ov: CardOverrides) => {
      await pb.collection("releases").update(release.id, { card_overrides: Object.keys(ov).length ? ov : null });
      // Vorschau auf demselben Weg wie nach dem Speichern im Release-Editor
      return (await refreshCardPreview(release.id)) ?? (await pb.collection("releases").getOne<ReleaseRecord>(release.id));
    },
    onSuccess: (rec, ov) => {
      setSaved(ov);
      queryClient.setQueryData(["release", rec.id], rec);
      queryClient.invalidateQueries({ queryKey: ["release", rec.id, "card"], exact: true });
      queryClient.invalidateQueries({ queryKey: ["releases"] });
      toast.success("Karte gespeichert.");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Speichern fehlgeschlagen."),
  });

  const [exporting, setExporting] = useState(false);
  async function runExport(kind: "png" | "pdf") {
    setExporting(true);
    try {
      const title = [release.name, release.year || ""].filter(Boolean).join(" ");
      const name = fileSlug(title);
      if (kind === "png") download(await cardPng(spec, data, images), `${name}.png`);
      else download(await cardPdf(spec, data, images, title), `${name}.pdf`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Export fehlgeschlagen.");
    } finally {
      setExporting(false);
    }
  }

  const n = changed.size;

  return (
    <>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-2">
          <Link
            to="/release/$id"
            params={{ id: release.id }}
            search={{ von: undefined }}
            className="flex w-fit items-center gap-1.5 text-[13px] text-muted-foreground hover:text-foreground"
          >
            <ChevronLeft className="size-4" aria-hidden />
            {release.name || "Release"}
          </Link>
          <h1 className="font-heading text-[28px] leading-[1.1] font-semibold break-words">Karte · {release.name || "Ohne Namen"}</h1>
          <p className="text-sm text-muted-foreground">
            {[
              `Vorlage ${template.name}`,
              release.card_template ? "" : "über die Kollektion",
              `${fmt(base.width)} × ${fmt(base.height)} mm`,
              n ? `${n} ${n === 1 ? "Element angepasst" : "Elemente angepasst"}` : "wie die Vorlage",
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex">
            <Button variant="outline" size="icon-lg" aria-label="Rückgängig" title="Rückgängig (Strg+Z)" disabled={!history.canUndo} onClick={history.undo}>
              <Undo2 />
            </Button>
            <Button variant="outline" size="icon-lg" className="border-l-0" aria-label="Wiederholen" title="Wiederholen (Strg+Umschalt+Z)" disabled={!history.canRedo} onClick={history.redo}>
              <Redo2 />
            </Button>
          </div>
          <ExportMenu disabled={exporting} onExport={runExport} />
          <Button size="lg" className="font-semibold" disabled={!dirty || save.isPending} onClick={() => save.mutate(overrides)}>
            {save.isPending ? "Speichert …" : "Speichern"}
          </Button>
        </div>
      </div>

      <div className="grid h-[calc(100dvh-230px)] min-h-[560px] grid-cols-[240px_minmax(0,1fr)_300px] border bg-card">
        {/* Ebenen */}
        <div className="flex min-h-0 flex-col border-r">
          <div className="flex items-center justify-between gap-2 border-b px-4 py-2.5">
            <h2 className="label-caps text-[11px] text-muted-foreground">Ebenen</h2>
          </div>
          <div className="min-h-0 grow overflow-y-auto">
            <ElementList
              elements={elements}
              selectedId={selectedId}
              onSelect={setSelectedId}
              onToggleVisible={(id) => {
                const e = elements.find((x) => x.id === id);
                if (e) update(id, { visible: !e.visible });
              }}
              changed={changed}
              onReset={resetElement}
            />
          </div>
        </div>

        {/* Zeichenfläche */}
        <div className="flex min-h-0 min-w-0 flex-col">
          <div className="flex flex-wrap items-center gap-3 border-b px-3 py-2">
            <div className="flex items-center">
              <IconButton label="Verkleinern" onClick={() => setZoom((z) => Math.max(0.25, z / 1.25))}><Minus /></IconButton>
              <button
                type="button"
                className="h-7 min-w-14 px-1 font-mono text-[12px] text-muted-foreground hover:text-foreground"
                title="Einpassen"
                onClick={() => setZoom(1)}
              >
                {Math.round(zoom * 100)} %
              </button>
              <IconButton label="Vergrößern" onClick={() => setZoom((z) => Math.min(8, z * 1.25))}><Plus /></IconButton>
              <IconButton label="Einpassen" onClick={() => setZoom(1)}><Maximize /></IconButton>
            </div>
          </div>
          <CardStage
            spec={spec}
            data={data}
            images={images}
            selectedId={selectedId}
            zoom={zoom}
            onSelect={setSelectedId}
            onChange={(id, patch) => update(id, patch)}
            className="grow"
          />
        </div>

        {/* Eigenschaften */}
        <div className="min-h-0 overflow-y-auto border-l">
          {selected ? (
            <>
              <ElementInspector
                key={selected.id}
                element={selected}
                mode="release"
                onChange={(patch, key) => update(selected.id, patch, key)}
              />
              {changed.has(selected.id) && (
                <div className="px-4 py-3">
                  <Button variant="outline" size="sm" onClick={() => resetElement(selected.id)}>
                    <RotateCcw aria-hidden />
                    Wie in der Vorlage
                  </Button>
                </div>
              )}
            </>
          ) : (
            <>
              <PanelGroup title="Vorlage">
                <p className="text-sm font-medium">{template.name}</p>
                <p className="text-[13px] text-muted-foreground">
                  {release.card_template
                    ? "Im Release gewählt."
                    : "Vorlage der Kollektion. Eine eigene Vorlage lässt sich im Release-Editor wählen."}
                </p>
                <Link to="/karten/$id" params={{ id: template.id }} className={buttonVariants({ variant: "outline", size: "sm", className: "w-fit" })}>
                  <Pencil aria-hidden />
                  Vorlage bearbeiten
                </Link>
              </PanelGroup>
              <PanelGroup title="Anpassungen">
                <p className="text-[13px] text-muted-foreground">
                  Nur für dieses Release: Lage, Größe, Drehung, Sichtbarkeit und Text je Element. Alles andere kommt aus der
                  Vorlage, Änderungen dort erscheinen auch hier. Angepasste Elemente sind in den Ebenen markiert.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="w-fit"
                  disabled={!Object.keys(overrides).length}
                  onClick={() => history.set(() => ({}))}
                >
                  <RotateCcw aria-hidden />
                  Alle zurücksetzen
                </Button>
              </PanelGroup>
              <p className="px-4 py-3 text-[12px] text-muted-foreground">Ein Element anklicken, um es anzupassen.</p>
            </>
          )}
        </div>
      </div>
      <p className="mt-2 text-[12px] text-muted-foreground">
        Ziehen zum Verschieben, Griffe zum Ändern von Größe und Drehung. Pfeiltasten verschieben um 0,5 mm (mit Umschalt 5 mm). Strg+Z macht rückgängig.
      </p>

      <AlertDialog open={blocker.status === "blocked"} onOpenChange={(open) => !open && blocker.reset?.()}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Änderungen verwerfen?</AlertDialogTitle>
            <AlertDialogDescription>Die Karte hat ungespeicherte Anpassungen.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => blocker.reset?.()}>Weiter bearbeiten</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => blocker.proceed?.()}>
              Verwerfen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
