import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, LayoutTemplate, Plus, RefreshCw } from "lucide-react";
import { pb } from "@/lib/pb";
import { usageText } from "@/lib/masterdata";
import { CARD_TYPES } from "@/lib/releases";
import { CARD_SIZES, defaultOutline, starterDefinition } from "@/lib/card/model";
import {
  duplicateTemplate,
  templatesQuery,
  templateUsageQuery,
  type TemplateRecord,
} from "@/lib/card/data";
import { useFileToken } from "@/hooks/useFileToken";
import { refreshCards } from "@/lib/cardRefresh";
import { PageHeader } from "@/components/PageHeader";
import { RelationCombobox } from "@/components/RelationCombobox";
import { NumberInput, Prop, PropGrid, SelectInput, TextInput } from "@/components/card/controls";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";

const TYPE_LABEL = Object.fromEntries(CARD_TYPES.map((c) => [c.value, c.label]));

/** Card Designer: alle Kartenvorlagen mit Vorschau und Verwendung */
export function CardTemplatesPage() {
  const token = useFileToken();
  const list = useQuery(templatesQuery);
  const usage = useQuery(templateUsageQuery).data;
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);

  async function refreshAll() {
    setRefreshing(true);
    await refreshCards(queryClient, "", { announceEmpty: true });
    setRefreshing(false);
  }

  const duplicate = useMutation({
    mutationFn: (t: TemplateRecord) => duplicateTemplate(t, `${t.name} (Kopie)`),
    onSuccess: (copy) => {
      queryClient.invalidateQueries({ queryKey: ["card_templates"] });
      queryClient.invalidateQueries({ queryKey: ["options", "card_templates"] });
      toast.success("Vorlage dupliziert.");
      navigate({ to: "/karten/$id", params: { id: copy.id } });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Duplizieren fehlgeschlagen."),
  });

  return (
    <>
      <PageHeader
        title="Card Designer"
        sub="Vorlagen für die Blisterkarten in Originalgröße. Kollektionen und Releases verweisen auf eine Vorlage, die Galerie zeigt die fertigen Karten."
      >
        <Button
          variant="outline"
          size="lg"
          disabled={refreshing}
          title="Die Karten aller Releases neu zeichnen, z. B. nach geänderten Stammdaten"
          onClick={refreshAll}
        >
          <RefreshCw aria-hidden className={refreshing ? "animate-spin" : undefined} />
          {refreshing ? "Erneuert …" : "Alle Vorschauen erneuern"}
        </Button>
        <Button size="lg" className="font-semibold" onClick={() => setCreating(true)}>
          <Plus aria-hidden />
          Vorlage anlegen
        </Button>
      </PageHeader>

      {list.isPending ? (
        <div className="grid gap-5" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))" }}>
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="aspect-[2/3]" />
          ))}
        </div>
      ) : list.isError ? (
        <p className="text-sm text-destructive">Vorlagen konnten nicht geladen werden.</p>
      ) : list.data.length === 0 ? (
        <div className="flex flex-col items-center gap-4 border border-dashed p-12 text-center text-sm text-muted-foreground">
          <LayoutTemplate className="size-8" aria-hidden />
          <p>
            Noch keine Vorlage. Eine neue Vorlage startet mit dem Aufbau einer Mainline-Karte:
            <br />
            Kategorie-Logo, Jahresnr., Kollektionsband, Blister mit Foto, TH-Flamme und Modell.
          </p>
          <Button variant="outline" size="lg" onClick={() => setCreating(true)}>
            <Plus aria-hidden />
            Erste Vorlage anlegen
          </Button>
        </div>
      ) : (
        <ul className="grid gap-5" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))" }}>
          {list.data.map((t) => {
            const used = usage?.[t.id];
            return (
              <li key={t.id} className="group flex flex-col border bg-card">
                <Link
                  to="/karten/$id"
                  params={{ id: t.id }}
                  className="flex aspect-[2/3] items-center justify-center bg-background p-4 outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  {t.preview && token ? (
                    <img
                      src={pb.files.getURL(t, t.preview, { token })}
                      alt={`Vorschau ${t.name}`}
                      loading="lazy"
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <span className="label-caps text-[11px] text-muted-foreground">Keine Vorschau</span>
                  )}
                </Link>
                <div className="flex flex-col gap-1 border-t p-3">
                  <div className="flex items-start justify-between gap-2">
                    <Link to="/karten/$id" params={{ id: t.id }} className="font-medium hover:text-primary">
                      {t.name}
                    </Link>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`${t.name} duplizieren`}
                      title="Duplizieren (z. B. für den nächsten Jahrgang)"
                      disabled={duplicate.isPending}
                      onClick={() => duplicate.mutate(t)}
                    >
                      <Copy />
                    </Button>
                  </div>
                  <p className="font-mono text-[12px] text-muted-foreground">
                    {[TYPE_LABEL[t.card_type], t.width_mm && t.height_mm ? `${fmtMm(t.width_mm)} × ${fmtMm(t.height_mm)} mm` : ""]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <p className="text-[12px] text-muted-foreground">
                    {[t.expand?.category?.name, t.years].filter(Boolean).join(" · ") || " "}
                  </p>
                  <p className="text-[12px] text-muted-foreground">
                    {used?.total ? `Verwendet von ${usageText(used.by)}` : "Nicht verwendet"}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {creating && <NewTemplateDialog onClose={() => setCreating(false)} />}
    </>
  );
}

