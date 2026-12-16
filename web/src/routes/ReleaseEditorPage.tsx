import { useCallback, useRef, useState } from "react";
import { Link, useBlocker, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm, useWatch, type Control } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ClientResponseError } from "pocketbase";
import { toast } from "sonner";
import { ChevronLeft, Copy, Palette, Trash2 } from "lucide-react";
import { pb, type Status } from "@/lib/pb";
import type { MasterRecord } from "@/lib/masterdata";
import {
  BASE_MATERIALS,
  CARD_TYPES,
  CONTAINER_PACKS,
  PACK_TYPES,
  SCALES,
  STATUS_CHOICES,
  itemCountQuery,
  releaseQuery,
  releaseSchema,
  toPayload,
  toValues,
  type ReleaseRecord,
  type ReleaseValues,
} from "@/lib/releases";
import { useOptions } from "@/components/RelationCombobox";
import { ItemsPanel } from "@/components/release/ItemsPanel";
import { useFileToken } from "@/hooks/useFileToken";
import { lastCollectionSearch } from "@/lib/collection";
import { refreshCard } from "@/lib/cardRefresh";
import {
  CheckField,
  ChoiceField,
  ClassificationField,
  FieldGrid,
  NumberPairField,
  RelationField,
  Section,
  SegmentField,
  TextAreaField,
  TextField,
} from "@/components/release/fields";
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

export interface ReleaseSearch {
  /** beim Anlegen: Felder aus diesem Release übernehmen (Farbvariante) */
  von?: string;
}

export function ReleaseEditorPage() {
  const { id } = useParams({ from: "/app/release/$id" });
  const { von } = useSearch({ from: "/app/release/$id" });
  const isNew = id === "neu";
  const source = isNew ? von : id;
  const rec = useQuery({ ...releaseQuery(source ?? ""), enabled: !!source });

  if (source && rec.isError) {
    const notFound = rec.error instanceof ClientResponseError && rec.error.status === 404;
    return (
      <div className="flex flex-col items-start gap-4 border border-dashed p-8 text-sm text-muted-foreground">
        {notFound ? "Release nicht gefunden." : "Laden fehlgeschlagen."}
        <Link to="/" search={lastCollectionSearch()} className={buttonVariants({ variant: "outline" })}>
          Zur Sammlung
        </Link>
      </div>
    );
  }
  if (source && !rec.data) {
    return <p className="text-sm text-muted-foreground">Lädt …</p>;
  }
  // Neu anlegen auf Basis eines anderen Releases: alles außer der Karte übernehmen
  const record = isNew ? undefined : rec.data;
  const initial = isNew && rec.data ? copyValues(rec.data) : toValues(record);
  return <ReleaseForm key={`${id}:${von ?? ""}`} record={record} initial={initial} copiedFrom={isNew ? rec.data : undefined} />;
}

function copyValues(r: ReleaseRecord): ReleaseValues {
  const v = toValues(r);
  v.card_template = "";
  // Die nächste Farbvariante desselben Castings
  if (v.variant_no) v.variant_no = String(Number(v.variant_no) + 1);
  return v;
}

const STATUS_HINT: Record<Status, string> = {
  normal: "",
  th: "Treasure Hunt: Kreis-Flammen-Symbol auf dem Auto, silberne Flamme auf der Karte.",
  sth: "Super Treasure Hunt: Spectraflame-Lack, Real Riders, „TH“ auf dem Auto, goldene Flamme auf der Karte.",
  chase: "Premium-Chase, meist nummeriert als 0 / 5.",
  limited: "Limitierte Edition, z. B. RLC. Die Auflage steht darunter.",
};

