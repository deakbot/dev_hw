import { useRef, useState } from "react";
import { toast } from "sonner";
import { FileUp, ImageUp, Ratio, Trash2 } from "lucide-react";
import { AlignCenter, AlignLeft, AlignRight, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd, AlignVerticalJustifyStart } from "lucide-react";
import {
  COLOR_SOURCES,
  ELEMENT_LABEL,
  LOGO_SOURCES,
  PLACEHOLDERS,
  SHAPE_PRESETS,
  SKEW_MAX,
  followCreatesCycle,
  round1,
  shapeFromPreset,
  type CardElement,
  type ColorSource,
  type Fit,
  type LogoSizing,
  type PatternFit,
  type ShapeElement,
  type TextElement,
} from "@/lib/card/model";
import { shapeFromSvg } from "@/lib/card/outline";
import { FONTS, WEIGHT_LABEL } from "@/lib/card/fonts";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  ColorInput,
  NumberInput,
  PanelGroup,
  Prop,
  PropGrid,
  SegmentInput,
  SelectInput,
  SwitchInput,
  TextInput,
} from "@/components/card/controls";

/** geänderte Werte eines Elements */
export type ElementPatch = Record<string, unknown>;
type OnChange = (patch: ElementPatch, key: string) => void;

/** Setter für ein Feld des (eingeengten) Elementtyps */
function setter<E extends CardElement>(e: E, onChange: OnChange) {
  return <K extends keyof E & string>(k: K) =>
    (v: E[K]) =>
      onChange({ [k]: v }, `${e.id}.${k}`);
}

export const FITS: { value: Fit; label: string }[] = [
  { value: "contain", label: "Einpassen" },
  { value: "cover", label: "Füllen (beschneiden)" },
  { value: "stretch", label: "Strecken" },
];

/**
 * Eigenschaften des gewählten Elements. mode "release": nur Lage, Größe,
 * Sichtbarkeit und Text (Anpassungen je Release), sonst alles.
 * key in onChange fasst Tippen im selben Feld zu einem Rückgängig-Schritt zusammen.
 */
