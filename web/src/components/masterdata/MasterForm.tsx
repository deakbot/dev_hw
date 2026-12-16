import { useEffect, useMemo, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ClientResponseError } from "pocketbase";
import { toast } from "sonner";
import { Trash2, Upload, X } from "lucide-react";
import { pb } from "@/lib/pb";
import { usageText, type Area, type FieldDef, type ImageDef, type MasterRecord } from "@/lib/masterdata";
import { useFileToken } from "@/hooks/useFileToken";
import { refreshCards } from "@/lib/cardRefresh";
import { referencing } from "@/lib/card/filters";
import { RelationCombobox, RelationMultiCombobox } from "@/components/RelationCombobox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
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
import { cn } from "@/lib/utils";

const LOGO_TYPES = "image/png,image/svg+xml,image/webp,image/jpeg";
const LOGO_MAX = 5 * 1024 * 1024;

type Values = Record<string, string>;

// Formularwerte sind Texte, Zahlen werden erst beim Speichern umgewandelt
function schemaFor(f: FieldDef) {
  let s = z.string().trim();
  if (f.kind === "text") s = s.max(f.max, `Höchstens ${f.max} Zeichen.`);
  if (f.required) s = s.min(1, "Pflichtfeld.");
  if (f.kind === "number") {
    const { min, max } = f;
    return s
      .refine((v) => v === "" || /^-?\d+$/.test(v), "Ganze Zahl eingeben.")
      .refine((v) => v === "" || min === undefined || Number(v) >= min, `Mindestens ${min}.`)
      .refine((v) => v === "" || max === undefined || Number(v) <= max, `Höchstens ${max}.`);
  }
  if (f.kind === "color") {
    return s.refine((v) => v === "" || /^#[0-9a-fA-F]{6}$/.test(v), "Farbe als #RRGGBB angeben.");
  }
  return s;
}

function toValues(area: Area, rec?: MasterRecord): Values {
  const v: Values = {};
  for (const f of area.fields) {
    const raw = rec?.[f.name];
    // Mehrfachrelation als kommagetrennte IDs (IDs enthalten kein Komma)
    if (f.kind === "relations") {
      v[f.name] = Array.isArray(raw) ? raw.join(",") : typeof raw === "string" ? raw : "";
      continue;
    }
    // 0 steht bei Zahlen für „keine Angabe“
    v[f.name] = raw === undefined || raw === null || (f.kind === "number" && raw === 0) ? "" : String(raw);
  }
  return v;
}

function toPayload(area: Area, v: Values): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of area.fields) {
    out[f.name] =
      f.kind === "number"
        ? v[f.name] === "" ? 0 : Number(v[f.name])
        : f.kind === "relations"
          ? v[f.name].split(",").filter(Boolean)
          : v[f.name];
  }
  return out;
}

/** Bild-Änderung bis zum Speichern: neue Datei, entfernen oder unverändert */
type FileChange = { file: File } | "remove" | null;

const LOGO: ImageDef = {
  name: "logo",
  label: "Logo",
  hint: "PNG oder SVG mit transparentem Hintergrund, max. 5 MB. Erscheint in der Einordnung und auf den Karten.",
};

/** Bildfelder eines Bereichs: Logo, dann die weiteren */
const imagesOf = (area: Area): ImageDef[] => [...(area.logo ? [LOGO] : []), ...(area.images ?? [])];

