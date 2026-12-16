import { useCallback, useMemo, useRef, useState } from "react";
import { Link, useBlocker, useNavigate, useParams } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClientResponseError } from "pocketbase";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronsDown,
  ChevronsUp,
  Copy,
  FileUp,
  Maximize,
  Minus,
  Plus,
  Redo2,
  Trash2,
  Undo2,
} from "lucide-react";
import { pb } from "@/lib/pb";
import { usageText } from "@/lib/masterdata";
import { CARD_TYPES } from "@/lib/releases";
import {
  ELEMENT_LABEL,
  LOGO_SOURCES,
  OUTLINE_PRESETS,
  PLACEHOLDERS,
  SHAPE_PRESETS,
  newElement,
  newId,
  shapeFromPreset,
  outlineFitHeight,
  parseDefinition,
  round1,
  sampleData,
  usedAssets,
  type CardData,
  type CardDefinition,
  type CardElement,
  type CardOutline,
  type CardSpec,
  type CardStatus,
  type ElementType,
} from "@/lib/card/model";
import { parseOutlineSvg } from "@/lib/card/outline";
import {
  assetUrlOf,
  cardDataOf,
  cardReleaseQuery,
  fileSlug,
  templateQuery,
  templateUsageQuery,
  uploadAsset,
  type TemplateRecord,
} from "@/lib/card/data";
import { cardPdf, cardPng, cardPreview, download } from "@/lib/card/export";
import { useFileToken } from "@/hooks/useFileToken";
import { useHistory } from "@/hooks/useHistory";
import { refreshCards } from "@/lib/cardRefresh";
import { usingTemplate } from "@/lib/card/filters";
import { useCardImages, useCardKeys } from "@/components/card/hooks";
import { CardStage, type GeometryPatch } from "@/components/card/CardStage";
import { ELEMENT_ICON, ElementList } from "@/components/card/ElementList";
import { AssetPicker, ElementInspector, FITS, type ElementPatch } from "@/components/card/Inspector";
import {
  ColorInput,
  NumberInput,
  PanelGroup,
  Prop,
  PropGrid,
  SegmentInput,
  SelectInput,
  TextInput,
} from "@/components/card/controls";
import { RelationCombobox } from "@/components/RelationCombobox";
import { ExportMenu, IconButton } from "@/components/card/toolbar";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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

interface Meta {
  name: string;
  card_type: string;
  category: string;
  years: string;
  width_mm: number;
  height_mm: number;
  note: string;
}

interface Doc {
  meta: Meta;
  def: CardDefinition;
}

function docOf(t: TemplateRecord): Doc {
  const spec = { width: t.width_mm || 108, height: t.height_mm || 165 };
  return {
    meta: {
      name: t.name,
      card_type: t.card_type,
      category: t.category,
      years: t.years,
      width_mm: spec.width,
      height_mm: spec.height,
      note: t.note,
    },
    def: parseDefinition(t.definition),
  };
}

export function CardTemplateEditorPage() {
  const { id } = useParams({ from: "/app/karten/$id" });
  const rec = useQuery(templateQuery(id));
  if (rec.isError) {
    const notFound = rec.error instanceof ClientResponseError && rec.error.status === 404;
    return (
      <div className="flex flex-col items-start gap-4 border border-dashed p-8 text-sm text-muted-foreground">
        {notFound ? "Vorlage nicht gefunden." : "Laden fehlgeschlagen."}
        <Link to="/karten" className={buttonVariants({ variant: "outline" })}>
          Zum Card Designer
        </Link>
      </div>
    );
  }
  if (!rec.data) return <p className="text-sm text-muted-foreground">Lädt …</p>;
  return <TemplateEditor key={id} initial={rec.data} />;
}

const STATUS_PREVIEW: { value: CardStatus; label: string; title: string }[] = [
  { value: "normal", label: "Normal", title: "Ohne Flamme" },
  { value: "th", label: "TH", title: "Silberne Flamme" },
  { value: "sth", label: "STH", title: "Goldene Flamme" },
];