export function ElementInspector({
  element: e,
  mode,
  onChange,
  onUpload,
  assetUrl,
  card,
  elements,
}: {
  element: CardElement;
  mode: "template" | "release";
  /** alle Elemente der Vorlage (Auswahl fürs Nachrücken) */
  elements?: CardElement[];
  onChange: OnChange;
  /** Kartengröße in mm (Formen aus Vorlagen und SVGs an ihre Stelle setzen) */
  card?: { width: number; height: number };
  /** Bild hochladen, liefert den Dateinamen in der Vorlage */
  onUpload?: (file: File) => Promise<string | null>;
  assetUrl?: (name: string) => string;
}) {
  const set = setter(e, onChange);
  const full = mode === "template";

  return (
    <>
      <PanelGroup title={ELEMENT_LABEL[e.type]}>
        {full ? (
          <TextInput label="Name" value={e.name} onChange={set("name")} maxLength={80} />
        ) : (
          <p className="text-sm font-medium">{e.name}</p>
        )}
        {e.type === "flame" && (
          <p className="text-[13px] text-muted-foreground">
            Erscheint nur bei TH (silber) und STH (gold). Im Editor bleibt die Stelle sonst blass sichtbar.
          </p>
        )}
        {e.type === "photo" && (
          <p className="text-[13px] text-muted-foreground">Hier sitzt das Titelfoto des Releases (Vorderseite bevorzugt).</p>
        )}
        {!full && (
          <SwitchInput label="Sichtbar" checked={e.visible} onChange={set("visible")} />
        )}
      </PanelGroup>

      <PanelGroup title="Lage und Größe">
        <PropGrid>
          <NumberInput label="X" unit="mm" value={e.x} onChange={set("x")} />
          <NumberInput label="Y" unit="mm" value={e.y} onChange={set("y")} />
          <NumberInput label="Breite" unit="mm" value={e.width} onChange={set("width")} min={0.5} />
          <NumberInput label="Höhe" unit="mm" value={e.height} onChange={set("height")} min={0.5} />
          <NumberInput label="Drehung" unit="°" value={e.rotation} onChange={(v) => set("rotation")(((v % 360) + 360) % 360)} step={1} />
          {full && (
            <NumberInput
              label="Deckkraft"
              unit="%"
              value={Math.round(e.opacity * 100)}
              onChange={(v) => set("opacity")(v / 100)}
              step={5}
              min={0}
              max={100}
              digits={0}
            />
          )}
          {full && (
            <>
              <NumberInput label="Neigung X" unit="°" value={e.skewX} onChange={set("skewX")} step={1} min={-SKEW_MAX} max={SKEW_MAX} />
              <NumberInput label="Neigung Y" unit="°" value={e.skewY} onChange={set("skewY")} step={1} min={-SKEW_MAX} max={SKEW_MAX} />
            </>
          )}
        </PropGrid>
        {full && (e.skewX !== 0 || e.skewY !== 0) && (
          <p className="text-[13px] text-muted-foreground">
            Geneigt wird der Inhalt um die Mitte, der Rahmen bleibt gerade. Neigung Y −3° hebt die rechte Seite (Nr. im Serienband).
          </p>
        )}
      </PanelGroup>

      {full && elements && <FollowProps e={e} elements={elements} onChange={onChange} />}

      {e.type === "text" && <TextProps e={e} full={full} onChange={onChange} />}

      {full && e.type === "shape" && card && <ShapeProps e={e} card={card} onChange={onChange} />}

      {full && e.type === "image" && (
        <PanelGroup title="Bild">
          <AssetPicker value={e.asset} onUpload={onUpload} assetUrl={assetUrl} onChange={setter(e, onChange)("asset")} />
          <SelectInput label="Einpassen" value={e.fit} onChange={setter(e, onChange)("fit")} choices={FITS} />
        </PanelGroup>
      )}

      {full && e.type === "logo" && (
        <PanelGroup title="Logo">
          <SelectInput
            label="Logo aus der Einordnung"
            value={e.source}
            onChange={setter(e, onChange)("source")}
            choices={LOGO_SOURCES.map((s) => ({ value: s.value, label: `${s.label} ${s.placeholder}` }))}
          />
          <SegmentInput<LogoSizing>
            label="Größe"
            value={e.sizing}
            onChange={setter(e, onChange)("sizing")}
            choices={[
              { value: "height", label: "Höhe fest", title: "Höhe des Rahmens, Breite aus dem Logo" },
              { value: "frame", label: "Im Rahmen", title: "Logo in den Rahmen einpassen" },
            ]}
          />
          {e.sizing === "frame" ? (
            <SelectInput label="Einpassen" value={e.fit} onChange={setter(e, onChange)("fit")} choices={FITS} />
          ) : (
            <>
              <PropGrid>
                <SegmentInput
                  label="Anker"
                  value={e.align}
                  onChange={setter(e, onChange)("align")}
                  choices={[
                    { value: "left", label: <AlignLeft className="size-4" />, title: "Links bündig, wächst nach rechts" },
                    { value: "center", label: <AlignCenter className="size-4" />, title: "Mittig, wächst zu beiden Seiten" },
                    { value: "right", label: <AlignRight className="size-4" />, title: "Rechts bündig, wächst nach links" },
                  ]}
                />
                <NumberInput label="Höchstbreite" unit="mm" value={e.maxWidth} onChange={setter(e, onChange)("maxWidth")} min={0} />
              </PropGrid>
              <p className="text-[13px] text-muted-foreground">
                Die Höhe des Rahmens gilt für jedes Logo, die Breite ergibt sich aus dem Logo. Es darf seitlich über den Rahmen und
                das Band hinausragen. Höchstbreite 0 = ohne Grenze, breitere Logos werden kleiner.
              </p>
            </>
          )}
          <p className="text-[13px] text-muted-foreground">Die Logos kommen aus den Stammdaten. Fehlt eins, bleibt die Stelle leer.</p>
        </PanelGroup>
      )}

      {full && e.type === "photo" && (
        <PanelGroup title="Fotobereich">
          <SelectInput label="Foto einpassen" value={e.fit} onChange={setter(e, onChange)("fit")} choices={FITS} />
          <PropGrid>
            <ColorInput label="Fläche" value={e.fill} onChange={setter(e, onChange)("fill")} allowEmpty />
            <ColorInput label="Rahmen" value={e.stroke} onChange={setter(e, onChange)("stroke")} />
            <NumberInput label="Rahmen" unit="mm" value={e.strokeWidth} onChange={setter(e, onChange)("strokeWidth")} min={0} step={0.1} />
            <NumberInput label="Ecken" unit="mm" value={e.cornerRadius} onChange={setter(e, onChange)("cornerRadius")} min={0} />
            <NumberInput label="Innenabstand" unit="mm" value={e.padding} onChange={setter(e, onChange)("padding")} min={0} />
          </PropGrid>
        </PanelGroup>
      )}

      {full && (e.type === "rect" || e.type === "ellipse") && (
        <PanelGroup title="Form">
          <PropGrid>
            <ColorInput label="Fläche" value={e.fill} onChange={setter(e, onChange)("fill")} allowEmpty />
            <ColorInput label="Kontur" value={e.stroke} onChange={setter(e, onChange)("stroke")} />
            <NumberInput label="Kontur" unit="mm" value={e.strokeWidth} onChange={setter(e, onChange)("strokeWidth")} min={0} step={0.1} />
            {e.type === "rect" && (
              <NumberInput label="Ecken" unit="mm" value={e.cornerRadius} onChange={setter(e, onChange)("cornerRadius")} min={0} />
            )}
          </PropGrid>
          <p className="text-[13px] text-muted-foreground">Deckkraft der Fläche über #RRGGBBAA, z. B. #00000066.</p>
        </PanelGroup>
      )}
    </>
  );
}