export function MasterForm({
  area,
  record,
  usage,
  onSaved,
  onDeleted,
  onCancel,
}: {
  area: Area;
  record?: MasterRecord;
  usage?: { total: number; by: Record<string, number> };
  onSaved: (rec: MasterRecord) => void;
  onDeleted: () => void;
  onCancel: () => void;
}) {
  const queryClient = useQueryClient();
  const isNew = !record;
  const schema = useMemo(
    () => z.object(Object.fromEntries(area.fields.map((f) => [f.name, schemaFor(f)]))),
    [area],
  );
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: toValues(area, record) });
  const images = useMemo(() => imagesOf(area), [area]);
  const [files, setFiles] = useState<Record<string, FileChange>>({});
  const fileChanged = Object.values(files).some((c) => c !== null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  function invalidate() {
    queryClient.invalidateQueries({ queryKey: ["md", area.collection] });
    queryClient.invalidateQueries({ queryKey: ["usage"] });
    queryClient.invalidateQueries({ queryKey: ["options", area.collection] });
  }

  const save = useMutation({
    mutationFn: async (v: Values) => {
      const data = toPayload(area, v);
      for (const img of images) {
        const c = files[img.name];
        if (c) data[img.name] = c === "remove" ? null : c.file;
      }
      const col = pb.collection(area.collection);
      return isNew ? col.create<MasterRecord>(data) : col.update<MasterRecord>(record.id, data);
    },
    onSuccess: (rec) => {
      // Name, Logo, bei Kollektionen Kartenvorlage, Farben und Bandhintergrund stehen auf den Karten der Releases
      const f = form.formState.dirtyFields as Record<string, unknown>;
      const filter = referencing(area.collection, rec.id);
      const onCard = fileChanged || f.name || f.card_template || f.band_color || f.text_color;
      if (!isNew && filter && onCard) void refreshCards(queryClient, filter);
      // Liste sofort ergänzen, damit das Panel den neuen Eintrag findet.
      // Das Neuladen (mit expand) folgt über invalidate().
      queryClient.setQueryData<MasterRecord[]>(["md", area.collection], (old) =>
        old ? [...old.filter((r) => r.id !== rec.id), { ...rec, expand: record?.expand }] : [rec],
      );
      invalidate();
      setFiles({});
      form.reset(toValues(area, rec));
      toast.success(isNew ? `${area.singular} angelegt.` : "Gespeichert.");
      onSaved(rec);
    },
    onError: (err) => {
      // Feldfehler von PocketBase (z. B. Name doppelt) am Feld anzeigen
      const fields = err instanceof ClientResponseError ? (err.response?.data ?? {}) : {};
      let shown = false;
      for (const [name, e] of Object.entries(fields as Record<string, { code?: string; message?: string }>)) {
        const message =
          e.code === "validation_not_unique" ? "Schon vorhanden." : (e.message ?? "Ungültig.");
        const img = images.find((i) => i.name === name);
        if (img) toast.error(`${img.label}: ${message}`);
        else form.setError(name, { message });
        shown = true;
      }
      if (!shown) toast.error(err instanceof Error ? err.message : "Speichern fehlgeschlagen.");
    },
  });

  const remove = useMutation({
    mutationFn: () => pb.collection(area.collection).delete(record!.id),
    onSuccess: () => {
      invalidate();
      toast.success(`${area.singular} gelöscht.`);
      onDeleted();
    },
    // Die Sperre im Server liefert die Begründung („Wird noch verwendet …“)
    onError: (err) => toast.error(err instanceof Error ? err.message : "Löschen fehlgeschlagen."),
  });

  const inUse = (usage?.total ?? 0) > 0;
  const dirty = form.formState.isDirty || fileChanged;

  return (
    <section className="flex flex-col gap-5 border bg-card p-5">
      <h2 className="label-caps text-muted-foreground">
        {isNew ? `${area.singular} anlegen` : `${area.singular} bearbeiten`}
      </h2>

      <form
        id="master-form"
        onSubmit={form.handleSubmit((v) => save.mutate(v))}
        className="grid grid-cols-2 gap-x-3.5 gap-y-4"
        noValidate
      >
        {area.logo && (
          <ImageField def={LOGO} record={record} change={files.logo ?? null} onChange={(c) => setFiles((x) => ({ ...x, logo: c }))} />
        )}

        {area.fields.map((f) => (
          <Controller
            key={f.name}
            name={f.name}
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid || undefined} className={cn("gap-1.5", f.wide && "col-span-2")}>
                <FieldLabel htmlFor={`f-${f.name}`} className="label-caps text-muted-foreground">
                  {f.label}
                  {f.required && <span aria-hidden> *</span>}
                </FieldLabel>
                {f.kind === "relations" ? (
                  <RelationMultiCombobox
                    id={`f-${f.name}`}
                    collection={f.collection}
                    value={field.value ? field.value.split(",") : []}
                    onChange={(ids) => field.onChange(ids.join(","))}
                    invalid={fieldState.invalid}
                  />
                ) : f.kind === "relation" ? (
                  <RelationCombobox
                    id={`f-${f.name}`}
                    collection={f.collection}
                    value={field.value}
                    onChange={field.onChange}
                    required={f.required}
                    invalid={fieldState.invalid}
                  />
                ) : f.kind === "textarea" ? (
                  <Textarea
                    id={`f-${f.name}`}
                    {...field}
                    rows={3}
                    aria-invalid={fieldState.invalid || undefined}
                    className="bg-background dark:bg-background"
                  />
                ) : f.kind === "color" ? (
                  <div className="flex gap-2">
                    <input
                      type="color"
                      aria-label={`${f.label} wählen`}
                      value={/^#[0-9a-fA-F]{6}$/.test(field.value) ? field.value : "#000000"}
                      onChange={(e) => field.onChange(e.target.value.toUpperCase())}
                      className="h-11 w-11 shrink-0 cursor-pointer border bg-background p-1"
                    />
                    <Input
                      id={`f-${f.name}`}
                      {...field}
                      placeholder="#RRGGBB"
                      aria-invalid={fieldState.invalid || undefined}
                      className="h-11 bg-background font-mono dark:bg-background"
                    />
                  </div>
                ) : (
                  <Input
                    id={`f-${f.name}`}
                    {...field}
                    inputMode={f.kind === "number" ? "numeric" : undefined}
                    placeholder={f.kind === "number" ? f.placeholder : undefined}
                    autoFocus={isNew && f.name === "name"}
                    aria-invalid={fieldState.invalid || undefined}
                    className={cn("h-11 bg-background dark:bg-background", f.kind === "number" && "font-mono")}
                  />
                )}
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />
        ))}

        {(area.images ?? []).map((img) => (
          <ImageField
            key={img.name}
            def={img}
            record={record}
            change={files[img.name] ?? null}
            onChange={(c) => setFiles((x) => ({ ...x, [img.name]: c }))}
          />
        ))}
      </form>

      <div className="flex flex-wrap items-center gap-2.5">
        {!isNew && (
          <Button
            type="button"
            variant="ghost"
            size="lg"
            disabled={inUse || remove.isPending}
            onClick={() => setConfirmDelete(true)}
            className="text-destructive hover:text-destructive"
          >
            <Trash2 aria-hidden />
            Löschen
          </Button>
        )}
        <div className="ml-auto flex gap-2.5">
          <Button type="button" variant="outline" size="lg" onClick={onCancel}>
            {dirty ? "Abbrechen" : "Schließen"}
          </Button>
          <Button type="submit" form="master-form" size="lg" disabled={save.isPending} className="font-semibold">
            {save.isPending ? "Speichert …" : isNew ? "Anlegen" : "Speichern"}
          </Button>
        </div>
      </div>
      {!isNew && inUse && (
        <p className="-mt-2 text-xs text-muted-foreground">
          Wird verwendet von {usageText(usage!.by)}. Löschen erst möglich, wenn nichts mehr darauf verweist.
        </p>
      )}

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{area.singular} löschen?</AlertDialogTitle>
            <AlertDialogDescription>
              „{String(record?.name ?? "")}“ wird endgültig gelöscht{area.logo ? ", samt Logo" : ""}.
            </AlertDialogDescription>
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
    </section>
  );
}

