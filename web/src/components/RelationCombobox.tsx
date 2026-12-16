import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { pb } from "@/lib/pb";
import { optionLabel, type MasterRecord } from "@/lib/masterdata";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from "@/components/ui/combobox";

export interface Option {
  id: string;
  label: string;
  record: MasterRecord;
}

const SORT: Record<string, string> = {
  categories: "sort,name",
  subseries: "sort,name",
  collections: "-year,name",
  series: "-year,name",
  releases: "-year,name",
  error_types: "sort,name",
};

/** Alle Einträge einer Collection als Auswahl (gemeinsamer Cache je Collection) */
export function useOptions(collection: string) {
  return useQuery({
    queryKey: ["options", collection],
    queryFn: async () => {
      const list = await pb.collection(collection).getFullList<MasterRecord>({ sort: SORT[collection] ?? "name" });
      return list.map((r): Option => ({ id: r.id, label: optionLabel(r), record: r }));
    },
    staleTime: 30_000,
  });
}

/** Auswahl eines Eintrags mit Suche. Wert ist die ID ("" = leer). */
export function RelationCombobox({
  collection,
  value,
  onChange,
  required,
  id,
  invalid,
  filter,
  placeholder,
  emptyText,
}: {
  collection: string;
  value: string;
  onChange: (id: string) => void;
  required?: boolean;
  id?: string;
  invalid?: boolean;
  /** nur passende Einträge anbieten (der gewählte bleibt immer sichtbar) */
  filter?: (r: MasterRecord) => boolean;
  placeholder?: string;
  /** Hinweis, wenn der Filter nichts übrig lässt */
  emptyText?: string;
}) {
  const { data: all = [], isLoading } = useOptions(collection);
  const options = useMemo(
    () => (filter ? all.filter((o) => o.id === value || filter(o.record)) : all),
    [all, filter, value],
  );
  const selected = all.find((o) => o.id === value) ?? null;

  return (
    <Combobox<Option>
      items={options}
      value={selected}
      onValueChange={(o) => onChange(o?.id ?? "")}
      itemToStringLabel={(o) => o.label}
      isItemEqualToValue={(a, b) => a.id === b.id}
    >
      <ComboboxInput
        id={id}
        placeholder={isLoading ? "Lädt …" : (placeholder ?? (required ? "Bitte wählen" : "Keine Angabe"))}
        showClear={!required && !!selected}
        aria-invalid={invalid || undefined}
        className="h-11 w-full min-w-0 bg-background dark:bg-background"
      />
      <ComboboxContent>
        <ComboboxEmpty>
          {all.length ? (options.length ? "Keine Treffer." : (emptyText ?? "Keine Treffer.")) : "Noch keine Einträge angelegt."}
        </ComboboxEmpty>
        <ComboboxList>
          {(o: Option) => (
            <ComboboxItem key={o.id} value={o}>
              {o.label}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

/** Auswahl mehrerer Einträge mit Suche, gewählte als Chips. Wert sind die IDs. */
export function RelationMultiCombobox({
  collection,
  value,
  onChange,
  id,
  invalid,
  placeholder,
}: {
  collection: string;
  value: string[];
  onChange: (ids: string[]) => void;
  id?: string;
  invalid?: boolean;
  placeholder?: string;
}) {
  const { data: all = [], isLoading } = useOptions(collection);
  const anchor = useComboboxAnchor();
  // Gewählte in der Reihenfolge der Werte; unbekannte IDs (noch nicht geladen) fallen weg
  const selected = useMemo(
    () => value.map((v) => all.find((o) => o.id === v)).filter((o): o is Option => !!o),
    [all, value],
  );

  return (
    <Combobox<Option, true>
      multiple
      items={all}
      value={selected}
      onValueChange={(os) => onChange(os.map((o) => o.id))}
      itemToStringLabel={(o) => o.label}
      isItemEqualToValue={(a, b) => a.id === b.id}
    >
      <ComboboxChips ref={anchor} aria-invalid={invalid || undefined} className="min-h-11 bg-background dark:bg-background">
        <ComboboxValue>
          {(values: Option[]) => (
            <>
              {values.map((o) => (
                <ComboboxChip key={o.id}>{o.label}</ComboboxChip>
              ))}
              <ComboboxChipsInput
                id={id}
                placeholder={values.length ? "" : isLoading ? "Lädt …" : (placeholder ?? "Keine Angabe")}
                className="h-8 bg-transparent text-sm"
              />
            </>
          )}
        </ComboboxValue>
      </ComboboxChips>
      <ComboboxContent anchor={anchor}>
        <ComboboxEmpty>{all.length ? "Keine Treffer." : "Noch keine Einträge angelegt."}</ComboboxEmpty>
        <ComboboxList>
          {(o: Option) => (
            <ComboboxItem key={o.id} value={o}>
              {o.label}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
