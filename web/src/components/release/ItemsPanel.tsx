// Exemplare eines Releases: Liste, Foto-Übersicht und Dialog zum Anlegen und
// Bearbeiten (Verpackung, Zustand, Error mit Typen, Kauf, Lagerort, Fotos).

import { useEffect, useMemo, useRef, useState } from "react";
import { Controller, useForm, useWatch, type Control } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClientResponseError } from "pocketbase";
import { toast } from "sonner";
import { ImagePlus, Images, Plus, Trash2, X } from "lucide-react";
import { pb } from "@/lib/pb";
import type { ReleaseRecord } from "@/lib/releases";
import {
  CONDITIONS,
  PACKAGING,
  PHOTO_MAX,
  PHOTO_ROLES,
  PHOTO_TYPES,
  formatPrice,
  itemSchema,
  itemsQuery,
  labelOf,
  photosQuery,
  toItemPayload,
  toItemValues,
  type ItemRecord,
  type ItemValues,
  type PhotoRecord,
} from "@/lib/items";
import { useOptions } from "@/components/RelationCombobox";
import { useFileToken } from "@/hooks/useFileToken";
import { ErrorBadge } from "@/components/StatusBadge";
import {
  ChoiceField,
  FieldGrid,
  FieldShell,
  RelationField,
  Section,
  SegmentField,
  TextAreaField,
  TextField,
} from "@/components/release/fields";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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
import { refreshCard } from "@/lib/cardRefresh";

type Editing = { item?: ItemRecord; no: number } | null;

