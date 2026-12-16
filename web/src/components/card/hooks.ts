// Gemeinsame Hooks des Card Designers (Vorlagen-Editor und Karte je Release).

import { useEffect, useRef, useState } from "react";
import { round1, usedAssets, type CardData, type CardElement, type CardSpec } from "@/lib/card/model";
import { loadCardImages, type CardImages } from "@/lib/card/render";
import { ensureFonts } from "@/lib/card/fonts";

/**
 * Bilder (Vorlage, Logos, Foto) und Schriften laden, sobald sich die
 * verwendeten ändern. Verschieben oder Umfärben löst kein Neuladen aus.
 */
export function useCardImages(spec: CardSpec, data: CardData, assetUrl: (name: string) => string, token: string | undefined) {
  const [images, setImages] = useState<CardImages>({ assets: {}, logos: {} });
  const def = spec.definition;
  const loadKey = [
    token ? "t" : "",
    [...usedAssets(def)].sort().join("|"),
    def.elements.filter((e) => e.type === "text").map((e) => `${e.font}/${e.fontWeight}/${e.italic}`).sort().join("|"),
    JSON.stringify(data.logos),
    data.photo,
    def.elements.some((e) => e.type === "shape" && e.pattern) ? data.collection.pattern : "",
  ].join("#");
  const latest = useRef({ spec, data, assetUrl });
  latest.current = { spec, data, assetUrl };
  useEffect(() => {
    if (!token) return;
    let off = false;
    const { spec: s, data: d, assetUrl: url } = latest.current;
    Promise.all([loadCardImages(s, d, url), ensureFonts(s.definition)]).then(([imgs]) => {
      if (!off) setImages(imgs);
    });
    return () => {
      off = true;
    };
  }, [loadKey]);
  return images;
}

export interface CardKeyActions {
  selected: CardElement | null;
  undo: () => void;
  redo: () => void;
  deselect: () => void;
  move: (id: string, x: number, y: number) => void;
  /** nur im Vorlagen-Editor */
  remove?: (id: string) => void;
  duplicate?: (id: string) => void;
}

/**
 * Tastatur: Strg+Z / Strg+Umschalt+Z / Strg+Y, Pfeile 0,5 mm (Umschalt 5 mm),
 * Esc hebt die Auswahl auf, Entf löscht, Strg+D dupliziert. Nicht in
 * Eingabefeldern, Dialogen und Menüs.
 */
export function useCardKeys(actions: CardKeyActions) {
  const ref = useRef(actions);
  ref.current = actions;
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable], [role=dialog], [role=listbox], [role=menu]")) return;
      const k = ref.current;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && key === "z") {
        e.preventDefault();
        if (e.shiftKey) k.redo();
        else k.undo();
      } else if (mod && key === "y") {
        e.preventDefault();
        k.redo();
      } else if (!k.selected) {
        return;
      } else if (mod && key === "d" && k.duplicate) {
        e.preventDefault();
        k.duplicate(k.selected.id);
      } else if ((e.key === "Delete" || e.key === "Backspace") && k.remove) {
        e.preventDefault();
        k.remove(k.selected.id);
      } else if (e.key === "Escape") {
        k.deselect();
      } else if (e.key.startsWith("Arrow") && !k.selected.locked) {
        e.preventDefault();
        const step = e.shiftKey ? 5 : 0.5;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        k.move(k.selected.id, round1(k.selected.x + dx), round1(k.selected.y + dy));
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