const NO_FOLLOW = "-";

/** Nachrücken: unter welchem Element dieses steht */
function FollowProps({ e, elements, onChange }: { e: CardElement; elements: CardElement[]; onChange: OnChange }) {
  const choices = [
    { value: NO_FOLLOW, label: "— keins —" },
    ...elements
      .filter((o) => o.id !== e.id && !followCreatesCycle(elements, e.id, o.id))
      .map((o) => ({ value: o.id, label: o.name })),
  ];
  const target = elements.find((o) => o.id === e.follow);
  return (
    <PanelGroup title="Nachrücken">
      <SelectInput
        label="Steht unter"
        value={target ? e.follow : NO_FOLLOW}
        onChange={(v) => onChange({ follow: v === NO_FOLLOW ? "" : v }, `${e.id}.follow`)}
        choices={choices}
      />
      <p className="text-[13px] text-muted-foreground">
        {target
          ? `Ist „${target.name}“ auf der Karte leer (kein Logo, leerer Text, ausgeblendet, keine Flamme), rückt dieses Element an dessen Oberkante. Rückt „${target.name}“ selbst, wandert dieses mit. Bei den Musterwerten gelten fehlende Logos als vorhanden; ein echtes Release als Beispiel zeigt das Nachrücken.`
          : "Zum Beispiel das Serienlogo unter das Lizenzlogo: Fehlt das Lizenzlogo, rückt das Serienlogo nach oben."}
      </p>
    </PanelGroup>
  );
}