const fmtMm = (v: number) => String(v).replace(".", ",");

function NewTemplateDialog({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [cardType, setCardType] = useState("us_long");
  const [size, setSize] = useState(CARD_SIZES.us_long);
  const [category, setCategory] = useState("");
  const [years, setYears] = useState(String(new Date().getFullYear()));
  const [tried, setTried] = useState(false);

  const create = useMutation({
    mutationFn: () =>
      pb.collection("card_templates").create<TemplateRecord>({
        name: name.trim(),
        card_type: cardType,
        category,
        years: years.trim(),
        width_mm: size.width,
        height_mm: size.height,
        definition: starterDefinition(size.width, size.height, defaultOutline(cardType)),
      }),
    onSuccess: (t) => {
      queryClient.invalidateQueries({ queryKey: ["card_templates"] });
      queryClient.invalidateQueries({ queryKey: ["options", "card_templates"] });
      navigate({ to: "/karten/$id", params: { id: t.id } });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Anlegen fehlgeschlagen."),
  });

  const nameMissing = !name.trim();

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="border bg-card text-sm ring-0 sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold">Vorlage anlegen</DialogTitle>
          <DialogDescription className="text-[13px]">
            Startet mit dem Grundaufbau einer Mainline-Karte. Alles lässt sich danach ändern.
          </DialogDescription>
        </DialogHeader>
        <form
          id="new-template"
          className="flex flex-col gap-3"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            setTried(true);
            if (!nameMissing && size.width > 0 && size.height > 0) create.mutate();
          }}
        >
          <TextInput label="Name" value={name} onChange={setName} placeholder="z. B. Mainline 2026" maxLength={120} />
          {tried && nameMissing && <p className="-mt-2 text-[12px] text-destructive">Pflichtfeld.</p>}
          <SelectInput
            label="Kartentyp"
            value={cardType}
            onChange={(v) => {
              setCardType(v);
              setSize(CARD_SIZES[v] ?? size);
            }}
            choices={CARD_TYPES}
          />
          <PropGrid>
            <NumberInput label="Breite" unit="mm" value={size.width} onChange={(v) => setSize({ ...size, width: v })} min={10} max={600} />
            <NumberInput label="Höhe" unit="mm" value={size.height} onChange={(v) => setSize({ ...size, height: v })} min={10} max={600} />
          </PropGrid>
          <p className="text-[12px] text-muted-foreground">Die Maße sind Richtwerte. Bitte an einer echten Karte nachmessen.</p>
          <Prop label="Kategorie (optional)">
            <RelationCombobox collection="categories" value={category} onChange={setCategory} placeholder="Keine Angabe" />
          </Prop>
          <TextInput label="Jahre" value={years} onChange={setYears} placeholder="z. B. 2024–2026" maxLength={40} />
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Abbrechen
          </Button>
          <Button type="submit" form="new-template" className="font-semibold" disabled={create.isPending}>
            {create.isPending ? "Legt an …" : "Anlegen"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