const ADD_SIZE: Record<ElementType, [number, number]> = {
  text: [60, 10],
  image: [40, 40],
  logo: [40, 20],
  photo: [80, 60],
  flame: [14, 14],
  rect: [40, 20],
  ellipse: [20, 20],
  shape: [20, 40],
};

function TemplateEditor({ initial }: { initial: TemplateRecord }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const token = useFileToken();
  const [record, setRecord] = useState(initial);
  const history = useHistory<Doc>(useMemo(() => docOf(initial), [initial]));
  const { meta, def } = history.value;
  const [saved, setSaved] = useState(history.value);
  const dirty = history.value !== saved;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const usage = useQuery(templateUsageQuery).data?.[record.id];

  // --- Beispieldaten: Musterwerte oder ein echtes Release --------------------
  const [exampleId, setExampleId] = useState("");
  const [status, setStatus] = useState<CardStatus>("th");
  const example = useQuery({ ...cardReleaseQuery(exampleId), enabled: !!exampleId }).data;
  const data: CardData = useMemo(
    () => (exampleId && example ? cardDataOf(example, token) : sampleData(status)),
    [exampleId, example, token, status],
  );

  const spec: CardSpec = useMemo(() => ({ width: meta.width_mm, height: meta.height_mm, definition: def }), [meta.width_mm, meta.height_mm, def]);
  const assetUrl = useMemo(() => assetUrlOf(record, token), [record, token]);

  const images = useCardImages(spec, data, assetUrl, token);

  // --- Bearbeiten -----------------------------------------------------------
  const setDoc = history.set;
  const setMeta = (patch: Partial<Meta>, key: string) => setDoc((d) => ({ ...d, meta: { ...d.meta, ...patch } }), key);
  const setDef = (fn: (d: CardDefinition) => CardDefinition, key?: string) => setDoc((d) => ({ ...d, def: fn(d.def) }), key);

  const updateElement = useCallback(
    (id: string, patch: ElementPatch | GeometryPatch, key?: string) =>
      setDoc(
        (d) => ({
          ...d,
          def: { ...d.def, elements: d.def.elements.map((e) => (e.id === id ? ({ ...e, ...patch } as CardElement) : e)) },
        }),
        key,
      ),
    [setDoc],
  );

  function addElement(type: ElementType, props: Partial<CardElement> = {}) {
    const [w, h] = ADD_SIZE[type];
    const el = newElement(type, {
      x: round1((meta.width_mm - w) / 2),
      y: round1((meta.height_mm - h) / 2),
      width: w,
      height: h,
      ...props,
    } as never);
    setDef((d) => ({ ...d, elements: [...d.elements, el] }));
    setSelectedId(el.id);
  }

  function removeElement(id: string) {
    // Nachrücken: wer unter dem gelöschten stand, steht jetzt unter dessen Vorgänger
    setDef((d) => {
      const gone = d.elements.find((e) => e.id === id);
      return {
        ...d,
        elements: d.elements.filter((e) => e.id !== id).map((e) => (e.follow === id ? { ...e, follow: gone?.follow ?? "" } : e)),
      };
    });
    setSelectedId(null);
  }

  function duplicateElement(id: string) {
    const src = def.elements.find((e) => e.id === id);
    if (!src) return;
    const copy = { ...src, id: newId(), name: `${src.name} (Kopie)`, x: src.x + 2, y: src.y + 2 } as CardElement;
    setDef((d) => {
      const i = d.elements.findIndex((e) => e.id === id);
      const next = [...d.elements];
      next.splice(i + 1, 0, copy);
      return { ...d, elements: next };
    });
    setSelectedId(copy.id);
  }

  /** Reihenfolge: up/down um eins, top/bottom ganz nach oben/unten */
  function moveElement(id: string, to: "up" | "down" | "top" | "bottom") {
    setDef((d) => {
      const i = d.elements.findIndex((e) => e.id === id);
      if (i < 0) return d;
      const next = [...d.elements];
      const [el] = next.splice(i, 1);
      const j = to === "up" ? Math.min(i + 1, next.length) : to === "down" ? Math.max(i - 1, 0) : to === "top" ? next.length : 0;
      next.splice(j, 0, el);
      return { ...d, elements: next };
    });
  }

  const selected = def.elements.find((e) => e.id === selectedId) ?? null;

  async function upload(file: File): Promise<string | null> {
    try {
      const { record: next, name } = await uploadAsset(record, file);
      setRecord(next);
      queryClient.setQueryData(["card_templates", next.id], next);
      return name;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Hochladen fehlgeschlagen.");
      return null;
    }
  }

  useCardKeys({
    selected,
    undo: history.undo,
    redo: history.redo,
    deselect: () => setSelectedId(null),
    move: (id, x, y) => updateElement(id, { x, y }, `${id}.nudge`),
    remove: removeElement,
    duplicate: duplicateElement,
  });

  // --- Speichern, Löschen, Export ------------------------------------------
  const leaving = useRef(false);
  const blocker = useBlocker({
    shouldBlockFn: () => dirty && !leaving.current,
    enableBeforeUnload: () => dirty && !leaving.current,
    withResolver: true,
  });

  const save = useMutation({
    mutationFn: async (doc: Doc) => {
      if (!doc.meta.name.trim()) throw new Error("Die Vorlage braucht einen Namen.");
      const used = usedAssets(doc.def);
      const unused = (record.assets ?? []).filter((n) => !used.has(n));
      const s = { width: doc.meta.width_mm, height: doc.meta.height_mm, definition: doc.def };
      const preview = await cardPreview(s, sampleData("th"), { ...images, logos: {}, photo: undefined }, 4);
      return pb.collection("card_templates").update<TemplateRecord>(record.id, {
        ...doc.meta,
        name: doc.meta.name.trim(),
        years: doc.meta.years.trim(),
        definition: doc.def,
        preview,
        "assets-": unused,
      });
    },
    onSuccess: (next, doc) => {
      setRecord(next);
      setSaved(doc);
      queryClient.setQueryData(["card_templates", next.id], next);
      queryClient.invalidateQueries({ queryKey: ["card_templates"], exact: true });
      queryClient.invalidateQueries({ queryKey: ["options", "card_templates"] });
      toast.success("Vorlage gespeichert.");
      // Karten der Releases mit dieser Vorlage neu zeichnen (läuft im Hintergrund weiter)
      if (usage?.total) void refreshCards(queryClient, usingTemplate(next.id));
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Speichern fehlgeschlagen."),
  });

  const remove = useMutation({
    mutationFn: () => pb.collection("card_templates").delete(record.id),
    onSuccess: () => {
      leaving.current = true;
      queryClient.removeQueries({ queryKey: ["card_templates", record.id] });
      queryClient.invalidateQueries({ queryKey: ["card_templates"] });
      queryClient.invalidateQueries({ queryKey: ["options", "card_templates"] });
      queryClient.invalidateQueries({ queryKey: ["usage"] });
      toast.success("Vorlage gelöscht.");
      navigate({ to: "/karten" });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Löschen fehlgeschlagen."),
  });

  const [exporting, setExporting] = useState(false);
  async function runExport(kind: "png" | "pdf") {
    setExporting(true);
    try {
      const title = exampleId && example ? `${meta.name} – ${example.name}` : meta.name;
      const name = fileSlug(title);
      if (kind === "png") download(await cardPng(spec, data, images), `${name}.png`);
      else download(await cardPdf(spec, data, images, title), `${name}.pdf`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Export fehlgeschlagen.");
    } finally {
      setExporting(false);
    }
  }

  const typeLabel = CARD_TYPES.find((c) => c.value === meta.card_type)?.label;
  const used = (usage?.total ?? 0) > 0;

  return (
    <>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-2">
          <Link to="/karten" className="flex w-fit items-center gap-1.5 text-[13px] text-muted-foreground hover:text-foreground">
            <ChevronLeft className="size-4" aria-hidden />
            Card Designer
          </Link>
          <h1 className="font-heading text-[28px] leading-[1.1] font-semibold break-words">{meta.name.trim() || "Ohne Namen"}</h1>
          <p className="text-sm text-muted-foreground">
            {[typeLabel, `${fmt(meta.width_mm)} × ${fmt(meta.height_mm)} mm`, usage?.total ? `verwendet von ${usageText(usage.by)}` : "nicht verwendet"]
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
          <Button
            variant="ghost"
            size="lg"
            className="text-destructive hover:text-destructive"
            disabled={used || remove.isPending}
            title={used ? `Wird noch verwendet: ${usageText(usage!.by)}` : undefined}
            onClick={() => setConfirmDelete(true)}
          >
            <Trash2 aria-hidden />
            Löschen
          </Button>
          <ExportMenu disabled={exporting} onExport={runExport} />
          <Button size="lg" className="font-semibold" disabled={!dirty || save.isPending} onClick={() => save.mutate(history.value)}>
            {save.isPending ? "Speichert …" : "Speichern"}
          </Button>
        </div>
      </div>

      <div className="grid h-[calc(100dvh-230px)] min-h-[560px] grid-cols-[240px_minmax(0,1fr)_300px] border bg-card">
        {/* Ebenen */}
        <div className="flex min-h-0 flex-col border-r">
          <div className="flex items-center justify-between gap-2 border-b px-4 py-2.5">
            <h2 className="label-caps text-[11px] text-muted-foreground">Ebenen</h2>
            <AddMenu onAdd={addElement} cardWidth={meta.width_mm} />
          </div>
          <div className="min-h-0 grow overflow-y-auto">
            <ElementList
              elements={def.elements}
              selectedId={selectedId}
              onSelect={setSelectedId}
              onToggleVisible={(id) => {
                const e = def.elements.find((x) => x.id === id);
                if (e) updateElement(id, { visible: !e.visible });
              }}
              onToggleLocked={(id) => {
                const e = def.elements.find((x) => x.id === id);
                if (e) updateElement(id, { locked: !e.locked });
              }}
            />
          </div>
          {selected && (
            <div className="flex flex-wrap gap-1 border-t p-2">
              <IconButton label="Ganz nach vorn" onClick={() => moveElement(selected.id, "top")}><ChevronsUp /></IconButton>
              <IconButton label="Eine Ebene nach vorn" onClick={() => moveElement(selected.id, "up")}><ArrowUp /></IconButton>
              <IconButton label="Eine Ebene nach hinten" onClick={() => moveElement(selected.id, "down")}><ArrowDown /></IconButton>
              <IconButton label="Ganz nach hinten" onClick={() => moveElement(selected.id, "bottom")}><ChevronsDown /></IconButton>
              <IconButton label="Duplizieren (Strg+D)" onClick={() => duplicateElement(selected.id)}><Copy /></IconButton>
              <IconButton label="Löschen (Entf)" onClick={() => removeElement(selected.id)} className="ml-auto text-destructive hover:text-destructive">
                <Trash2 />
              </IconButton>
            </div>
          )}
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
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <span className="label-caps text-[11px] text-muted-foreground">Beispiel</span>
              <div className="w-56">
                <RelationCombobox collection="releases" value={exampleId} onChange={setExampleId} placeholder="Musterwerte" />
              </div>
              {!exampleId && (
                <div className="w-44">
                  <SegmentInput label="Status" hideLabel value={status} onChange={setStatus} choices={STATUS_PREVIEW} />
                </div>
              )}
            </div>
          </div>
          <CardStage
            spec={spec}
            data={data}
            images={images}
            selectedId={selectedId}
            zoom={zoom}
            onSelect={setSelectedId}
            onChange={(id, patch) => updateElement(id, patch)}
            className="grow"
          />
        </div>

        {/* Eigenschaften */}
        <div className="min-h-0 overflow-y-auto border-l">
          {selected ? (
            <ElementInspector
              key={selected.id}
              element={selected}
              mode="template"
              elements={def.elements}
              onChange={(patch, key) => updateElement(selected.id, patch, key)}
              onUpload={upload}
              assetUrl={assetUrl}
              card={{ width: meta.width_mm, height: meta.height_mm }}
            />
          ) : (
            <TemplateSettings
              meta={meta}
              def={def}
              onMeta={setMeta}
              onBackground={(patch, key) => setDef((d) => ({ ...d, background: { ...d.background, ...patch } }), key)}
              onOutline={(outline) => setDef((d) => ({ ...d, outline }), "outline")}
              onUpload={upload}
              assetUrl={assetUrl}
            />
          )}
        </div>
      </div>
      <p className="mt-2 text-[12px] text-muted-foreground">
        Ziehen zum Verschieben, Griffe zum Ändern von Größe und Drehung. Pfeiltasten verschieben um 0,5 mm (mit Umschalt 5 mm). Entf löscht, Strg+D dupliziert, Strg+Z macht rückgängig.
      </p>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Vorlage löschen?</AlertDialogTitle>
            <AlertDialogDescription>„{record.name}“ wird samt Bildern endgültig gelöscht.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Abbrechen</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setConfirmDelete(false);
                remove.mutate();
              }}
            >
              Löschen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={blocker.status === "blocked"} onOpenChange={(open) => !open && blocker.reset?.()}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Änderungen verwerfen?</AlertDialogTitle>
            <AlertDialogDescription>Die Vorlage hat ungespeicherte Änderungen.</AlertDialogDescription>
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

const fmt = (v: number) => String(v).replace(".", ",");

function AddMenu({ onAdd, cardWidth }: { onAdd: (type: ElementType, props?: Partial<CardElement>) => void; cardWidth: number }) {
  const item = "gap-2 text-[13px]";
  const simple: ElementType[] = ["text", "image", "photo", "flame", "rect", "ellipse", "shape"];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={buttonVariants({ variant: "outline", size: "sm" })}>
        <Plus aria-hidden />
        Element
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-[70vh] w-60">
        <DropdownMenuGroup>
          {simple.map((t) => {
            const Icon = ELEMENT_ICON[t];
            return (
              <DropdownMenuItem key={t} className={item} onClick={() => onAdd(t)}>
                <Icon aria-hidden />
                {ELEMENT_LABEL[t]}
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Feld aus dem Release</DropdownMenuLabel>
          {PLACEHOLDERS.map((p) => (
            <DropdownMenuItem
              key={p.key}
              className={item}
              onClick={() => onAdd("text", { name: p.label, text: `{${p.key}}` } as Partial<CardElement>)}
            >
              <span className="font-mono text-[11px] text-muted-foreground">{`{${p.key}}`}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Form aus Vorlage</DropdownMenuLabel>
          {SHAPE_PRESETS.map((p) => (
            <DropdownMenuItem
              key={p.value}
              className={item}
              onClick={() => onAdd("shape", shapeFromPreset(p, cardWidth) as Partial<CardElement>)}
            >
              {p.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Logo aus der Einordnung</DropdownMenuLabel>
          {LOGO_SOURCES.map((s) => (
            <DropdownMenuItem
              key={s.value}
              className={item}
              onClick={() => onAdd("logo", { name: `Logo ${s.label}`, source: s.value } as Partial<CardElement>)}
            >
              {s.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function TemplateSettings({
  meta,
  def,
  onMeta,
  onBackground,
  onOutline,
  onUpload,
  assetUrl,
}: {
  meta: Meta;
  def: CardDefinition;
  onMeta: (patch: Partial<Meta>, key: string) => void;
  onBackground: (patch: Partial<CardDefinition["background"]>, key: string) => void;
  onOutline: (outline: CardOutline | null) => void;
  onUpload: (file: File) => Promise<string | null>;
  assetUrl: (name: string) => string;
}) {
  return (
    <>
      <PanelGroup title="Vorlage">
        <TextInput label="Name" value={meta.name} onChange={(v) => onMeta({ name: v }, "name")} maxLength={120} />
        <SelectInput label="Kartentyp" value={meta.card_type || "us_long"} onChange={(v) => onMeta({ card_type: v }, "card_type")} choices={CARD_TYPES} />
        <PropGrid>
          <NumberInput label="Breite" unit="mm" value={meta.width_mm} onChange={(v) => onMeta({ width_mm: v }, "width")} min={10} max={600} />
          <NumberInput label="Höhe" unit="mm" value={meta.height_mm} onChange={(v) => onMeta({ height_mm: v }, "height")} min={10} max={600} />
        </PropGrid>
        <Prop label="Kategorie">
          <RelationCombobox collection="categories" value={meta.category} onChange={(v) => onMeta({ category: v }, "category")} placeholder="Keine Angabe" />
        </Prop>
        <TextInput label="Jahre" value={meta.years} onChange={(v) => onMeta({ years: v }, "years")} placeholder="z. B. 2024–2026" maxLength={40} />
        <Prop label="Notiz" htmlFor="template-note">
          <Textarea id="template-note" rows={3} value={meta.note} onChange={(e) => onMeta({ note: e.target.value }, "note")} className="text-[13px]" />
        </Prop>
      </PanelGroup>
      <OutlineSettings meta={meta} outline={def.outline} onOutline={onOutline} onMeta={onMeta} />
      <PanelGroup title="Hintergrund">
        <ColorInput label="Farbe" value={def.background.color} onChange={(v) => onBackground({ color: v }, "bg.color")} />
        <Prop label="Bild">
          <AssetPicker
            value={def.background.image}
            onChange={(v) => onBackground({ image: v }, "bg.image")}
            onUpload={onUpload}
            assetUrl={assetUrl}
            allowRemove
          />
        </Prop>
        {def.background.image && (
          <SelectInput label="Einpassen" value={def.background.fit} onChange={(v) => onBackground({ fit: v }, "bg.fit")} choices={FITS} />
        )}
      </PanelGroup>
      <p className="px-4 py-3 text-[12px] text-muted-foreground">Ein Element anklicken, um es zu bearbeiten.</p>
    </>
  );
}

/** Umriss der Karte: Rechteck, mitgelieferte Form oder eigenes SVG */
function OutlineSettings({
  meta,
  outline,
  onOutline,
  onMeta,
}: {
  meta: Meta;
  outline: CardOutline | null;
  onOutline: (outline: CardOutline | null) => void;
  onMeta: (patch: Partial<Meta>, key: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const preset = outline ? OUTLINE_PRESETS.find((p) => p.outline.path === outline.path) : undefined;
  const value = !outline ? "none" : (preset?.value ?? "custom");
  const choices = [
    { value: "none", label: "Rechteck" },
    ...OUTLINE_PRESETS.map((p) => ({ value: p.value, label: p.outline.name })),
    ...(value === "custom" && outline ? [{ value: "custom", label: outline.name }] : []),
  ];
  const fitHeight = outline ? outlineFitHeight(outline, meta.width_mm, meta.height_mm) : null;

  return (
    <PanelGroup title="Kontur">
      <SelectInput
        label="Form"
        value={value}
        onChange={(v) => {
          if (v === "custom") return;
          onOutline(v === "none" ? null : (OUTLINE_PRESETS.find((p) => p.value === v)?.outline ?? null));
        }}
        choices={choices}
      />
      <input
        ref={input}
        type="file"
        accept="image/svg+xml,.svg"
        className="hidden"
        onChange={async (ev) => {
          const f = ev.target.files?.[0];
          ev.target.value = "";
          if (!f) return;
          try {
            onOutline(parseOutlineSvg(await f.text(), f.name));
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "Die Kontur konnte nicht gelesen werden.");
          }
        }}
      />
      <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => input.current?.click()}>
        <FileUp aria-hidden />
        Eigene Kontur (SVG)
      </Button>
      {fitHeight !== null && (
        <div className="flex flex-col gap-2 border border-dashed p-2.5 text-[12px] text-muted-foreground">
          Das Seitenverhältnis passt nicht zur Karte, die Kontur wird verzerrt.
          <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => onMeta({ height_mm: fitHeight }, "height")}>
            Höhe auf {fmt(fitHeight)} mm setzen
          </Button>
        </div>
      )}
      <p className="text-[12px] text-muted-foreground">Außerhalb der Kontur bleibt die Karte transparent. Im Editor ist der Überstand blass zu sehen.</p>
    </PanelGroup>
  );
}