function TextProps({
  e,
  full,
  onChange,
}: {
  e: TextElement;
  full: boolean;
  onChange: OnChange;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const set = setter(e, onChange);
  const weights = (FONTS.find((f) => f.value === e.font)?.weights ?? [400, 700]).map((w) => ({ value: w, label: `${w} ${WEIGHT_LABEL[w] ?? ""}` }));

  function insert(token: string) {
    const ta = ref.current;
    const start = ta?.selectionStart ?? e.text.length;
    const end = ta?.selectionEnd ?? e.text.length;
    const next = e.text.slice(0, start) + token + e.text.slice(end);
    onChange({ text: next }, `${e.id}.insert`);
    requestAnimationFrame(() => {
      ta?.focus();
      ta?.setSelectionRange(start + token.length, start + token.length);
    });
  }

  return (
    <PanelGroup title="Text">
      <Prop label="Inhalt" htmlFor={`text-${e.id}`}>
        <Textarea
          id={`text-${e.id}`}
          ref={ref}
          rows={2}
          value={e.text}
          onChange={(ev) => set("text")(ev.target.value)}
          className="min-h-16 font-mono text-[13px]"
        />
      </Prop>
      <div className="flex flex-wrap gap-1" aria-label="Platzhalter einfügen">
        {PLACEHOLDERS.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => insert(`{${p.key}}`)}
            title={`{${p.key}} einfügen`}
            className="border px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground hover:border-primary hover:text-foreground"
          >
            {p.label}
          </button>
        ))}
      </div>
      {full && (
        <>
          <PropGrid>
            <SelectInput
              label="Schrift"
              value={e.font}
              onChange={(v) => {
                const ws = FONTS.find((f) => f.value === v)?.weights ?? [400];
                const w = ws.includes(e.fontWeight) ? e.fontWeight : ws.reduce((a, b) => (Math.abs(b - e.fontWeight) < Math.abs(a - e.fontWeight) ? b : a));
                onChange({ font: v, fontWeight: w }, `${e.id}.font`);
              }}
              choices={FONTS.map((f) => ({ value: f.value, label: f.label }))}
            />
            <SelectInput label="Schnitt" value={e.fontWeight} onChange={set("fontWeight")} choices={weights} />
            <NumberInput label="Größe" unit="pt" value={e.fontSize} onChange={set("fontSize")} min={1} max={400} />
            <ColorInput label={e.fillSource === "fixed" ? "Farbe" : "Farbe (Ersatz)"} value={e.fill} onChange={set("fill")} />
            <SelectInput<ColorSource> label="Farbquelle" value={e.fillSource} onChange={set("fillSource")} choices={COLOR_SOURCES} />
            <NumberInput label="Laufweite" unit="pt" value={e.letterSpacing} onChange={set("letterSpacing")} step={0.1} min={-20} max={50} />
            <NumberInput label="Zeilenhöhe" value={e.lineHeight} onChange={set("lineHeight")} step={0.05} min={0.5} max={3} digits={2} />
          </PropGrid>
          <PropGrid>
            <SegmentInput
              label="Ausrichtung"
              value={e.align}
              onChange={set("align")}
              choices={[
                { value: "left", label: <AlignLeft className="size-4" />, title: "Links" },
                { value: "center", label: <AlignCenter className="size-4" />, title: "Mitte" },
                { value: "right", label: <AlignRight className="size-4" />, title: "Rechts" },
              ]}
            />
            <SegmentInput
              label="Vertikal"
              value={e.verticalAlign}
              onChange={set("verticalAlign")}
              choices={[
                { value: "top", label: <AlignVerticalJustifyStart className="size-4" />, title: "Oben" },
                { value: "middle", label: <AlignVerticalJustifyCenter className="size-4" />, title: "Mitte" },
                { value: "bottom", label: <AlignVerticalJustifyEnd className="size-4" />, title: "Unten" },
              ]}
            />
          </PropGrid>
          <div className="flex flex-col gap-2">
            <SwitchInput label="Kursiv" checked={e.italic} onChange={set("italic")} />
            <SwitchInput label="Großbuchstaben" checked={e.uppercase} onChange={set("uppercase")} />
            <SwitchInput
              label="Verkleinern, bis es passt (einzeilig)"
              checked={e.shrink}
              onChange={set("shrink")}
              hint="Lange Modellnamen werden kleiner statt umzubrechen."
            />
          </div>
          <PropGrid>
            <ColorInput label="Kontur" value={e.stroke} onChange={set("stroke")} />
            <NumberInput label="Kontur" unit="mm" value={e.strokeWidth} onChange={set("strokeWidth")} min={0} step={0.1} />
          </PropGrid>
        </>
      )}
    </PanelGroup>
  );
}

const PATTERN_FITS: { value: PatternFit; label: string }[] = [
  ...FITS,
  { value: "card", label: "Wie auf der Karte (Kartenraster)" },
];

