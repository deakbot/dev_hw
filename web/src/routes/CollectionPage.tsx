import { useEffect, useState } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Plus, Search } from "lucide-react";
import { pb, type Release } from "@/lib/pb";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { buttonVariants } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

// Felder, in denen die Live-Suche sucht
const SEARCH_FILTER =
  "name ~ {:q} || toy_number ~ {:q} || body_color ~ {:q} || tampo ~ {:q} || notes ~ {:q} || series.name ~ {:q} || category.name ~ {:q}";

export function CollectionPage() {
  const navigate = useNavigate();
  const { q = "" } = useSearch({ from: "/app/" });
  const [input, setInput] = useState(q);
  const debounced = useDebouncedValue(input.trim(), 300);

  // Suchbegriff in die URL übernehmen (Ansicht als Lesezeichen speicherbar)
  useEffect(() => {
    if (debounced !== q) {
      navigate({ to: "/", search: { q: debounced || undefined }, replace: true });
    }
  }, [debounced, q, navigate]);

  const { data, isFetching, isError } = useQuery({
    queryKey: ["releases", { q }],
    queryFn: () =>
      pb.collection("releases").getList<Release>(1, 100, {
        filter: q ? pb.filter(SEARCH_FILTER, { q }) : "",
        sort: "-year,name",
        expand: "series,category",
      }),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        title="Sammlung"
        sub={
          <>
            {data ? `${data.totalItems} ${data.totalItems === 1 ? "Release" : "Releases"}` : "…"}
            {isFetching && " · lädt"}
          </>
        }
      >
        <InputGroup className="h-11 w-80 max-w-full">
          <InputGroupAddon>
            <Search aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Modell, Toy-Nr., Serie, Farbe …"
            aria-label="Suche"
          />
        </InputGroup>
        <Link
          to="/release/$id"
          params={{ id: "neu" }}
          search={{ von: undefined }}
          className={buttonVariants({ size: "lg", className: "font-semibold" })}
        >
          <Plus aria-hidden />
          Release anlegen
        </Link>
      </PageHeader>

      {isError && <p className="text-sm text-destructive">Laden fehlgeschlagen.</p>}

      {data && data.items.length === 0 && (
        <div className="border border-dashed p-12 text-center text-sm text-muted-foreground">
          {q ? "Keine Treffer." : "Noch keine Autos angelegt."}
        </div>
      )}

      {data && data.items.length > 0 && (
        <div className="border bg-card">
          <Table className="min-w-[960px]">
            <TableHeader>
              <TableRow className="bg-muted hover:bg-muted">
                <TableHead className="w-[28%]">Modell</TableHead>
                <TableHead className="w-[26%]">Serie</TableHead>
                <TableHead>Nr.</TableHead>
                <TableHead>Jahr</TableHead>
                <TableHead>Toy-Nr.</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.items.map((r) => (
                <TableRow
                  key={r.id}
                  className="cursor-pointer"
                  onClick={() => navigate({ to: "/release/$id", params: { id: r.id }, search: { von: undefined } })}
                >
                  <th scope="row" className="px-3 py-2.5 text-left font-medium whitespace-nowrap">
                    <Link
                      to="/release/$id"
                      params={{ id: r.id }}
                      search={{ von: undefined }}
                      onClick={(e) => e.stopPropagation()}
                      className="hover:text-primary"
                    >
                      {r.name}
                    </Link>
                  </th>
                  <TableCell className="text-muted-foreground">
                    {r.expand?.series?.name ?? "–"}
                    {r.series_no ? (
                      <span className="font-mono"> {r.series_no}/{r.series_total || "?"}</span>
                    ) : null}
                  </TableCell>
                  <TableCell className="font-mono text-muted-foreground">
                    {r.collector_no ? `${r.collector_no}/${r.collector_total || "?"}` : "–"}
                  </TableCell>
                  <TableCell className="font-mono">{r.year || "–"}</TableCell>
                  <TableCell className="font-mono text-muted-foreground">{r.toy_number || "–"}</TableCell>
                  <TableCell>
                    {r.status === "normal" ? (
                      <span className="text-muted-foreground">–</span>
                    ) : (
                      <StatusBadge status={r.status} />
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