function ImageField({
  def,
  record,
  change,
  onChange,
}: {
  def: ImageDef;
  record?: MasterRecord;
  change: FileChange;
  onChange: (c: FileChange) => void;
}) {
  const token = useFileToken();
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const value = record?.[def.name];
  const existing = typeof value === "string" ? value : "";

  // Vorschau der gewählten Datei, URL beim Wechsel freigeben
  useEffect(() => {
    if (change && change !== "remove") {
      const url = URL.createObjectURL(change.file);
      setPreview(url);
      return () => URL.revokeObjectURL(url);
    }
    setPreview(null);
  }, [change]);

  const src =
    preview ?? (change !== "remove" && existing && record && token ? pb.files.getURL(record, existing, { token }) : null);
  const hasLogo = change === "remove" ? false : !!(change || existing);

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!LOGO_TYPES.split(",").includes(file.type)) {
      toast.error(`${def.label}: nur PNG, SVG, WebP oder JPEG.`);
      return;
    }
    if (file.size > LOGO_MAX) {
      toast.error(`${def.label}: höchstens 5 MB.`);
      return;
    }
    onChange({ file });
  }

  return (
    <div className="col-span-2 flex flex-col gap-1.5">
      <span className="label-caps text-muted-foreground">{def.label}</span>
      <div
        className={cn(
          "flex aspect-[3/1] w-full items-center justify-center border bg-muted p-3",
          !src && "border-dashed text-sm text-muted-foreground",
        )}
      >
        {src ? <img src={src} alt={def.label} className="max-h-full max-w-full object-contain" /> : `Kein ${def.label}`}
      </div>
      <div className="flex gap-2">
        <input ref={inputRef} type="file" accept={LOGO_TYPES} onChange={onFile} className="hidden" />
        <Button type="button" variant="outline" onClick={() => inputRef.current?.click()}>
          <Upload aria-hidden />
          {hasLogo ? "Ersetzen" : "Hochladen"}
        </Button>
        {hasLogo && (
          <Button
            type="button"
            variant="outline"
            className="text-muted-foreground"
            onClick={() => onChange(existing ? "remove" : null)}
          >
            <X aria-hidden />
            Entfernen
          </Button>
        )}
        {change && <span className="self-center text-xs text-primary">Wird beim Speichern übernommen.</span>}
      </div>
      <span className="text-xs text-muted-foreground">{def.hint}</span>
    </div>
  );
}