/** Form: Vorlage oder eigenes SVG, Farbe (fest oder von der Serie), Bandhintergrund, Kontur */
function ShapeProps({ e, card, onChange }: { e: ShapeElement; card: { width: number; height: number }; onChange: OnChange }) {
  const input = useRef<HTMLInputElement>(null);
  const set = setter(e, onChange);
  const ratioHeight = e.path ? round1((e.width * e.pathHeight) / e.pathWidth) : e.height;

  return (
    <PanelGroup title="Form">
      <p className="text-[13px]">
        {e.shapeName || <span className="text-muted-foreground">Noch keine Form gewählt.</span>}
      </p>
      <SelectInput
        label="Vorlage einsetzen (Lage und Größe auf der Karte)"
        value=""
        onChange={(v) => {
          const p = SHAPE_PRESETS.find((x) => x.value === v);
          if (p) onChange({ ...shapeFromPreset(p, card.width), name: e.name }, `${e.id}.preset`);
        }}
        choices={[{ value: "", label: "Vorlage wählen …" }, ...SHAPE_PRESETS.map((p) => ({ value: p.value, label: p.label }))]}
      />
      <input
        ref={input}
        type="file"
        accept="image/svg+xml,.svg"
        className="hidden"
        onChange={async (ev) => {
          const f = ev.target.files?.[0];
          ev.target.value = "";
          if (!f) return;
          try {
            onChange(shapeFromSvg(await f.text(), f.name, card, e), `${e.id}.svg`);
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "Die Form konnte nicht gelesen werden.");
          }
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()}>
          <FileUp aria-hidden />
          Eigene Form (SVG)
        </Button>
        {e.path && Math.abs(ratioHeight - e.height) >= 0.1 && (
          <Button type="button" variant="ghost" size="sm" onClick={() => set("height")(ratioHeight)} title="Höhe passend zur Breite, damit die Form nicht verzerrt">
            <Ratio aria-hidden />
            Seitenverhältnis
          </Button>
        )}
      </div>
      <p className="text-[12px] text-muted-foreground">
        SVGs im Kartenraster (Seitenverhältnis wie die Karte, z. B. aus dem alten Projekt) kommen an ihre Stelle. Alle Flächen ergeben eine Form in einer Farbe.
      </p>
      <PropGrid>
        <ColorInput label={e.fillSource === "fixed" ? "Fläche" : "Fläche (Ersatz)"} value={e.fill} onChange={set("fill")} allowEmpty />
        <SelectInput<ColorSource> label="Farbquelle" value={e.fillSource} onChange={set("fillSource")} choices={COLOR_SOURCES} />
        <ColorInput label="Kontur" value={e.stroke} onChange={set("stroke")} />
        <NumberInput label="Kontur" unit="mm" value={e.strokeWidth} onChange={set("strokeWidth")} min={0} step={0.1} />
      </PropGrid>
      {e.fillSource !== "fixed" && (
        <p className="text-[12px] text-muted-foreground">Hat die Serie keine Farbe, gilt die Ersatzfarbe. Farben der Serie: Stammdaten → Serien.</p>
      )}
      <SwitchInput label="Bandhintergrund der Serie" checked={e.pattern} onChange={set("pattern")} hint="Muster aus den Stammdaten der Serie, auf die Form zugeschnitten." />
      {e.pattern && (
        <SelectInput<PatternFit> label="Bandhintergrund einpassen" value={e.patternFit} onChange={set("patternFit")} choices={PATTERN_FITS} />
      )}
    </PanelGroup>
  );
}

/** Bild der Vorlage wählen: hochladen oder ersetzen, Vorschau */
export function AssetPicker({
  value,
  onChange,
  onUpload,
  assetUrl,
  allowRemove,
}: {
  value: string;
  onChange: (name: string) => void;
  onUpload?: (file: File) => Promise<string | null>;
  assetUrl?: (name: string) => string;
  allowRemove?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const url = value && assetUrl ? assetUrl(value) : "";

  return (
    <div className="flex items-center gap-3">
      <div className="flex size-16 shrink-0 items-center justify-center border border-dashed bg-background">
        {url ? <img src={url} alt="" className="max-h-full max-w-full object-contain" /> : <ImageUp className="size-5 text-muted-foreground" aria-hidden />}
      </div>
      <div className="flex flex-col gap-1.5">
        <input
          ref={input}
          type="file"
          accept="image/png,image/svg+xml,image/webp,image/jpeg"
          className="hidden"
          onChange={async (ev) => {
            const f = ev.target.files?.[0];
            ev.target.value = "";
            if (!f || !onUpload) return;
            setBusy(true);
            const name = await onUpload(f);
            setBusy(false);
            if (name) onChange(name);
          }}
        />
        <Button type="button" variant="outline" size="sm" disabled={busy || !onUpload} onClick={() => input.current?.click()}>
          <ImageUp aria-hidden />
          {busy ? "Lädt hoch …" : value ? "Ersetzen" : "Hochladen"}
        </Button>
        {allowRemove && value && (
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange("")}>
            <Trash2 aria-hidden />
            Entfernen
          </Button>
        )}
      </div>
    </div>
  );
}
