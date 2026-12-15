import { useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Plus, Search } from "lucide-react";
import { pb } from "@/lib/pb";
import { AREAS, AREA_BY_SLUG, type Area, type MasterRecord, type Usage } from "@/lib/masterdata";
import { PageHeader } from "@/components/PageHeader";
import { LogoTile } from "@/components/LogoTile";
import { MasterForm } from "@/components/masterdata/MasterForm";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

export function MasterDataPage() {
  const { area: slug } = useParams({ from: "/app/stammdaten/$area" });
  const { id } = useSearch({ from: "/app/stammdaten/$area" });
  const navigate = useNavigate({ from: "/stammdaten/$area" });
  const area = AREA_BY_SLUG[slug];

  const list = useQuery({
    queryKey: ["md", area.collection],
    queryFn: () => pb.collection(area.collection).getFullList<MasterRecord>({ sort: area.sort, expand: area.expand }),
  });
  const usage = useQuery({
    queryKey: ["usage", area.collection],
    queryFn: () => pb.send<Usage>(`/api/hw/usage/${area.collection}`, {}),
  });

  const select = (next?: string) => navigate({ search: { id: next }, replace: !!id && !!next });
  const selected = id && id !== "neu" ? list.data?.find((r) => r.id === id) : undefined;
  const editing = id === "neu" || !!selected;

  return (
    <>
      <PageHeader title="Stammdaten" sub="Einordnung, Auswahllisten und Logos">
        <Button size="lg" className="font-semibold" onClick={() => select("neu")}>
          <Plus aria-hidden />
          {area.singular} anlegen
        </Button>
      </PageHeader>

      <div className="flex flex-wrap items-start gap-5">
        <AreaNav current={area} />

        <div className="min-w-0 flex-[999_1_520px]">
          <MasterList
            area={area}
            records={list.data}
            usage={usage.data}
            isError={list.isError}
            selectedId={selected?.id}
            onSelect={select}
          />
        </div>

        <div className="min-w-0 max-w-[400px] flex-[1_1_340px]">
          {editing ? (
            <MasterForm
              key={`${area.slug}:${id}`}
              area={area}
              record={selected}
              usage={selected ? usage.data?.[selected.id] : undefined}
              onSaved={(rec) => select(rec.id)}
              onDeleted={() => select(undefined)}
              onCancel={() => select(undefined)}
            />
          ) : (
            <div className="flex flex-col items-start gap-4 border border-dashed p-5 text-sm text-muted-foreground">
              {id && list.data ? "Eintrag nicht gefunden." : `${area.singular} in der Liste wählen oder neu anlegen.`}
              <Button variant="outline" onClick={() => select("neu")}>
                <Plus aria-hidden />
                {area.singular} anlegen
              </Button>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function AreaNav({ current }: { current: Area }) {
  const groups = ["Einordnung", "Auswahllisten"] as const;
  return (
    <nav aria-label="Stammdaten" className="flex max-w-[200px] flex-[1_1_180px] flex-col border bg-card py-2">
      {groups.map((g) => (
        <div key={g} className="flex flex-col">
          <span className="label-caps px-3.5 pt-2 pb-1 text-[11px] text-muted-foreground/70">{g}</span>
          {AREAS.filter((a) => a.group === g).map((a) => (
            <Link
              key={a.slug}
              to="/stammdaten/$area"
              params={{ area: a.slug }}
              search={{ id: undefined }}
              aria-current={a.slug === current.slug ? "page" : undefined}
              className={cn(
                "label-caps flex min-h-10 items-center border-l-2 border-transparent px-3.5 text-[13px] text-muted-foreground transition-colors hover:text-foreground",
                a.slug === current.slug && "border-primary bg-muted text-foreground",
              )}
            >
              {a.label}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}

function MasterList({
  area,
  records,
  usage,
  isError,
  selectedId,
  onSelect,
}: {
  area: Area;
  records?: MasterRecord[];
  usage?: Usage;
  isError: boolean;
  selectedId?: string;
  onSelect: (id: string) => void;
}) {
  const [filter, setFilter] = useState("");
  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!records || !q) return records;
    return records.filter((r) =>
      area.columns.some((c) => cellText(r, c.key, c.kind).toLowerCase().includes(q)),
    );
  }, [records, filter, area]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <InputGroup className="h-10 w-72 max-w-full">
          <InputGroupAddon>
            <Search aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={`${area.label} durchsuchen …`}
            aria-label={`${area.label} durchsuchen`}
          />
        </InputGroup>
        <span className="font-mono text-xs text-muted-foreground">
          {records ? `${shown?.length ?? 0} / ${records.length}` : "…"}
        </span>
      </div>

      {isError && <p className="text-sm text-destructive">Laden fehlgeschlagen.</p>}

      {records && records.length === 0 && (
        <div className="border border-dashed p-12 text-center text-sm text-muted-foreground">
          Noch keine {area.label} angelegt.
        </div>
      )}

      {shown && records && records.length > 0 && (
        <div className="border bg-card">
          <Table className="min-w-[560px]">
            <TableHeader>
              <TableRow className="bg-muted hover:bg-muted">
                {area.logo && <TableHead className="w-[120px]">Logo</TableHead>}
                {area.columns.map((c) => (
                  <TableHead key={c.key}>{c.label}</TableHead>
                ))}
                <TableHead className="text-right">Verwendet</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((r) => (
                <TableRow
                  key={r.id}
                  onClick={() => onSelect(r.id)}
                  data-state={r.id === selectedId ? "selected" : undefined}
                  className="cursor-pointer"
                >
                  {area.logo && (
                    <TableCell>
                      <LogoTile record={r} />
                    </TableCell>
                  )}
                  {area.columns.map((c) =>
                    c.key === "name" ? (
                      <th key={c.key} scope="row" className="px-3 py-2.5 text-left font-medium whitespace-nowrap">
                        <Link
                          to="/stammdaten/$area"
                          params={{ area: area.slug }}
                          search={{ id: r.id }}
                          onClick={(e) => e.stopPropagation()}
                          className="hover:text-primary"
                        >
                          {String(r.name)}
                        </Link>
                      </th>
                    ) : (
                      <TableCell
                        key={c.key}
                        className={cn(
                          c.kind === "mono" && "font-mono",
                          (c.kind === "relation" || c.kind === "text") && "text-muted-foreground",
                        )}
                      >
                        <Cell record={r} col={c.key} kind={c.kind} />
                      </TableCell>
                    ),
                  )}
                  <TableCell className="text-right font-mono">{usage?.[r.id]?.total ?? "–"}</TableCell>
                </TableRow>
              ))}
              {shown.length === 0 && (
                <TableRow>
                  <TableCell colSpan={area.columns.length + 2} className="py-8 text-center text-muted-foreground">
                    Keine Treffer.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

function cellText(r: MasterRecord, key: string, kind: string): string {
  if (kind === "relation") {
    const exp = (r.expand as Record<string, { name?: string }> | undefined)?.[key];
    return exp?.name ?? "";
  }
  const v = r[key];
  if (v === undefined || v === null || v === "" || (kind === "mono" && v === 0)) return "";
  return String(v);
}

function Cell({ record, col, kind }: { record: MasterRecord; col: string; kind: string }) {
  const text = cellText(record, col, kind);
  if (!text) return <span className="text-muted-foreground">–</span>;
  if (kind === "color") {
    return (
      <span className="flex items-center gap-2 font-mono">
        <span className="size-4 border" style={{ background: text }} aria-hidden />
        {text}
      </span>
    );
  }
  return <>{text}</>;
}
