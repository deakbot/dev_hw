import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Check, ChevronDown, SlidersHorizontal, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useOptions, type Option } from "@/components/RelationCombobox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CARD_TYPES, PACK_TYPES, STATUS_CHOICES, type Choice } from "@/lib/releases";
import { formatDate } from "@/lib/items";
import { statusList, type CollectionSearch, type FilterKey } from "@/lib/collection";
import type { Status } from "@/lib/pb";

type Patch = Partial<Record<keyof CollectionSearch, unknown>>;
type OnChange = (patch: Patch) => void;

// ---------------------------------------------------------------------------
// Beschreibung der Filter
// ---------------------------------------------------------------------------

/** Verknüpfte Stammdaten mit Eltern (Serie → Kategorie usw.) */
interface RelationDef {
  kind: "relation";
  key: FilterKey;
  label: string;
  collection: string;
  /** Elternfilter und das Feld im Datensatz, das darauf zeigt */
  parent?: { key: FilterKey; field: string };
}
interface ChoiceDef {
  kind: "choice";
  key: FilterKey;
  label: string;
  choices: Choice[];
}
interface RangeDef {
  kind: "range";
  label: string;
  from: FilterKey;
  to: FilterKey;
  type: "year" | "price" | "date";
}
interface TextDef {
  kind: "text";
  key: FilterKey;
  label: string;
  placeholder: string;
}
interface StatusDef {
  kind: "status";
  label: string;
}
type Def = RelationDef | ChoiceDef | RangeDef | TextDef | StatusDef;

const YES_NO: Choice[] = [
  { value: "ja", label: "Ja" },
  { value: "nein", label: "Nein" },
];

const MAIN: Def[] = [
  { kind: "relation", key: "kat", label: "Kategorie", collection: "categories" },
  { kind: "relation", key: "serie", label: "Serie", collection: "series", parent: { key: "kat", field: "category" } },
  { kind: "range", label: "Jahr", from: "von", to: "bis", type: "year" },
  { kind: "status", label: "Status" },
  { kind: "relation", key: "lizenz", label: "Lizenzgeber", collection: "licensors" },
  {
    kind: "choice",
    key: "exemplare",
    label: "Exemplare",
    choices: [
      { value: "ohne", label: "Keine" },
      { value: "eins", label: "Genau eins" },
      { value: "mehrere", label: "Duplikate (mehr als eins)" },
    ],
  },
  { kind: "choice", key: "error", label: "Error", choices: YES_NO },
  { kind: "relation", key: "ort", label: "Lagerort", collection: "storage_locations" },
];

const MORE: Def[] = [
  { kind: "relation", key: "userie", label: "Unterserie", collection: "subseries", parent: { key: "serie", field: "series" } },
  { kind: "relation", key: "marke", label: "Marke", collection: "brands", parent: { key: "lizenz", field: "licensor" } },
  { kind: "choice", key: "packung", label: "Packungstyp", choices: PACK_TYPES },
  { kind: "choice", key: "karte", label: "Kartentyp", choices: CARD_TYPES },
  { kind: "relation", key: "lack", label: "Lackart", collection: "paint_types" },
  { kind: "relation", key: "rad", label: "Radtyp", collection: "wheel_types" },
  { kind: "choice", key: "rr", label: "Real Riders", choices: YES_NO },
  { kind: "text", key: "land", label: "Land", placeholder: "z. B. Malaysia" },
  {
    kind: "choice",
    key: "verpackung",
    label: "Verpackung",
    choices: [
      { value: "verpackt", label: "Verpackt (original oder geöffnet)" },
      { value: "lose", label: "Lose" },
    ],
  },
  { kind: "relation", key: "errortyp", label: "Error-Typ", collection: "error_types" },
  {
    kind: "choice",
    key: "foto",
    label: "Foto",
    choices: [
      { value: "mit", label: "Mit Foto" },
      { value: "ohne", label: "Ohne Foto" },
    ],
  },
  { kind: "range", label: "Kaufdatum", from: "kauf_von", to: "kauf_bis", type: "date" },
  { kind: "range", label: "Preis", from: "preis_von", to: "preis_bis", type: "price" },
];

/** Kinder, die beim Wechsel des Elternfilters geprüft werden */
const CHILDREN: Partial<Record<FilterKey, { key: FilterKey; collection: string; field: string }[]>> = {
  kat: [{ key: "serie", collection: "series", field: "category" }],
  serie: [{ key: "userie", collection: "subseries", field: "series" }],
  lizenz: [{ key: "marke", collection: "brands", field: "licensor" }],
};

const keysOf = (d: Def): FilterKey[] =>
  d.kind === "range" ? [d.from, d.to] : d.kind === "status" ? ["status"] : [d.key];

