// Bausteine des Release-Editors im Stil von Design B: nummerierte Abschnitte,
// Beschriftung in label-caps, Eingaben 44 px hoch auf dem Grund.

import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Controller, type Control, type FieldPath, type FieldValues } from "react-hook-form";
import { Plus } from "lucide-react";
import { AREAS, type MasterRecord } from "@/lib/masterdata";
import type { Choice } from "@/lib/releases";
import { RelationCombobox, useOptions } from "@/components/RelationCombobox";
import { LogoTile } from "@/components/LogoTile";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";

export const INPUT = "h-11 bg-background dark:bg-background";

/** Abschnitt mit Nummer im Akzent: „01 Identifikation“ */
export function Section({
  no,
  title,
  hint,
  action,
  children,
}: {
  no?: string;
  title: string;
  hint?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="border bg-card p-5">
      <div className={cn("flex items-center justify-between gap-3", hint ? "mb-1.5" : "mb-4")}>
        <h2 className="label-caps font-medium tracking-[0.1em] text-muted-foreground">
          {no && <span className="text-primary">{no}</span>} {title}
        </h2>
        {action}
      </div>
      {hint && <p className="mb-4 text-[13px] text-muted-foreground">{hint}</p>}
      {children}
    </section>
  );
}

/** Raster der Felder. min = Mindestbreite einer Spalte. */
export function FieldGrid({ min = 180, children }: { min?: number; children: ReactNode }) {
  return (
    <div className="grid gap-3.5" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${min}px, 1fr))` }}>
      {children}
    </div>
  );
}

/** Beschriftung, Eingabe und Fehlermeldung */
export function FieldShell({
  id,
  label,
  required,
  wide,
  error,
  hint,
  className,
  children,
}: {
  id?: string;
  label: string;
  required?: boolean;
  wide?: boolean;
  error?: { message?: string };
  hint?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Field data-invalid={!!error || undefined} className={cn("min-w-0 gap-1.5", wide && "col-span-full", className)}>
      <FieldLabel htmlFor={id} className="label-caps text-muted-foreground">
        {label}
        {required && <span aria-hidden> *</span>}
      </FieldLabel>
      {children}
      {hint && !error && <p className="text-xs text-muted-foreground">{hint}</p>}
      <FieldError errors={[error]} />
    </Field>
  );
}

type Props<T extends FieldValues> = {
  control: Control<T>;
  name: FieldPath<T>;
  label: string;
  required?: boolean;
  wide?: boolean;
  hint?: ReactNode;
};

export function TextField<T extends FieldValues>({
  control,
  name,
  label,
  required,
  wide,
  hint,
  mono,
  numeric,
  placeholder,
  autoFocus,
  upper,
  type,
}: Props<T> & {
  mono?: boolean;
  numeric?: boolean;
  placeholder?: string;
  autoFocus?: boolean;
  upper?: boolean;
  type?: "text" | "date";
}) {
  const id = `f-${name}`;
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <FieldShell id={id} label={label} required={required} wide={wide} error={fieldState.error} hint={hint}>
          <Input
            id={id}
            {...field}
            type={type}
            inputMode={numeric ? "numeric" : undefined}
            placeholder={placeholder}
            autoFocus={autoFocus}
            autoComplete="off"
            aria-invalid={fieldState.invalid || undefined}
            className={cn(INPUT, mono && "font-mono", upper && "uppercase placeholder:normal-case")}
          />
        </FieldShell>
      )}
    />
  );
}

export function TextAreaField<T extends FieldValues>({
  control,
  name,
  label,
  wide,
  hint,
  rows = 3,
}: Props<T> & { rows?: number }) {
  const id = `f-${name}`;
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <FieldShell id={id} label={label} wide={wide} error={fieldState.error} hint={hint}>
          <Textarea
            id={id}
            {...field}
            rows={rows}
            aria-invalid={fieldState.invalid || undefined}
            className="bg-background dark:bg-background"
          />
        </FieldShell>
      )}
    />
  );
}

/** Zwei Zahlen mit Schrägstrich, z. B. Kollektionsnr. 58 / 250 */
export function NumberPairField<T extends FieldValues>({
  control,
  name,
  total,
  label,
  wide,
}: Props<T> & { total: FieldPath<T> }) {
  const id = `f-${name}`;
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Controller
          control={control}
          name={total}
          render={({ field: totalField, fieldState: totalState }) => (
            <FieldShell id={id} label={label} wide={wide} error={fieldState.error ?? totalState.error}>
              <div className="flex items-center gap-2">
                <Input
                  id={id}
                  {...field}
                  inputMode="numeric"
                  autoComplete="off"
                  aria-invalid={fieldState.invalid || undefined}
                  className={cn(INPUT, "min-w-0 font-mono")}
                />
                <span className="font-mono text-muted-foreground" aria-hidden>
                  /
                </span>
                <Input
                  {...totalField}
                  inputMode="numeric"
                  autoComplete="off"
                  aria-label={`${label}: von insgesamt`}
                  placeholder="?"
                  aria-invalid={totalState.invalid || undefined}
                  className={cn(INPUT, "min-w-0 font-mono")}
                />
              </div>
            </FieldShell>
          )}
        />
      )}
    />
  );
}

/** Auswahl aus festen Werten. Optional mit „Keine Angabe“. */
export function ChoiceField<T extends FieldValues>({
  control,
  name,
  label,
  required,
  wide,
  hint,
  choices,
}: Props<T> & { choices: Choice[] }) {
  const id = `f-${name}`;
  const items = required ? choices : [{ value: null, label: "Keine Angabe" }, ...choices];
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <FieldShell id={id} label={label} required={required} wide={wide} error={fieldState.error} hint={hint}>
          <Select
            items={items}
            value={field.value || null}
            onValueChange={(v) => field.onChange((v as string | null) ?? "")}
          >
            <SelectTrigger
              id={id}
              aria-invalid={fieldState.invalid || undefined}
              className={cn(INPUT, "w-full text-sm")}
            >
              <SelectValue placeholder="Keine Angabe" />
            </SelectTrigger>
            <SelectContent>
              {items.map((c) => (
                <SelectItem key={c.value ?? ""} value={c.value} className="text-sm">
                  {c.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FieldShell>
      )}
    />
  );
}

/**
 * Umschalter für eine Pflichtauswahl mit wenigen Werten (Status, Verpackung).
 * Abwählen ist nicht möglich. onClass färbt die gewählte Stufe.
 */
export function SegmentField<T extends FieldValues>({
  control,
  name,
  label,
  wide,
  choices,
  onClass,
  hintFor,
  toField = (v) => String(v),
  fromField = (v) => v,
}: Omit<Props<T>, "required" | "hint"> & {
  choices: Choice[];
  onClass?: Record<string, string>;
  hintFor?: (value: string) => string | undefined;
  /** Feldwert → Wert des Umschalters (z. B. Boolean → "error"/"no") */
  toField?: (v: unknown) => string;
  /** Wert des Umschalters → Feldwert */
  fromField?: (v: string) => unknown;
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <FieldShell label={label} required wide={wide} error={fieldState.error} hint={hintFor?.(toField(field.value))}>
          <ToggleGroup
            aria-label={label}
            spacing={0}
            variant="outline"
            value={[toField(field.value)]}
            onValueChange={(v) => v[0] && field.onChange(fromField(v[0]))}
            className="w-full"
          >
            {choices.map((c) => (
              <ToggleGroupItem
                key={c.value}
                value={c.value}
                className={cn(
                  "h-11 flex-1 px-2 text-[13px] text-muted-foreground aria-pressed:font-semibold",
                  onClass?.[c.value] ?? "aria-pressed:bg-muted aria-pressed:text-foreground",
                )}
              >
                {c.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </FieldShell>
      )}
    />
  );
}

export function CheckField<T extends FieldValues>({ control, name, label }: Omit<Props<T>, "required" | "wide">) {
  const id = `f-${name}`;
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <label htmlFor={id} className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm">
          <Checkbox
            id={id}
            checked={!!field.value}
            onCheckedChange={(c) => field.onChange(c)}
            className="size-[18px]"
          />
          {label}
        </label>
      )}
    />
  );
}

/** Verknüpfung zu Stammdaten ohne Logo (Lackart, Radtyp, Kartenvorlage …) */
export function RelationField<T extends FieldValues>({
  control,
  name,
  label,
  required,
  wide,
  hint,
  collection,
  filter,
  placeholder,
  emptyText,
  onPick,
}: Props<T> & {
  collection: string;
  filter?: (r: MasterRecord) => boolean;
  placeholder?: string;
  emptyText?: string;
  /** statt field.onChange, z. B. um abhängige Felder mitzusetzen */
  onPick?: (id: string) => void;
}) {
  const id = `f-${name}`;
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <FieldShell id={id} label={label} required={required} wide={wide} error={fieldState.error} hint={hint}>
          <RelationCombobox
            id={id}
            collection={collection}
            value={field.value}
            onChange={onPick ?? field.onChange}
            required={required}
            invalid={fieldState.invalid}
            filter={filter}
            placeholder={placeholder}
            emptyText={emptyText}
          />
        </FieldShell>
      )}
    />
  );
}

/**
 * Einordnung mit Logo-Kachel: Kategorie, Serie, Unterserie, Lizenzgeber, Marke.
 * Die Kachel führt zum Eintrag in den Stammdaten, wo das Logo gepflegt wird.
 */
export function ClassificationField<T extends FieldValues>({
  control,
  name,
  label,
  collection,
  filter,
  emptyText,
  onPick,
}: Omit<Props<T>, "required" | "wide"> & {
  collection: string;
  filter?: (r: MasterRecord) => boolean;
  emptyText?: string;
  onPick?: (id: string) => void;
}) {
  const id = `f-${name}`;
  const area = AREAS.find((a) => a.collection === collection)!;
  const { data: options } = useOptions(collection);
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => {
        const rec = options?.find((o) => o.id === field.value)?.record;
        return (
          <FieldShell id={id} label={label} error={fieldState.error}>
            <div className="flex gap-2">
              {rec ? (
                <Link
                  to="/stammdaten/$area"
                  params={{ area: area.slug }}
                  search={{ id: rec.id }}
                  title={`${area.singular} „${String(rec.name)}“ in den Stammdaten öffnen`}
                  className="shrink-0 outline-none hover:opacity-80 focus-visible:ring-1 focus-visible:ring-ring"
                >
                  <LogoTile record={rec} className="h-11 w-[88px]" />
                </Link>
              ) : (
                <Link
                  to="/stammdaten/$area"
                  params={{ area: area.slug }}
                  search={{ id: "neu" }}
                  title={`${area.singular} in den Stammdaten anlegen`}
                  aria-label={`${area.singular} anlegen`}
                  className="flex h-11 w-[88px] shrink-0 items-center justify-center gap-1 border border-dashed text-xs text-muted-foreground hover:text-foreground"
                >
                  <Plus className="size-4" aria-hidden />
                  Neu
                </Link>
              )}
              <div className="min-w-0 flex-1">
                <RelationCombobox
                  id={id}
                  collection={collection}
                  value={field.value}
                  onChange={onPick ?? field.onChange}
                  invalid={fieldState.invalid}
                  filter={filter}
                  emptyText={emptyText}
                />
              </div>
            </div>
          </FieldShell>
        );
      }}
    />
  );
}
