import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Konva from "konva";
import { round1, type CardData, type CardSpec, type ElementBase } from "@/lib/card/model";
import { buildCard, cardShifts, type CardImages } from "@/lib/card/render";
import { anchorAxes, anchorsX, anchorsY, elementBox, outlineEdges, snapAxis, snapLines } from "@/lib/card/snap";
import { cn } from "@/lib/utils";

const PAD = 24;
const ACCENT = "#3D9BFF";
/** Fangbereich in Bildschirmpixeln */
const SNAP_PX = 6;
const ROTATION_SNAPS = [0, 90, 180, 270];

/** Cmd (Mac) bzw. Strg setzt das Fangen aus */
const noSnap = (evt: MouseEvent | TouchEvent | undefined) => !!evt && (evt.ctrlKey || evt.metaKey);

export type GeometryPatch = Partial<Pick<ElementBase, "x" | "y" | "width" | "height" | "rotation">>;

/**
 * Zeichenfläche des Card Designers. Die Karte wird bei jeder Änderung neu
 * aufgebaut (wenige Dutzend Elemente). Ziehen und Transformieren melden
 * erst am Ende die neuen Werte in mm.
 *
 * Fangen (lib/card/snap.ts): beim Ziehen die umschließende Box des Elements,
 * beim Größe-Ändern der gezogene Griff, jeweils an Kartenrand und -mitte,
 * Kanten und Mitten der anderen sichtbaren Elemente und geraden Kanten der
 * Kontur. Nachgerückte Elemente stehen an ihrer verschobenen Stelle; die
 * Verschiebung wird beim Melden wieder abgezogen. Drehen rastet bei 0/90/180/270°, mit Umschalt in 15°-Schritten
 * (Konva). Cmd/Strg setzt das Fangen aus.
 *
 * zoom 1 = Karte passt in die Fläche.
 */