const isActive = (s: CollectionSearch, d: Def) => keysOf(d).some((k) => s[k] !== undefined);

// ---------------------------------------------------------------------------
// Leiste
// ---------------------------------------------------------------------------

export function FilterBar({ search, onChange }: { search: CollectionSearch; onChange: OnChange }) {
  const moreActive = MORE.filter((d) => isActive(search, d)).length;
  const [showMore, setShowMore] = useState(moreActive > 0);
  const anyActive = [...MAIN, ...MORE].some((d) => isActive(search, d));

  // Beim Wechsel eines Elternfilters unpassende Kinder leeren
  const series = useOptions("series").data;
  const subseries = useOptions("subseries").data;
  const brands = useOptions("brands").data;
  const lists: Record<string, Option[] | undefined> = { series, subseries, brands };

  function change(patch: Patch) {
    const next = { ...search, ...patch } as CollectionSearch;
    const out: Patch = { ...patch };
    // mehrstufig: Kategorie → Serie → Unterserie
    for (const parent of ["kat", "serie", "lizenz"] as FilterKey[]) {
      if (!(parent in out)) continue;
      for (const c of CHILDREN[parent] ?? []) {
        const child = next[c.key] as string | undefined;
        const rec = lists[c.collection]?.find((o) => o.id === child)?.record;
        if (child && next[parent] && rec && rec[c.field] !== next[parent]) {
          out[c.key] = undefined;
          (next as Record<string, unknown>)[c.key] = undefined;
          if (c.key === "serie") {
            out.userie = undefined;
            next.userie = undefined;
          }
        }
      }
    }
    onChange(out);
  }

  function resetAll() {
    const patch: Patch = {};
    for (const d of [...MAIN, ...MORE]) for (const k of keysOf(d)) patch[k] = undefined;
    onChange(patch);
  }

  return (
    <div className="mb-6 flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {MAIN.map((d) => (
          <Chip key={keysOf(d).join()} def={d} search={search} onChange={change} />
        ))}
        <Button
          variant="ghost"
          className="h-9 text-[13px] text-muted-foreground"
          aria-expanded={showMore}
          onClick={() => setShowMore((v) => !v)}
        >
          <SlidersHorizontal aria-hidden />
          {showMore ? "Weniger Filter" : "Weitere Filter"}
          {moreActive > 0 && <span className="font-mono text-primary">{moreActive}</span>}
        </Button>
        {anyActive && (
          <Button variant="ghost" className="h-9 text-[13px] text-muted-foreground" onClick={resetAll}>
            <X aria-hidden />
            Zurücksetzen
          </Button>
        )}
      </div>
      {showMore && (
        <div className="flex flex-wrap items-center gap-2">
          {MORE.map((d) => (
            <Chip key={keysOf(d).join()} def={d} search={search} onChange={change} />
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Chip: Beschriftung + Wert, öffnet die Auswahl. Aktiv mit Entfernen-Knopf.
// ---------------------------------------------------------------------------

function Chip({ def, search, onChange }: { def: Def; search: CollectionSearch; onChange: OnChange }) {
  const [open, setOpen] = useState(false);
  const active = isActive(search, def);
  const close = () => setOpen(false);
  const clear = () => onChange(Object.fromEntries(keysOf(def).map((k) => [k, undefined])));

  return (
    <div className={cn("flex border bg-card", active && "border-primary/60")}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          className="flex min-h-9 items-center gap-1.5 px-3 text-[13px] outline-none hover:bg-muted focus-visible:ring-1 focus-visible:ring-ring aria-expanded:bg-muted"
        >
          <span className="label-caps text-muted-foreground">{def.label}</span>
          <span className={cn("max-w-56 truncate", active ? "text-foreground" : "text-muted-foreground")}>
            <ChipValue def={def} search={search} />
          </span>
          <ChevronDown className="size-3.5 text-muted-foreground" aria-hidden />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-72 gap-2 p-2 text-sm">
          <ChipPanel def={def} search={search} onChange={onChange} close={close} />
        </PopoverContent>
      </Popover>
      {active && (
        <button
          type="button"
          onClick={clear}
          aria-label={`Filter ${def.label} entfernen`}
          className="flex w-8 items-center justify-center border-l text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
        >
          <X className="size-3.5" aria-hidden />
        </button>
      )}
    </div>
  );
}

function ChipValue({ def, search }: { def: Def; search: CollectionSearch }): ReactNode {
  switch (def.kind) {
    case "relation":
      return <RelationValue def={def} id={search[def.key] as string | undefined} />;
    case "choice": {
      const v = search[def.key] as string | undefined;
      return v ? (def.choices.find((c) => c.value === v)?.label ?? v) : "Alle";
    }
    case "text":
      return (search[def.key] as string | undefined) ?? "Alle";
    case "status": {
      const list = statusList(search);
      return list.length ? list.map((s) => STATUS_CHOICES.find((c) => c.value === s)?.label).join(", ") : "Alle";
    }
    case "range": {
      const a = search[def.from] as number | string | undefined;
      const b = search[def.to] as number | string | undefined;
      const fmt = (v: number | string) =>
        def.type === "date" ? formatDate(String(v)) : def.type === "price" ? `${String(v).replace(".", ",")} €` : String(v);
      if (a !== undefined && b !== undefined) return a === b ? fmt(a) : `${fmt(a)} – ${fmt(b)}`;
      if (a !== undefined) return `ab ${fmt(a)}`;
      if (b !== undefined) return `bis ${fmt(b)}`;
      return "Alle";
    }
  }
}

function RelationValue({ def, id }: { def: RelationDef; id?: string }) {
  const { data } = useOptions(def.collection);
  if (!id) return "Alle";
  return data?.find((o) => o.id === id)?.label ?? "…";
}

function ChipPanel({
  def,
  search,
  onChange,
  close,
}: {
  def: Def;
  search: CollectionSearch;
  onChange: OnChange;
  close: () => void;
}) {
  switch (def.kind) {
    case "relation":
      return <RelationPanel def={def} search={search} onChange={onChange} close={close} />;
    case "choice":
      return (
        <OptionList>
          {[{ value: "", label: "Alle" }, ...def.choices].map((c) => (
            <OptionButton
              key={c.value}
              selected={(search[def.key] ?? "") === c.value}
              onClick={() => {
                onChange({ [def.key]: c.value || undefined });
                close();
              }}
            >
              {c.label}
            </OptionButton>
          ))}
        </OptionList>
      );
    case "status":
      return <StatusPanel search={search} onChange={onChange} />;
    case "text":
      return <TextPanel def={def} search={search} onChange={onChange} close={close} />;
    case "range":
      return <RangePanel def={def} search={search} onChange={onChange} close={close} />;
  }
}

// ---------------------------------------------------------------------------
// Auswahllisten
// ---------------------------------------------------------------------------

function OptionList({ children }: { children: ReactNode }) {
  return <div className="flex max-h-72 flex-col overflow-y-auto overscroll-contain">{children}</div>;
}

function OptionButton({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className="flex min-h-9 w-full items-center gap-2 px-2 text-left text-[13px] outline-none hover:bg-background focus-visible:bg-background focus-visible:ring-1 focus-visible:ring-ring"
    >
      <Check className={cn("size-4 shrink-0 text-primary", !selected && "invisible")} aria-hidden />
      <span className="min-w-0 break-words">{children}</span>
    </button>
  );
}

function RelationPanel({
  def,
  search,
  onChange,
  close,
}: {
  def: RelationDef;
  search: CollectionSearch;
  onChange: OnChange;
  close: () => void;
}) {
  const { data = [], isLoading } = useOptions(def.collection);
  const [text, setText] = useState("");
  const value = search[def.key] as string | undefined;
  const parentId = def.parent ? (search[def.parent.key] as string | undefined) : undefined;

  const shown = useMemo(() => {
    const t = text.trim().toLowerCase();
    return data.filter(
      (o) =>
        (!parentId || !def.parent || o.record[def.parent.field] === parentId || o.id === value) &&
        (!t || o.label.toLowerCase().includes(t)),
    );
  }, [data, text, parentId, def.parent, value]);

  // Serie wählt die Kategorie mit, Unterserie die Serie (und deren Kategorie),
  // Marke den Lizenzgeber
  const series = useOptions("series").data;
  function pick(o: Option | null) {
    const patch: Patch = { [def.key]: o?.id };
    if (o && def.key === "serie") patch.kat = o.record.category || undefined;
    if (o && def.key === "userie") {
      patch.serie = o.record.series || undefined;
      patch.kat = series?.find((s) => s.id === o.record.series)?.record.category || undefined;
    }
    if (o && def.key === "marke") patch.lizenz = o.record.licensor || undefined;
    onChange(patch);
    close();
  }

  return (
    <>
      {data.length > 8 && (
        <Input
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Suchen …"
          aria-label={`${def.label} suchen`}
          className="h-9 bg-background dark:bg-background"
        />
      )}
      <OptionList>
        {!text && (
          <OptionButton selected={!value} onClick={() => pick(null)}>
            Alle
          </OptionButton>
        )}
        {shown.map((o) => (
          <OptionButton key={o.id} selected={o.id === value} onClick={() => pick(o)}>
            {o.label}
          </OptionButton>
        ))}
        {isLoading && <p className="px-2 py-2 text-[13px] text-muted-foreground">Lädt …</p>}
        {!isLoading && data.length === 0 && (
          <p className="px-2 py-2 text-[13px] text-muted-foreground">Noch keine Einträge angelegt.</p>
        )}
        {!isLoading && data.length > 0 && shown.length === 0 && (
          <p className="px-2 py-2 text-[13px] text-muted-foreground">Keine Treffer.</p>
        )}
      </OptionList>
    </>
  );
}

function StatusPanel({ search, onChange }: { search: CollectionSearch; onChange: OnChange }) {
  const list = statusList(search);
  function toggle(s: Status) {
    const next = list.includes(s) ? list.filter((x) => x !== s) : [...list, s];
    // Reihenfolge wie in der Auswahl, damit die URL stabil bleibt
    const ordered = STATUS_CHOICES.map((c) => c.value).filter((v) => next.includes(v));
    onChange({ status: ordered.length ? ordered.join(",") : undefined });
  }
  return (
    <OptionList>
      {STATUS_CHOICES.map((c) => (
        <OptionButton key={c.value} selected={list.includes(c.value)} onClick={() => toggle(c.value)}>
          {c.label}
        </OptionButton>
      ))}
    </OptionList>
  );
}

function TextPanel({
  def,
  search,
  onChange,
  close,
}: {
  def: TextDef;
  search: CollectionSearch;
  onChange: OnChange;
  close: () => void;
}) {
  const [text, setText] = useState((search[def.key] as string | undefined) ?? "");
  function submit(e: FormEvent) {
    e.preventDefault();
    onChange({ [def.key]: text.trim() || undefined });
    close();
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <label className="label-caps text-muted-foreground" htmlFor={`flt-${def.key}`}>
        {def.label} enthält
      </label>
      <Input
        id={`flt-${def.key}`}
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={def.placeholder}
        className="h-9 bg-background dark:bg-background"
      />
      <Button type="submit" className="self-end">
        Übernehmen
      </Button>
    </form>
  );
}

function RangePanel({
  def,
  search,
  onChange,
  close,
}: {
  def: RangeDef;
  search: CollectionSearch;
  onChange: OnChange;
  close: () => void;
}) {
  const show = (v: unknown) => (v === undefined ? "" : def.type === "price" ? String(v).replace(".", ",") : String(v));
  const [from, setFrom] = useState(show(search[def.from]));
  const [to, setTo] = useState(show(search[def.to]));
  const [error, setError] = useState("");

  function parse(v: string): number | string | undefined | null {
    const t = v.trim();
    if (!t) return undefined;
    if (def.type === "date") return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : null;
    if (def.type === "year") return /^\d{4}$/.test(t) ? Number(t) : null;
    return /^\d{1,7}([.,]\d{1,2})?$/.test(t) ? Number(t.replace(",", ".")) : null;
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const a = parse(from);
    const b = parse(to);
    if (a === null || b === null) {
      setError(def.type === "year" ? "Jahr vierstellig eingeben." : def.type === "price" ? "Betrag wie 12,50 eingeben." : "Datum ungültig.");
      return;
    }
    // vertauschte Grenzen still richtig herum übernehmen
    const [lo, hi] = a !== undefined && b !== undefined && a > b ? [b, a] : [a, b];
    onChange({ [def.from]: lo, [def.to]: hi });
    close();
  }

  const inputType = def.type === "date" ? "date" : "text";
  const inputMode = def.type === "year" ? "numeric" : def.type === "price" ? "decimal" : undefined;
  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1">
          <span className="label-caps text-muted-foreground">Von</span>
          <Input
            autoFocus
            type={inputType}
            inputMode={inputMode}
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            placeholder={def.type === "year" ? "2020" : def.type === "price" ? "0,00" : undefined}
            className="h-9 bg-background font-mono dark:bg-background"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="label-caps text-muted-foreground">Bis</span>
          <Input
            type={inputType}
            inputMode={inputMode}
            value={to}
            onChange={(e) => setTo(e.target.value)}
            placeholder={def.type === "year" ? String(new Date().getFullYear()) : def.type === "price" ? "99,00" : undefined}
            className="h-9 bg-background font-mono dark:bg-background"
          />
        </label>
      </div>
      {error && <p className="text-[13px] text-destructive">{error}</p>}
      {def.type === "price" && <p className="text-[12px] text-muted-foreground">Ein Exemplar mit Preis in diesem Bereich.</p>}
      {def.type === "date" && <p className="text-[12px] text-muted-foreground">Ein Exemplar, gekauft in diesem Zeitraum.</p>}
      <Button type="submit" className="self-end">
        Übernehmen
      </Button>
    </form>
  );
}