/** Rechte Spalte des Release-Editors: Exemplare und Fotos */
export function ItemsPanel({ release }: { release: ReleaseRecord }) {
  const items = useQuery(itemsQuery(release.id));
  const photos = useQuery(photosQuery(release.id));
  const locations = useOptions("storage_locations").data;
  const [editing, setEditing] = useState<Editing>(null);

  const list = items.data ?? [];
  const photosByItem = useMemo(() => {
    const m = new Map<string, PhotoRecord[]>();
    for (const p of photos.data ?? []) m.set(p.item, [...(m.get(p.item) ?? []), p]);
    return m;
  }, [photos.data]);

  const open = (item?: ItemRecord) =>
    setEditing({ item, no: item ? list.findIndex((i) => i.id === item.id) + 1 : list.length + 1 });

  return (
    <>
      <Section
        title={`Exemplare${items.data ? ` (${list.length})` : ""}`}
        action={
          <Button type="button" variant="outline" onClick={() => open()}>
            <Plus aria-hidden />
            Hinzufügen
          </Button>
        }
      >
        {items.isError && <p className="text-sm text-destructive">Laden fehlgeschlagen.</p>}
        {items.data && list.length === 0 && (
          <p className="text-sm text-muted-foreground">Noch kein Exemplar. „Hinzufügen“ legt das erste an.</p>
        )}
        {list.length > 0 && (
          <ul className="-mb-2 flex flex-col">
            {list.map((it, i) => {
              const loc = locations?.find((o) => o.id === it.location)?.label;
              const n = photosByItem.get(it.id)?.length ?? 0;
              const details = [
                it.card_condition && `Karte ${labelOf(CONDITIONS, it.card_condition)}`,
                it.car_condition && `Auto ${labelOf(CONDITIONS, it.car_condition)}`,
                loc,
                it.price ? formatPrice(it.price) : "",
              ].filter(Boolean);
              return (
                <li key={it.id} className="border-t">
                  <button
                    type="button"
                    onClick={() => open(it)}
                    className="flex w-full items-center justify-between gap-3 py-3 text-left hover:text-primary"
                  >
                    <span className="flex min-w-0 flex-col gap-1">
                      <span className="text-sm font-medium">
                        Exemplar {i + 1} · {labelOf(PACKAGING, it.packaging)}
                      </span>
                      <span className="text-[13px] text-muted-foreground">
                        {details.length ? details.join(" · ") : "Keine weiteren Angaben"}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      {n > 0 && (
                        <span className="flex items-center gap-1 font-mono text-xs text-muted-foreground" title={`${n} Fotos`}>
                          <Images className="size-3.5" aria-hidden />
                          {n}
                        </span>
                      )}
                      {it.is_error && <ErrorBadge />}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <PhotoOverview
        photos={photos.data ?? []}
        onOpen={(p) => open(list.find((i) => i.id === p.item))}
        hasItems={list.length > 0}
      />

      {editing && (
        <ItemDialog
          key={editing.item?.id ?? "neu"}
          release={release}
          item={editing.item}
          no={editing.no}
          photos={editing.item ? (photosByItem.get(editing.item.id) ?? []) : []}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

/** Alle Fotos aller Exemplare. Ein Klick öffnet das Exemplar. */
function PhotoOverview({
  photos,
  onOpen,
  hasItems,
}: {
  photos: PhotoRecord[];
  onOpen: (p: PhotoRecord) => void;
  hasItems: boolean;
}) {
  const token = useFileToken();
  return (
    <Section title={`Fotos${photos.length ? ` (${photos.length})` : ""}`}>
      {photos.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {hasItems ? "Fotos werden im Exemplar hochgeladen." : "Fotos gehören zu einem Exemplar."}
        </p>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          {photos.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onOpen(p)}
              title={labelOf(PHOTO_ROLES, p.role) || "Foto"}
              className="aspect-square bg-muted outline-none hover:opacity-80 focus-visible:ring-1 focus-visible:ring-ring"
            >
              {token && (
                <img
                  src={pb.files.getURL(p, p.file, { token, thumb: "160x160" })}
                  alt={labelOf(PHOTO_ROLES, p.role) || "Foto"}
                  className="h-full w-full object-cover"
                  loading="lazy"
                />
              )}
            </button>
          ))}
        </div>
      )}
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Dialog
// ---------------------------------------------------------------------------

/** Neues Foto bis zum Speichern */
interface StagedPhoto {
  key: string;
  file: File;
  role: string;
  url: string;
}

// Schlüssel für neue Fotos. Kein crypto.randomUUID(): Das gibt es nur über
// HTTPS oder localhost, die Dev-App läuft im LAN über HTTP.
let stagedSeq = 0;

const ERROR_ON = { error: "aria-pressed:bg-error aria-pressed:text-background" };

function ItemDialog({
  release,
  item,
  no,
  photos,
  onClose,
}: {
  release: ReleaseRecord;
  item?: ItemRecord;
  no: number;
  photos: PhotoRecord[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const isNew = !item;
  const form = useForm<ItemValues>({ resolver: zodResolver(itemSchema), defaultValues: toItemValues(item) });
  const { control } = form;
  const [packaging, isError] = useWatch({ control, name: ["packaging", "is_error"] });

  // Foto-Änderungen werden erst mit „Speichern“ übernommen
  const [added, setAdded] = useState<StagedPhoto[]>([]);
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const [roles, setRoles] = useState<Record<string, string>>({});
  const photosDirty = added.length > 0 || removed.size > 0 || Object.keys(roles).length > 0;
  const dirty = form.formState.isDirty || photosDirty;

  const [confirmClose, setConfirmClose] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Vorschau-URLs der neuen Fotos beim Schließen freigeben
  const addedRef = useRef(added);
  addedRef.current = added;
  useEffect(() => () => addedRef.current.forEach((p) => URL.revokeObjectURL(p.url)), []);

  function invalidate() {
    queryClient.invalidateQueries({ queryKey: ["items", release.id] });
    queryClient.invalidateQueries({ queryKey: ["usage"] });
    queryClient.invalidateQueries({ queryKey: ["releases"] });
  }

  const save = useMutation({
    mutationFn: async (v: ItemValues) => {
      const col = pb.collection("items");
      const data = toItemPayload(v, release.id);
      const rec = isNew ? await col.create<ItemRecord>(data) : await col.update<ItemRecord>(item.id, data);

      // Fotos: entfernen, Rollen ändern, neue hochladen. Fehler sammeln,
      // das Exemplar selbst ist dann schon gespeichert.
      const failed: string[] = [];
      const photoCol = pb.collection("item_photos");
      for (const id of removed) {
        await photoCol.delete(id).catch(() => failed.push("Löschen"));
      }
      for (const [id, role] of Object.entries(roles)) {
        if (!removed.has(id)) await photoCol.update(id, { role }).catch(() => failed.push("Rolle"));
      }
      let sort = photos.reduce((m, p) => Math.max(m, p.sort || 0), 0);
      for (const p of added) {
        const fd = new FormData();
        fd.append("item", rec.id);
        fd.append("role", p.role);
        fd.append("sort", String(++sort));
        fd.append("file", p.file);
        await photoCol.create(fd).catch(() => failed.push(p.file.name));
      }
      return { rec, failed };
    },
    onSuccess: ({ failed }) => {
      invalidate();
      // Titelfoto kann sich geändert haben → Karte neu zeichnen
      if (photosDirty) void refreshCard(queryClient, release.id);
      if (failed.length) toast.warning(`Exemplar gespeichert, Fotos teilweise fehlgeschlagen: ${failed.join(", ")}`);
      else toast.success(isNew ? "Exemplar angelegt." : "Exemplar gespeichert.");
      onClose();
    },
    onError: (err) => {
      const fields = err instanceof ClientResponseError ? (err.response?.data ?? {}) : {};
      let shown = false;
      for (const [name, e] of Object.entries(fields as Record<string, { message?: string }>)) {
        if (name in form.getValues()) {
          form.setError(name as keyof ItemValues, { message: e.message ?? "Ungültig." });
          shown = true;
        }
      }
      toast.error(shown ? "Bitte die markierten Felder prüfen." : err instanceof Error ? err.message : "Speichern fehlgeschlagen.");
    },
  });

  const remove = useMutation({
    mutationFn: () => pb.collection("items").delete(item!.id),
    onSuccess: () => {
      invalidate();
      // Mit dem Exemplar gehen seine Fotos, evtl. das Titelfoto der Karte
      if (photos.length) void refreshCard(queryClient, release.id);
      toast.success("Exemplar gelöscht.");
      onClose();
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Löschen fehlgeschlagen."),
  });

  function requestClose() {
    if (dirty && !save.isPending) setConfirmClose(true);
    else onClose();
  }

  function addFiles(files: FileList) {
    const next: StagedPhoto[] = [];
    let count = photos.length - removed.size + added.length;
    for (const file of Array.from(files)) {
      if (!PHOTO_TYPES.includes(file.type)) {
        toast.error(`${file.name}: nur JPEG, PNG, WebP, HEIC oder AVIF.`);
        continue;
      }
      if (file.size > PHOTO_MAX) {
        toast.error(`${file.name}: höchstens 25 MB.`);
        continue;
      }
      // Erstes Foto = Vorderseite, beim Error-Exemplar danach Error-Detail
      const role = count === 0 ? "front" : isError ? "error" : "detail";
      next.push({ key: `neu-${++stagedSeq}`, file, role, url: URL.createObjectURL(file) });
      count++;
    }
    setAdded((a) => [...a, ...next]);
  }

  return (
    <>
      <Dialog open onOpenChange={(open) => !open && requestClose()}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] gap-0 overflow-y-auto border bg-card p-0 text-sm ring-0 sm:max-w-[760px]">
          <DialogHeader className="sticky top-0 z-10 border-b bg-card px-5 pt-5 pb-4">
            <DialogTitle className="text-lg font-semibold">
              {isNew ? "Exemplar anlegen" : `Exemplar ${no} bearbeiten`}
            </DialogTitle>
            <DialogDescription className="text-[13px]">{release.name}</DialogDescription>
          </DialogHeader>

          <form
            id="item-form"
            noValidate
            onSubmit={(e) => {
              // nicht an ein umgebendes Formular weiterreichen (React-Events laufen durch Portale)
              e.stopPropagation();
              return form.handleSubmit((v) => save.mutate(v))(e);
            }}
            className="flex flex-col gap-6 p-5"
          >
            <FieldGrid>
              <SegmentField control={control} name="packaging" label="Verpackung" wide choices={PACKAGING} />
              {packaging !== "loose" && (
                <ChoiceField control={control} name="card_condition" label="Zustand Karte" choices={CONDITIONS} />
              )}
              <ChoiceField control={control} name="car_condition" label="Zustand Auto" choices={CONDITIONS} />
              <RelationField control={control} name="location" label="Lagerort" collection="storage_locations" />
            </FieldGrid>

            <div className={cn("flex flex-col gap-3.5 border p-4", isError && "border-error/60")}>
              <SegmentField
                control={control}
                name="is_error"
                label="Error"
                wide
                choices={[
                  { value: "no", label: "Kein Error" },
                  { value: "error", label: "Error-Exemplar" },
                ]}
                onClass={ERROR_ON}
                // is_error ist ein Boolean, der Umschalter arbeitet mit Texten
                toField={(v) => (v ? "error" : "no")}
                fromField={(v) => v === "error"}
              />
              {isError && (
                <>
                  <ErrorTypesField control={control} />
                  <TextAreaField control={control} name="error_note" label="Error-Beschreibung" wide rows={2} />
                </>
              )}
            </div>

            <FieldGrid>
              <TextField control={control} name="purchase_date" label="Kaufdatum" mono type="date" />
              <TextField control={control} name="price" label="Preis (€)" mono placeholder="z. B. 1,49" />
              <TextField control={control} name="source" label="Bezugsquelle" placeholder="z. B. Müller, Börse" />
              <TextField control={control} name="serial_no" label="Seriennummer" mono placeholder="z. B. 0200 of 4500" />
              <TextAreaField control={control} name="note" label="Notiz" wide rows={2} />
            </FieldGrid>

            <PhotoEditor
              photos={photos}
              added={added}
              removed={removed}
              roles={roles}
              onAdd={addFiles}
              onRemoveExisting={(id) => setRemoved((s) => new Set(s).add(id))}
              onRemoveAdded={(key) =>
                setAdded((a) => {
                  const p = a.find((x) => x.key === key);
                  if (p) URL.revokeObjectURL(p.url);
                  return a.filter((x) => x.key !== key);
                })
              }
              onRoleExisting={(id, role) => setRoles((r) => ({ ...r, [id]: role }))}
              onRoleAdded={(key, role) => setAdded((a) => a.map((x) => (x.key === key ? { ...x, role } : x)))}
            />
          </form>

          <div className="sticky bottom-0 flex flex-wrap items-center gap-2.5 border-t bg-card px-5 py-4">
            {!isNew && (
              <Button
                type="button"
                variant="ghost"
                size="lg"
                className="text-destructive hover:text-destructive"
                disabled={remove.isPending}
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 aria-hidden />
                Löschen
              </Button>
            )}
            <div className="ml-auto flex gap-2.5">
              <Button type="button" variant="outline" size="lg" onClick={requestClose}>
                Abbrechen
              </Button>
              <Button type="submit" form="item-form" size="lg" className="font-semibold" disabled={save.isPending}>
                {save.isPending ? "Speichert …" : isNew ? "Anlegen" : "Speichern"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmClose} onOpenChange={setConfirmClose}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Änderungen verwerfen?</AlertDialogTitle>
            <AlertDialogDescription>Das Exemplar hat ungespeicherte Änderungen.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Weiter bearbeiten</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={onClose}>
              Verwerfen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Exemplar {no} löschen?</AlertDialogTitle>
            <AlertDialogDescription>
              Das Exemplar wird endgültig gelöscht{photos.length ? `, samt ${photos.length} ${photos.length === 1 ? "Foto" : "Fotos"}` : ""}.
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
    </>
  );
}

/** Mehrfachauswahl der Error-Typen als Liste zum Abhaken */
function ErrorTypesField({ control }: { control: Control<ItemValues> }) {
  const { data: types, isLoading } = useOptions("error_types");
  return (
    <Controller
      control={control}
      name="error_types"
      render={({ field }) => (
        <FieldShell label="Error-Typen" wide>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Lädt …</p>
          ) : !types?.length ? (
            <p className="text-sm text-muted-foreground">Noch keine Error-Typen angelegt (Stammdaten → Error-Typen).</p>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-x-4">
              {types.map((t) => {
                const checked = field.value.includes(t.id);
                return (
                  <label key={t.id} className="flex min-h-10 cursor-pointer items-center gap-2.5 text-sm">
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(c) =>
                        field.onChange(c ? [...field.value, t.id] : field.value.filter((x) => x !== t.id))
                      }
                      className="size-[18px]"
                    />
                    {t.label}
                  </label>
                );
              })}
            </div>
          )}
        </FieldShell>
      )}
    />
  );
}

function PhotoEditor({
  photos,
  added,
  removed,
  roles,
  onAdd,
  onRemoveExisting,
  onRemoveAdded,
  onRoleExisting,
  onRoleAdded,
}: {
  photos: PhotoRecord[];
  added: StagedPhoto[];
  removed: Set<string>;
  roles: Record<string, string>;
  onAdd: (files: FileList) => void;
  onRemoveExisting: (id: string) => void;
  onRemoveAdded: (key: string) => void;
  onRoleExisting: (id: string, role: string) => void;
  onRoleAdded: (key: string, role: string) => void;
}) {
  const token = useFileToken();
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const shown = photos.filter((p) => !removed.has(p.id));

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <span className="label-caps text-muted-foreground">Fotos</span>
        {(added.length > 0 || removed.size > 0) && (
          <span className="text-xs text-primary">Wird beim Speichern übernommen.</span>
        )}
      </div>
      <div
        className={cn("grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3", over && "outline outline-primary")}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (e.dataTransfer.files.length) onAdd(e.dataTransfer.files);
        }}
      >
        {shown.map((p) => (
          <PhotoTile
            key={p.id}
            src={token ? pb.files.getURL(p, p.file, { token, thumb: "480x0" }) : ""}
            href={token ? pb.files.getURL(p, p.file, { token }) : undefined}
            role={roles[p.id] ?? p.role}
            onRole={(r) => onRoleExisting(p.id, r)}
            onRemove={() => onRemoveExisting(p.id)}
          />
        ))}
        {added.map((p) => (
          <PhotoTile
            key={p.key}
            src={p.url}
            role={p.role}
            isNew
            onRole={(r) => onRoleAdded(p.key, r)}
            onRemove={() => onRemoveAdded(p.key)}
          />
        ))}
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="flex aspect-square flex-col items-center justify-center gap-2 border border-dashed p-3 text-center text-[13px] text-muted-foreground hover:text-foreground"
        >
          <ImagePlus className="size-5" aria-hidden />
          Fotos hinzufügen
          <span className="text-xs">oder hierher ziehen</span>
        </button>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={PHOTO_TYPES.join(",")}
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) onAdd(e.target.files);
          e.target.value = "";
        }}
      />
      <span className="text-xs text-muted-foreground">JPEG, PNG, WebP, HEIC oder AVIF, max. 25 MB je Foto.</span>
    </div>
  );
}

function PhotoTile({
  src,
  href,
  role,
  isNew,
  onRole,
  onRemove,
}: {
  src: string;
  href?: string;
  role: string;
  isNew?: boolean;
  onRole: (role: string) => void;
  onRemove: () => void;
}) {
  const label = labelOf(PHOTO_ROLES, role) || "Foto";
  const img = src ? <img src={src} alt={label} className="h-full w-full object-cover" /> : null;
  return (
    <div className="flex flex-col gap-1.5">
      <div className={cn("relative aspect-square bg-muted", isNew && "outline outline-primary/60")}>
        {href ? (
          <a href={href} target="_blank" rel="noreferrer" title="In voller Größe öffnen" className="block h-full w-full">
            {img}
          </a>
        ) : (
          img
        )}
        <Button
          type="button"
          variant="secondary"
          size="icon-sm"
          onClick={onRemove}
          aria-label={`${label} entfernen`}
          className="absolute top-1.5 right-1.5 bg-background/80"
        >
          <X aria-hidden />
        </Button>
        {isNew && (
          <span className="label-caps absolute bottom-1.5 left-1.5 bg-primary px-1.5 text-[10px] text-primary-foreground">
            Neu
          </span>
        )}
      </div>
      <Select items={PHOTO_ROLES} value={role} onValueChange={(v) => v && onRole(v as string)}>
        <SelectTrigger aria-label="Rolle des Fotos" className="h-9 w-full bg-background text-[13px] dark:bg-background">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {PHOTO_ROLES.map((r) => (
            <SelectItem key={r.value} value={r.value} className="text-sm">
              {r.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
