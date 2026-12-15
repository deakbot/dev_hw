import { useEffect, useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { pb, STATUS_LABEL, type Release } from "@/lib/pb";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { cn } from "@/lib/utils";

// Felder, in denen die Live-Suche sucht
const SEARCH_FILTER =
  "name ~ {:q} || toy_number ~ {:q} || body_color ~ {:q} || tampo ~ {:q} || notes ~ {:q} || series.name ~ {:q} || category.name ~ {:q}";

export function CollectionPage() {
  const navigate = useNavigate({ from: "/" });
  const { q = "" } = useSearch({ from: "/app/" });
  const [input, setInput] = useState(q);
  const debounced = useDebouncedValue(input.trim(), 300);

  // Suchbegriff in die URL übernehmen (Ansicht als Lesezeichen speicherbar)
  useEffect(() => {
    if (debounced !== q) {
      navigate({ search: { q: debounced || undefined }, replace: true });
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
    <div className="mx-auto max-w-6xl">
      <header className="mb-6 flex items-end justify-between gap-6">
        <div>
          <h1 className="text-xl">Sammlung</h1>
          <p className="text-sm text-muted">
            {data ? `${data.totalItems} ${data.totalItems === 1 ? "Release" : "Releases"}` : "…"}
            {isFetching && " · lädt"}
          </p>
        </div>
        <label className="relative w-80">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Modell, Toy-Nr., Serie, Farbe …"
            className="w-full border border-line bg-surface py-2 pr-3 pl-9 text-sm outline-none focus:border-accent"
          />
        </label>
      </header>

      {isError && <p className="text-sm text-danger">Laden fehlgeschlagen.</p>}

      {data && data.items.length === 0 && (
        <div className="border border-dashed border-line p-12 text-center text-sm text-muted">
          {q ? "Keine Treffer." : "Noch keine Autos angelegt."}
        </div>
      )}

      {data && data.items.length > 0 && (
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs tracking-wider text-muted uppercase">
              <th className="py-2 pr-4 font-normal">Jahr</th>
              <th className="py-2 pr-4 font-normal">Modell</th>
              <th className="py-2 pr-4 font-normal">Serie</th>
              <th className="py-2 pr-4 font-normal">Nr.</th>
              <th className="py-2 pr-4 font-normal">Toy-Nr.</th>
              <th className="py-2 font-normal">Status</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((r) => (
              <tr key={r.id} className="border-b border-line/60 hover:bg-surface">
                <td className="py-2 pr-4 font-mono text-muted">{r.year}</td>
                <td className="py-2 pr-4">{r.name}</td>
                <td className="py-2 pr-4 text-muted">
                  {r.expand?.series?.name ?? "–"}
                  {r.series_no ? ` ${r.series_no}/${r.series_total || "?"}` : ""}
                </td>
                <td className="py-2 pr-4 font-mono text-muted">
                  {r.collector_no ? `${r.collector_no}/${r.collector_total || "?"}` : "–"}
                </td>
                <td className="py-2 pr-4 font-mono text-muted">{r.toy_number || "–"}</td>
                <td className="py-2">
                  {r.status !== "normal" && (
                    <span
                      className={cn(
                        "border px-2 py-0.5 font-mono text-xs",
                        r.status === "sth" ? "border-amber-400 text-amber-400" : "border-line text-fg",
                      )}
                    >
                      {STATUS_LABEL[r.status]}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
