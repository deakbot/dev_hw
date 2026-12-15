// Schriften für die Karten. Barlow Condensed kommt dem schmalen, kräftigen
// Schriftbild der Blisterkarten nahe. Die Dateien werden nur mit dem Card
// Designer geladen.
import "@fontsource/barlow-condensed/400.css";
import "@fontsource/barlow-condensed/500.css";
import "@fontsource/barlow-condensed/600.css";
import "@fontsource/barlow-condensed/700.css";
import "@fontsource/barlow-condensed/800.css";
import "@fontsource/barlow-condensed/900.css";
import "@fontsource/barlow-condensed/400-italic.css";
import "@fontsource/barlow-condensed/600-italic.css";
import "@fontsource/barlow-condensed/700-italic.css";
import "@fontsource/barlow-condensed/800-italic.css";
import "@fontsource/barlow-condensed/900-italic.css";
import type { CardDefinition } from "@/lib/card/model";

export const FONTS: { value: string; label: string; weights: number[] }[] = [
  { value: "Barlow Condensed", label: "Barlow Condensed", weights: [400, 500, 600, 700, 800, 900] },
  { value: "IBM Plex Sans Variable", label: "IBM Plex Sans", weights: [400, 500, 600, 700] },
  { value: "IBM Plex Mono", label: "IBM Plex Mono", weights: [400, 500] },
  { value: "Arial", label: "Arial (System)", weights: [400, 700] },
];

export const WEIGHT_LABEL: Record<number, string> = {
  400: "Normal",
  500: "Medium",
  600: "Halbfett",
  700: "Fett",
  800: "Extrafett",
  900: "Black",
};

/** CSS-Schriftangabe ohne Größe, z. B. "italic 800" */
export function fontStyle(italic: boolean, weight: number): string {
  return `${italic ? "italic " : ""}${weight}`;
}

/**
 * Alle Schriften der Definition laden. Canvas zeichnet sonst mit der
 * Ersatzschrift, und die Karte sieht beim ersten Mal anders aus.
 */
export async function ensureFonts(def: CardDefinition): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return;
  const wanted = new Set<string>();
  for (const e of def.elements) {
    if (e.type === "text") wanted.add(`${fontStyle(e.italic, e.fontWeight)} 16px "${e.font}"`);
  }
  await Promise.all([...wanted].map((f) => document.fonts.load(f).catch(() => [])));
}
