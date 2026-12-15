import { useQuery } from "@tanstack/react-query";
import { pb } from "@/lib/pb";
import { optionLabel, type MasterRecord } from "@/lib/masterdata";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";

interface Option {
  id: string;
  label: string;
}

export function useOptions(collection: string) {
  return useQuery({
    queryKey: ["options", collection],
    queryFn: async () => {
      const list = await pb.collection(collection).getFullList<MasterRecord>({
        sort: collection === "series" || collection === "subseries" ? "-year,name" : "name",
      });
      return list.map((r): Option => ({ id: r.id, label: optionLabel(r) }));
    },
    staleTime: 30_000,
  });
}

/** Auswahl eines Stammdaten-Eintrags mit Suche. Wert ist die ID ("" = leer). */
export function RelationCombobox({
  collection,
  value,
  onChange,
  required,
  id,
  invalid,
}: {
  collection: string;
  value: string;
  onChange: (id: string) => void;
  required?: boolean;
  id?: string;
  invalid?: boolean;
}) {
  const { data: options = [], isLoading } = useOptions(collection);
  const selected = options.find((o) => o.id === value) ?? null;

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
        placeholder={isLoading ? "Lädt …" : required ? "Bitte wählen" : "Keine Angabe"}
        showClear={!required && !!selected}
        aria-invalid={invalid || undefined}
        className="h-11 w-full bg-background dark:bg-background"
      />
      <ComboboxContent>
        <ComboboxEmpty>{options.length ? "Keine Treffer." : "Noch keine Einträge angelegt."}</ComboboxEmpty>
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
