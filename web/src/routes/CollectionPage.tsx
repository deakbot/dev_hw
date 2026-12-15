import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { LayoutGrid, List, Plus, Search } from "lucide-react";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useFileToken } from "@/hooks/useFileToken";
import { PageHeader } from "@/components/PageHeader";
import { FilterBar } from "@/components/collection/FilterBar";
import { Gallery, ReleaseTable } from "@/components/collection/CollectionViews";
import { Button, buttonVariants } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Skeleton } from "@/components/ui/skeleton";
import {
  SORTS,
  activeFilterCount,
  cleanSearch,
  collectionItemCountQuery,
  collectionQuery,
  rememberCollectionSearch,
  type CollectionSearch,
  type SortKey,
} from "@/lib/collection";

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("de-DE")} ${n === 1 ? one : many}`;

export function CollectionPage() {
  const navigate = useNavigate();
  const search = useSearch({ from: "/app/" });
  const { q = "" } = search;
  const token = useFileToken();

  useEffect(() => rememberCollectionSearch(search), [search]);

  /** Suchparameter ändern. Filter erzeugen einen Verlaufseintrag, die Suche nicht. */
  function update(patch: Partial<Record<keyof CollectionSearch, unknown>>, replace = false) {
    navigate({
      from: "/",
      to: "/",
      search: (prev: CollectionSearch) => cleanSearch({ ...prev, ...patch } as CollectionSearch),
      replace,
    });
  }

  // Live-Suche: Eingabe sofort, URL nach 300 ms
  const [input, setInput] = useState(q);
  const debounced = useDebouncedValue(input.trim(), 300);
  useEffect(() => {
    if (debounced !== q) update({ q: debounced || undefined }, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);
  // Zurück/Vor im Browser oder „Zurücksetzen“ ändert q von außen
  const lastQ = useRef(q);
  useEffect(() => {
    if (q !== lastQ.current && q !== debounced) setInput(q);
    lastQ.current = q;
  }, [q, debounced]);

  const list = useInfiniteQuery({ ...collectionQuery(search), placeholderData: keepPreviousData });
  const itemCount = useQuery({ ...collectionItemCountQuery(search), placeholderData: keepPreviousData });
  const releases = list.data?.pages.flatMap((p) => p.items) ?? [];
  const total = list.data?.pages[0]?.totalItems;
  const filtered = !!q || activeFilterCount(search) > 0;

  // Weitere Seiten laden, sobald das Listenende sichtbar wird
  const sentinel = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = list;
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasNextPage) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !isFetchingNextPage) fetchNextPage();
      },
      { rootMargin: "600px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const view = search.ansicht === "tabelle" ? "tabelle" : "galerie";
  const sortItems = SORTS.map((s) => ({ value: s.value, label: s.label }));

  return (
    <>
      <PageHeader
        title="Sammlung"
        sub={
          <>
            {total === undefined ? "…" : plural(total, "Release", "Releases")}
            {itemCount.data !== undefined && ` · ${plural(itemCount.data, "Exemplar", "Exemplare")}`}
            {filtered && total !== undefined && " · gefiltert"}
            {list.isFetching && !list.isFetchingNextPage && " · lädt"}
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

        <ToggleGroup
          aria-label="Ansicht"
          spacing={0}
          variant="outline"
          value={[view]}
          onValueChange={(v) => v[0] && update({ ansicht: v[0] === "tabelle" ? "tabelle" : undefined }, true)}
        >
          <ToggleGroupItem
            value="galerie"
            className="label-caps h-11 px-4 text-[13px] text-muted-foreground aria-pressed:bg-primary aria-pressed:font-semibold aria-pressed:text-primary-foreground"
          >
            <LayoutGrid aria-hidden />
            Galerie
          </ToggleGroupItem>
          <ToggleGroupItem
            value="tabelle"
            className="label-caps h-11 px-4 text-[13px] text-muted-foreground aria-pressed:bg-primary aria-pressed:font-semibold aria-pressed:text-primary-foreground"
          >
            <List aria-hidden />
            Tabelle
          </ToggleGroupItem>
        </ToggleGroup>

        <Select
          items={sortItems}
          value={search.sort ?? SORTS[0].value}
          onValueChange={(v) => update({ sort: v === SORTS[0].value ? undefined : (v as SortKey) }, true)}
        >
          <SelectTrigger aria-label="Sortierung" className="h-11 w-56 bg-card text-sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {sortItems.map((s) => (
              <SelectItem key={s.value} value={s.value} className="text-sm">
                {s.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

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

      <FilterBar search={search} onChange={(patch) => update(patch)} />

      {list.isError && (
        <p className="mb-4 text-sm text-destructive">
          Laden fehlgeschlagen.{" "}
          <button type="button" className="underline" onClick={() => list.refetch()}>
            Erneut versuchen
          </button>
        </p>
      )}

      {list.isPending && <LoadingGrid />}

      {list.data && releases.length === 0 && (
        <div className="flex flex-col items-center gap-3 border border-dashed p-12 text-center text-sm text-muted-foreground">
          {filtered ? "Keine Treffer für diese Suche und Filter." : "Noch keine Autos angelegt."}
          {filtered && (
            <Button variant="outline" onClick={() => navigate({ to: "/", search: search.ansicht ? { ansicht: search.ansicht } : {} })}>
              Suche und Filter zurücksetzen
            </Button>
          )}
        </div>
      )}

      {releases.length > 0 &&
        (view === "tabelle" ? (
          <ReleaseTable releases={releases} token={token} />
        ) : (
          <Gallery releases={releases} token={token} />
        ))}

      <div ref={sentinel} />
      {hasNextPage && (
        <div className="mt-6 flex justify-center">
          <Button variant="outline" size="lg" disabled={isFetchingNextPage} onClick={() => fetchNextPage()}>
            {isFetchingNextPage ? "Lädt …" : `Weitere laden (${releases.length} von ${total})`}
          </Button>
        </div>
      )}
    </>
  );
}

function LoadingGrid() {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-x-5 gap-y-6" aria-hidden>
      {Array.from({ length: 12 }, (_, i) => (
        <div key={i} className="flex flex-col gap-2">
          <Skeleton className="aspect-[2/3] w-full" />
          <Skeleton className="h-3 w-24" />
        </div>
      ))}
    </div>
  );
}