export function CardStage({
  spec,
  data,
  images,
  selectedId,
  zoom,
  onSelect,
  onChange,
  className,
}: {
  spec: CardSpec;
  data: CardData;
  images: CardImages;
  selectedId: string | null;
  zoom: number;
  onSelect: (id: string | null) => void;
  onChange: (id: string, patch: GeometryPatch) => void;
  className?: string;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });

  // Aktuelle Rückrufe, ohne die Karte bei jedem Rendern neu aufzubauen
  const cb = useRef({ onSelect, onChange });
  cb.current = { onSelect, onChange };

  useEffect(() => {
    const el = boxRef.current!;
    const ro = new ResizeObserver(([entry]) => {
      const r = entry.contentRect;
      setBox((b) => (b.w === r.width && b.h === r.height ? b : { w: r.width, h: r.height }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const stage = new Konva.Stage({ container: hostRef.current!, width: 1, height: 1 });
    stage.add(new Konva.Layer());
    stage.on("click tap", (e) => {
      if (!e.target.findAncestor(".element", true) && !e.target.findAncestor("Transformer", true)) {
        cb.current.onSelect(null);
      }
    });
    stageRef.current = stage;
    return () => {
      stage.destroy();
      stageRef.current = null;
    };
  }, []);

  const fit = box.w > 0 && box.h > 0 ? Math.max(0.5, Math.min((box.w - 2 * PAD) / spec.width, (box.h - 2 * PAD) / spec.height)) : 0;
  const scale = fit * zoom;

  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage || !scale) return;
    const layer = stage.getLayers()[0];
    const W = spec.width;
    const H = spec.height;
    stage.size({
      width: Math.max(box.w, Math.ceil(W * scale + 2 * PAD)),
      height: Math.max(box.h, Math.ceil(H * scale + 2 * PAD)),
    });
    const ox = Math.round((stage.width() - W * scale) / 2);
    const oy = Math.round((stage.height() - H * scale) / 2);

    layer.destroyChildren();
    const outline = spec.definition.outline;
    layer.add(new Konva.Rect({
      x: ox - 1,
      y: oy - 1,
      width: W * scale + 2,
      height: H * scale + 2,
      stroke: "#1F2833",
      strokeWidth: 1,
      dash: outline ? [4, 4] : undefined,
      listening: false,
    }));
    // Was über Umriss bzw. Kartenrand hinausragt, blass darunter
    const ghost = buildCard(spec, data, images, { editing: false, clip: false });
    ghost.setAttrs({ x: ox, y: oy, scaleX: scale, scaleY: scale, opacity: 0.18, listening: false });
    layer.add(ghost);
    const card = buildCard(spec, data, images, { editing: true });
    card.position({ x: ox, y: oy });
    card.scale({ x: scale, y: scale });
    layer.add(card);
    if (outline) {
      layer.add(new Konva.Path({
        data: outline.path,
        x: ox - outline.x * (W / outline.width) * scale,
        y: oy - outline.y * (H / outline.height) * scale,
        scaleX: (W / outline.width) * scale,
        scaleY: (H / outline.height) * scale,
        stroke: "#8A97A8",
        strokeWidth: 1,
        strokeScaleEnabled: false,
        listening: false,
      }));
    }

    const elementOf = (id: string) => spec.definition.elements.find((e) => e.id === id);
    // Nachrücken: angezeigte Lage = Vorlage + Verschiebung
    const shifts = cardShifts(spec, data, images);
    const shiftOf = (id: string) => shifts.get(id) ?? 0;

    card.on("click tap", (e) => {
      const g = e.target.findAncestor(".element", true);
      if (g) cb.current.onSelect(g.id());
    });
    card.on("dragstart", (e) => {
      if (e.target.id() !== selectedId) cb.current.onSelect(e.target.id());
    });

    // Fangen
    const guides = new Konva.Group({ listening: false });
    layer.add(guides);
    const tol = SNAP_PX / scale;
    const outlineLines = outline ? outlineEdges(outline, W, H) : null;
    const linesFor = (id: string) =>
      snapLines(
        W,
        H,
        spec.definition.elements.filter((e) => e.visible && e.id !== id).map((e) => elementBox({ ...e, y: e.y + shiftOf(e.id) })),
        outlineLines,
      );
    const showGuides = (x: number | null, y: number | null) => {
      guides.destroyChildren();
      if (x !== null) {
        guides.add(new Konva.Line({ points: [ox + x * scale, 0, ox + x * scale, stage.height()], stroke: ACCENT, strokeWidth: 1, dash: [4, 4] }));
      }
      if (y !== null) {
        guides.add(new Konva.Line({ points: [0, oy + y * scale, stage.width(), oy + y * scale], stroke: ACCENT, strokeWidth: 1, dash: [4, 4] }));
      }
    };

    card.on("dragmove", (e) => {
      const n = e.target;
      const el = elementOf(n.id());
      if (!el || noSnap(e.evt)) return showGuides(null, null);
      const lines = linesFor(el.id);
      const b = elementBox({ ...el, x: n.x(), y: n.y() });
      const sx = snapAxis(anchorsX(b), lines.xs, tol);
      const sy = snapAxis(anchorsY(b), lines.ys, tol);
      if (sx) n.x(n.x() + sx.delta);
      if (sy) n.y(n.y() + sy.delta);
      showGuides(sx?.line ?? null, sy?.line ?? null);
    });
    card.on("dragend", (e) => {
      showGuides(null, null);
      const n = e.target;
      cb.current.onChange(n.id(), { x: round1(n.x()), y: round1(n.y() - shiftOf(n.id())) });
    });

    const node = selectedId ? card.findOne<Konva.Group>(`#${selectedId}`) : undefined;
    const sel = selectedId ? elementOf(selectedId) : undefined;
    if (node && sel) {
      const tr = new Konva.Transformer({
        nodes: [node],
        resizeEnabled: !sel.locked,
        rotateEnabled: !sel.locked,
        keepRatio: false,
        flipEnabled: false,
        ignoreStroke: true,
        rotationSnaps: ROTATION_SNAPS,
        rotationSnapTolerance: 4,
        anchorSize: 8,
        anchorCornerRadius: 0,
        anchorStroke: ACCENT,
        anchorFill: "#07090C",
        borderStroke: sel.locked ? "#8A97A8" : ACCENT,
        borderDash: sel.locked ? [4, 4] : undefined,
        rotateAnchorOffset: 24,
        boundBoxFunc: (oldBox, newBox) => (Math.abs(newBox.width) < 4 || Math.abs(newBox.height) < 4 ? oldBox : newBox),
      });
      // Griff fangen: Kartenkoordinaten (mm) ↔ Bildschirm (Stage)
      tr.anchorDragBoundFunc((_old, pos, evt) => {
        const anchor = tr.getActiveAnchor() ?? "";
        const off = noSnap(evt);
        if (anchor.startsWith("rotater")) {
          tr.rotationSnaps(off ? [] : ROTATION_SNAPS);
          return pos;
        }
        const axes = anchorAxes(anchor, sel.rotation);
        if (off || (!axes.x && !axes.y)) {
          showGuides(null, null);
          return pos;
        }
        const lines = linesFor(sel.id);
        const sx = axes.x ? snapAxis([(pos.x - ox) / scale], lines.xs, tol) : null;
        const sy = axes.y ? snapAxis([(pos.y - oy) / scale], lines.ys, tol) : null;
        showGuides(sx?.line ?? null, sy?.line ?? null);
        return {
          x: sx ? ox + sx.line * scale : pos.x,
          y: sy ? oy + sy.line * scale : pos.y,
        };
      });
      tr.on("transformend", () => {
        showGuides(null, null);
        cb.current.onChange(sel.id, {
          x: round1(node.x()),
          y: round1(node.y() - shiftOf(sel.id)),
          rotation: round1(((node.rotation() % 360) + 360) % 360),
          width: Math.max(0.5, round1(sel.width * node.scaleX())),
          height: Math.max(0.5, round1(sel.height * node.scaleY())),
        });
      });
      layer.add(tr);
    }
    layer.batchDraw();
  }, [spec, data, images, selectedId, scale, box.w, box.h]);

  return (
    <div ref={boxRef} className={cn("relative min-h-0 overflow-auto bg-background", className)}>
      <div ref={hostRef} className="absolute top-0 left-0" />
    </div>
  );
}