function ReleaseForm({
  record,
  initial,
  copiedFrom,
}: {
  record?: ReleaseRecord;
  initial: ReleaseValues;
  copiedFrom?: ReleaseRecord;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isNew = !record;
  const form = useForm<ReleaseValues>({ resolver: zodResolver(releaseSchema), defaultValues: initial });
  const { control, setValue, getValues } = form;
  const [confirmDelete, setConfirmDelete] = useState(false);
  const itemCount = useQuery({ ...itemCountQuery(record?.id ?? ""), enabled: !!record }).data;

  // Kopie gilt als ungespeichert, auch wenn noch nichts geändert wurde
  const dirty = form.formState.isDirty || !!copiedFrom;
  // Nach dem Speichern oder Löschen ohne Rückfrage weiter
  const leaving = useRef(false);
  const blocker = useBlocker({
    shouldBlockFn: () => dirty && !leaving.current,
    enableBeforeUnload: () => dirty && !leaving.current,
    withResolver: true,
  });

  // --- Einordnung: Kategorie → Serie → Unterserie hängen zusammen ---------
  const series = useOptions("series").data;
  const subseries = useOptions("subseries").data;
  const [category, seriesId] = useWatch({ control, name: ["category", "series"] });
  const set = (name: keyof ReleaseValues, value: string) =>
    setValue(name, value, { shouldDirty: true, shouldValidate: form.formState.isSubmitted });

  function pickCategory(cat: string) {
    set("category", cat);
    const s = series?.find((o) => o.id === getValues("series"))?.record;
    if (cat && s && s.category !== cat) {
      set("series", "");
      set("subseries", "");
    }
  }

  function pickSeries(sid: string) {
    set("series", sid);
    const s = series?.find((o) => o.id === sid)?.record;
    if (!s) return;
    set("category", String(s.category));
    const sub = subseries?.find((o) => o.id === getValues("subseries"))?.record;
    if (sub && sub.series !== sid) set("subseries", "");
    if (!getValues("series_total") && Number(s.size) > 0) set("series_total", String(s.size));
  }

  function pickSubseries(uid: string) {
    set("subseries", uid);
    const sub = subseries?.find((o) => o.id === uid)?.record;
    if (sub && sub.series !== getValues("series")) pickSeries(String(sub.series));
  }

  // Lizenz: Marke setzt den Lizenzgeber, ein anderer Lizenzgeber leert eine fremde Marke
  const brands = useOptions("brands").data;
  const licensor = useWatch({ control, name: "licensor" });

  function pickLicensor(lid: string) {
    set("licensor", lid);
    const b = brands?.find((o) => o.id === getValues("brand"))?.record;
    if (lid && b && b.licensor !== lid) set("brand", "");
  }

  function pickBrand(bid: string) {
    set("brand", bid);
    const b = brands?.find((o) => o.id === bid)?.record;
    if (b) set("licensor", String(b.licensor));
  }

  const brandFilter = useCallback((r: MasterRecord) => !licensor || r.licensor === licensor, [licensor]);

  const seriesFilter = useCallback((r: MasterRecord) => !category || r.category === category, [category]);
  const subseriesFilter = useCallback(
    (r: MasterRecord) =>
      seriesId
        ? r.series === seriesId
        : !category || series?.find((o) => o.id === r.series)?.record.category === category,
    [seriesId, category, series],
  );
  const parentFilter = useCallback(
    (r: MasterRecord) => r.id !== record?.id && CONTAINER_PACKS.includes(String(r.pack_type)),
    [record?.id],
  );

  // --- Speichern und Löschen ------------------------------------------------
  function afterChange() {
    queryClient.invalidateQueries({ queryKey: ["releases"] });
    queryClient.invalidateQueries({ queryKey: ["options", "releases"] });
    queryClient.invalidateQueries({ queryKey: ["usage"] });
  }

  const save = useMutation({
    mutationFn: (v: ReleaseValues) => {
      const col = pb.collection("releases");
      const data = toPayload(v);
      return isNew ? col.create<ReleaseRecord>(data) : col.update<ReleaseRecord>(record.id, data);
    },
    onSuccess: (rec) => {
      queryClient.setQueryData(["release", rec.id], rec);
      afterChange();
      // Kartenvorschau mit den neuen Angaben, im Hintergrund
      void refreshCard(queryClient, rec.id);
      toast.success(isNew ? "Release angelegt." : "Gespeichert.");
      if (isNew) {
        leaving.current = true;
        navigate({ to: "/release/$id", params: { id: rec.id }, search: { von: undefined }, replace: true });
      } else {
        form.reset(toValues(rec));
      }
    },
    onError: (err) => {
      const fields = err instanceof ClientResponseError ? (err.response?.data ?? {}) : {};
      let shown = false;
      for (const [name, e] of Object.entries(fields as Record<string, { message?: string }>)) {
        if (name in initial) {
          form.setError(name as keyof ReleaseValues, { message: e.message ?? "Ungültig." });
          shown = true;
        }
      }
      if (!shown) toast.error(err instanceof Error ? err.message : "Speichern fehlgeschlagen.");
      else toast.error("Bitte die markierten Felder prüfen.");
    },
  });

  const remove = useMutation({
    mutationFn: () => pb.collection("releases").delete(record!.id),
    onSuccess: () => {
      leaving.current = true;
      queryClient.removeQueries({ queryKey: ["release", record!.id] });
      afterChange();
      toast.success("Release gelöscht.");
      navigate({ to: "/", search: lastCollectionSearch() });
    },
    // Die Sperre im Server nennt den Grund (Exemplare, „Teil von“)
    onError: (err) => toast.error(err instanceof Error ? err.message : "Löschen fehlgeschlagen."),
  });

  const name = useWatch({ control, name: "name" });
  const hasItems = (itemCount ?? 0) > 0;

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-2">
          <Link
            to="/"
            search={lastCollectionSearch()}
            className="flex w-fit items-center gap-1.5 text-[13px] text-muted-foreground hover:text-foreground"
          >
            <ChevronLeft className="size-4" aria-hidden />
            Sammlung
          </Link>
          <h1 className="font-heading text-[28px] leading-[1.1] font-semibold break-words">
            {name.trim() || (isNew ? "Neues Release" : "Ohne Namen")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {isNew
              ? copiedFrom
                ? `Neues Release · Kopie von „${copiedFrom.name}“`
                : "Neues Release"
              : `Release bearbeiten · ${itemCount === undefined ? "…" : `${itemCount} ${itemCount === 1 ? "Exemplar" : "Exemplare"}`}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          {!isNew && (
            <>
              <Button
                variant="ghost"
                size="lg"
                className="text-destructive hover:text-destructive"
                disabled={hasItems || remove.isPending}
                title={hasItems ? "Erst die Exemplare löschen." : undefined}
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 aria-hidden />
                Löschen
              </Button>
              <Link
                to="/release/$id"
                params={{ id: "neu" }}
                search={{ von: record.id }}
                title="Neues Release mit denselben Angaben anlegen, z. B. für eine Farbvariante"
                className={buttonVariants({ variant: "outline", size: "lg" })}
              >
                <Copy aria-hidden />
                Kopie anlegen
              </Link>
            </>
          )}
          <Link to="/" search={lastCollectionSearch()} className={buttonVariants({ variant: "outline", size: "lg" })}>
            {dirty ? "Abbrechen" : "Schließen"}
          </Link>
          <Button type="submit" form="release-form" size="lg" className="font-semibold" disabled={save.isPending}>
            {save.isPending ? "Speichert …" : isNew ? "Anlegen" : "Speichern"}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-start gap-5">
        <form
          id="release-form"
          noValidate
          onSubmit={form.handleSubmit((v) => save.mutate(v), () => toast.error("Bitte die markierten Felder prüfen."))}
          className="flex min-w-0 flex-[999_1_560px] flex-col gap-5"
        >
          <Section no="01" title="Identifikation">
            <FieldGrid>
              <TextField control={control} name="name" label="Modellname (Casting)" required wide autoFocus={isNew} />
              <TextField control={control} name="year" label="Jahr" required mono numeric />
              <TextField control={control} name="toy_number" label="Toy-Nr." mono upper placeholder="z. B. HTB62" />
              <NumberPairField control={control} name="collector_no" total="collector_total" label="Kollektionsnr." />
              <NumberPairField control={control} name="series_no" total="series_total" label="Nr. in Serie" />
              <TextField control={control} name="assortment" label="Assortment-Nr." mono upper placeholder="z. B. L2593" />
              <TextField control={control} name="case_letter" label="Case / Mix" mono upper placeholder="A–Q" />
              <TextField control={control} name="variant_no" label="Variante" mono numeric placeholder="1 = Erstfarbe" />
            </FieldGrid>
          </Section>

          <Section
            no="02"
            title="Einordnung"
            hint="Kategorie → Serie → Unterserie und Lizenzgeber → Marke. Logos gehören zum Stammdaten-Eintrag und erscheinen auf allen Releases und Karten. Ein Klick auf das Logo öffnet den Eintrag."
          >
            <FieldGrid min={280}>
              <ClassificationField control={control} name="category" label="Kategorie" collection="categories" onPick={pickCategory} />
              <ClassificationField
                control={control}
                name="series"
                label="Serie"
                collection="series"
                filter={seriesFilter}
                emptyText="Keine Serie in dieser Kategorie."
                onPick={pickSeries}
              />
              <ClassificationField
                control={control}
                name="subseries"
                label="Unterserie"
                collection="subseries"
                filter={subseriesFilter}
                emptyText="Keine Unterserie zu dieser Serie."
                onPick={pickSubseries}
              />
              <ChoiceField control={control} name="pack_type" label="Packungstyp" choices={PACK_TYPES} />
              <ClassificationField
                control={control}
                name="licensor"
                label="Lizenzgeber"
                collection="licensors"
                onPick={pickLicensor}
              />
              <ClassificationField
                control={control}
                name="brand"
                label="Marke"
                collection="brands"
                filter={brandFilter}
                emptyText="Keine Marke zu diesem Lizenzgeber."
                onPick={pickBrand}
              />
              <RelationField
                control={control}
                name="parent"
                label="Teil von"
                collection="releases"
                filter={parentFilter}
                emptyText="Noch kein Multipack oder Set angelegt."
                hint="Multipack oder Set, aus dem dieses Auto stammt."
              />
            </FieldGrid>
          </Section>

          <Section no="03" title="Seltenheit">
            <FieldGrid>
              <SegmentField
                control={control}
                name="status"
                label="Status"
                wide
                choices={STATUS_CHOICES}
                onClass={STATUS_ON}
                hintFor={(v) => STATUS_HINT[v as Status] || undefined}
              />
              <TextField control={control} name="edition_size" label="Auflage" mono numeric placeholder="z. B. 4500" />
              <div className="col-span-full flex flex-wrap gap-x-6 gap-y-1">
                <CheckField control={control} name="real_riders" label="Real Riders" />
                <CheckField control={control} name="metal_metal" label="Metal/Metal" />
                <CheckField control={control} name="new_casting" label="Neues Casting" />
              </div>
            </FieldGrid>
          </Section>

          <Section no="04" title="Aussehen">
            <FieldGrid>
              <TextField control={control} name="body_color" label="Karosseriefarbe" placeholder="z. B. Spectraflame Purple" />
              <RelationField control={control} name="paint_type" label="Lackart" collection="paint_types" />
              <RelationField control={control} name="wheel_type" label="Radtyp" collection="wheel_types" />
              <TextField control={control} name="base_color" label="Bodenplatte Farbe" />
              <ChoiceField control={control} name="base_material" label="Bodenplatte Material" choices={BASE_MATERIALS} />
              <TextField control={control} name="window" label="Fenster" placeholder="z. B. Clear, Smoke" />
              <TextField control={control} name="interior" label="Innenraum" />
              <TextField control={control} name="country" label="Herstellungsland" />
              <TextField control={control} name="base_code" label="Base-Code" mono upper placeholder="z. B. R14" />
              <ChoiceField control={control} name="scale" label="Maßstab" choices={SCALES} />
              <TextAreaField control={control} name="tampo" label="Deko / Tampo" wide rows={2} />
            </FieldGrid>
          </Section>

          <Section no="05" title="Notizen">
            <FieldGrid>
              <TextField
                control={control}
                name="tags"
                label="Tags"
                wide
                placeholder="z. B. Flammen, Hot Rod"
                hint="Mehrere Tags durch Komma trennen."
              />
              <TextAreaField control={control} name="notes" label="Notizen" wide rows={4} />
            </FieldGrid>
          </Section>
        </form>

        {/* Außerhalb des Formulars: Die Exemplare speichern eigenständig.
            Die Kartenfelder hängen über control trotzdem am Release-Formular. */}
        <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-5">
          <CardPanel control={control} record={record} />
          {record && <ItemsPanel release={record} />}
          {isNew && (
            <div className="border border-dashed p-5 text-sm text-muted-foreground">
              Exemplare und Fotos kommen nach dem Anlegen dazu.
            </div>
          )}
        </div>
      </div>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Release löschen?</AlertDialogTitle>
            <AlertDialogDescription>„{record?.name}“ wird endgültig gelöscht.</AlertDialogDescription>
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
            <AlertDialogDescription>Das Release hat ungespeicherte Änderungen.</AlertDialogDescription>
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

/** Gewählte Status-Stufe in ihrer Farbe */
const STATUS_ON: Record<Status, string> = {
  normal: "aria-pressed:bg-muted aria-pressed:text-foreground",
  th: "aria-pressed:bg-th aria-pressed:text-background",
  sth: "aria-pressed:bg-sth aria-pressed:text-background",
  chase: "aria-pressed:bg-chase aria-pressed:text-background",
  limited: "aria-pressed:bg-foreground aria-pressed:text-background",
};

/** Karte: Kartentyp, Vorlage (Standard aus der Serie) und Vorschau */
function CardPanel({ control, record }: { control: Control<ReleaseValues>; record?: ReleaseRecord }) {
  const token = useFileToken();
  const [seriesId, cardType] = useWatch({ control, name: ["series", "card_type"] });
  const series = useOptions("series").data?.find((o) => o.id === seriesId)?.record;
  const templates = useOptions("card_templates").data;
  const seriesTemplate = templates?.find((t) => t.id === series?.card_template)?.label;
  const templateFilter = useCallback(
    (r: MasterRecord) => !cardType || !r.card_type || r.card_type === cardType,
    [cardType],
  );
  const preview = record?.card_preview;
  // Gespeicherte Vorlage: eigene oder die der Serie. Die Kartenseite zeigt den gespeicherten Stand.
  const savedSeries = useOptions("series").data?.find((o) => o.id === record?.series)?.record;
  const hasTemplate = !!(record?.card_template || savedSeries?.card_template);
  const frame =
    "flex aspect-[2/3] w-full max-w-[240px] items-center justify-center self-center border border-dashed bg-background p-4 text-center text-[13px] text-muted-foreground";
  const image =
    preview && token ? (
      <img
        src={pb.files.getURL(record, preview, { token, thumb: "480x0" })}
        alt={`Karte von ${record.name}`}
        className="h-full w-full object-contain"
      />
    ) : null;

  return (
    <Section title="Karte">
      <div className="flex flex-col gap-4">
        {record && hasTemplate ? (
          <Link
            to="/release/$id/karte"
            params={{ id: record.id }}
            title="Karte gestalten"
            className={`${frame} outline-none hover:border-primary focus-visible:ring-1 focus-visible:ring-ring`}
          >
            {image ?? "Vorschau entsteht beim Speichern."}
          </Link>
        ) : (
          <div className={frame}>
            {image ??
              (record
                ? "Noch keine Karte. Unten eine Vorlage wählen und speichern, oder der Serie eine Vorlage geben."
                : "Die Karte entsteht nach dem Anlegen aus der Vorlage.")}
          </div>
        )}
        {record && (
          <Link
            to="/release/$id/karte"
            params={{ id: record.id }}
            disabled={!hasTemplate}
            aria-disabled={!hasTemplate}
            title={hasTemplate ? "Lage, Sichtbarkeit und Texte der Karte für dieses Release anpassen" : "Erst eine Kartenvorlage wählen und speichern."}
            className={buttonVariants({ variant: "outline", className: hasTemplate ? "" : "pointer-events-none opacity-50" })}
          >
            <Palette aria-hidden />
            Karte gestalten
          </Link>
        )}
        <ChoiceField control={control} name="card_type" label="Kartentyp" choices={CARD_TYPES} />
        <RelationField
          control={control}
          name="card_template"
          label="Kartenvorlage"
          collection="card_templates"
          filter={templateFilter}
          placeholder={seriesTemplate ? `Standard: ${seriesTemplate}` : "Keine Angabe"}
          emptyText="Keine Vorlage für diesen Kartentyp."
          hint={
            seriesTemplate
              ? "Leer lassen, um die Vorlage der Serie zu verwenden."
              : "Vorlagen entstehen im Card Designer."
          }
        />
      </div>
    </Section>
  );
}
