import { Link, useNavigate } from "@tanstack/react-router";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/StatusBadge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ReleaseCard } from "@/components/collection/ReleaseCard";
import { coverUrl, fraction, statsOf, type CollectionRelease } from "@/lib/collection";

/** Markierungen unter der Karte: Chase, Limitiert, Error, Anzahl */
function Marks({ r }: { r: CollectionRelease }) {
  const st = statsOf(r);
  const items = st?.items ?? 0;
  return (
    <div className="flex flex-wrap justify-end gap-1.5">
      {(r.status === "chase" || r.status === "limited") && <StatusBadge status={r.status} />}
      {(st?.errors ?? 0) > 0 && <Badge variant="error">Error</Badge>}
      {items > 1 && (
        <Badge variant="outline" className="font-mono text-muted-foreground" title={`${items} Exemplare`}>
          ×{items}
        </Badge>
      )}
      {items === 0 && (
        <Badge variant="outline" className="border-dashed text-muted-foreground" title="Noch kein Exemplar erfasst">
          0 Ex.
        </Badge>
      )}
    </div>
  );
}

export function Gallery({ releases, token }: { releases: CollectionRelease[]; token: string | undefined }) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-x-5 gap-y-6">
      {releases.map((r) => (
        <li key={r.id}>
          <Link
            to="/release/$id"
            params={{ id: r.id }}
            search={{ von: undefined }}
            className="group flex flex-col outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <div className="transition-transform group-hover:-translate-y-0.5 group-hover:ring-1 group-hover:ring-primary">
              <ReleaseCard release={r} token={token} />
            </div>
            <div className="flex items-start justify-between gap-2 px-0.5 pt-2">
              <span className="pt-0.5 font-mono text-[11px] text-muted-foreground">
                {[r.toy_number, r.year].filter(Boolean).join(" · ")}
              </span>
              <Marks r={r} />
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function ReleaseTable({ releases, token }: { releases: CollectionRelease[]; token: string | undefined }) {
  const navigate = useNavigate();
  return (
    <div className="overflow-x-auto border bg-card">
      <Table className="min-w-[1040px]">
        <TableHeader>
          <TableRow className="bg-muted hover:bg-muted">
            <TableHead className="w-[84px]">
              <span className="sr-only">Foto</span>
            </TableHead>
            <TableHead className="w-[24%]">Modell</TableHead>
            <TableHead className="w-[22%]">Serie</TableHead>
            <TableHead>Nr.</TableHead>
            <TableHead>Jahr</TableHead>
            <TableHead>Toy-Nr.</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Ex.</TableHead>
            <TableHead>Lagerort</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {releases.map((r) => {
            const st = statsOf(r);
            const photo = coverUrl(st, token, "160x160");
            const sub = r.expand?.subseries?.name;
            return (
              <TableRow
                key={r.id}
                className="cursor-pointer"
                onClick={() => navigate({ to: "/release/$id", params: { id: r.id }, search: { von: undefined } })}
              >
                <TableCell className="py-1.5">
                  <div className="flex h-10 w-16 items-center justify-center bg-muted">
                    {photo && <img src={photo} alt="" loading="lazy" className="h-full w-full object-cover" />}
                  </div>
                </TableCell>
                <th scope="row" className="px-3 py-2.5 text-left font-medium">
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
                  {sub && <span> · {sub}</span>}
                  {r.series_no ? <span className="font-mono"> {fraction(r.series_no, r.series_total)}</span> : null}
                </TableCell>
                <TableCell className="font-mono text-muted-foreground">
                  {fraction(r.collector_no, r.collector_total) || "–"}
                </TableCell>
                <TableCell className="font-mono">{r.year || "–"}</TableCell>
                <TableCell className="font-mono text-muted-foreground">{r.toy_number || "–"}</TableCell>
                <TableCell>
                  <div className="flex gap-1.5">
                    <StatusBadge status={r.status} />
                    {(st?.errors ?? 0) > 0 && <Badge variant="error">Error</Badge>}
                    {r.status === "normal" && !st?.errors && <span className="text-muted-foreground">–</span>}
                  </div>
                </TableCell>
                <TableCell className={"text-right font-mono" + (st?.items ? "" : " text-muted-foreground")}>
                  {st?.items ?? 0}
                </TableCell>
                <TableCell className="text-muted-foreground">{st?.locations || "–"}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
