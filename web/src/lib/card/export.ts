// Card Designer: Ausgabe einer Karte als Datei.
//   PNG   300 dpi, Auflösung in der Datei (pHYs) → druckt in Originalgröße
//   PDF   Seite exakt in mm, die Karte als 300-dpi-Bild darauf
//   Vorschau für Galerie und Vorlagenliste (WebP, kleiner)

import type { CardData, CardSpec } from "@/lib/card/model";
import { ensureFonts } from "@/lib/card/fonts";
import { canvasToBlob, renderToCanvas, type CardImages } from "@/lib/card/render";
import { withDpi } from "@/lib/card/png";

export const EXPORT_DPI = 300;
const MM_PER_INCH = 25.4;

async function pngBytes(spec: CardSpec, data: CardData, images: CardImages, dpi: number): Promise<Uint8Array> {
  await ensureFonts(spec.definition);
  const canvas = renderToCanvas(spec, data, images, dpi / MM_PER_INCH);
  const blob = await canvasToBlob(canvas, "image/png");
  return withDpi(new Uint8Array(await blob.arrayBuffer()), dpi);
}

export async function cardPng(spec: CardSpec, data: CardData, images: CardImages): Promise<Blob> {
  return new Blob([await pngBytes(spec, data, images, EXPORT_DPI) as BlobPart], { type: "image/png" });
}

export async function cardPdf(spec: CardSpec, data: CardData, images: CardImages, title: string): Promise<Blob> {
  const [{ PDFDocument }, png] = await Promise.all([import("pdf-lib"), pngBytes(spec, data, images, EXPORT_DPI)]);
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  doc.setCreator("HW/DB Card Designer");
  const pt = (mm: number) => (mm / MM_PER_INCH) * 72;
  const page = doc.addPage([pt(spec.width), pt(spec.height)]);
  const img = await doc.embedPng(png);
  page.drawImage(img, { x: 0, y: 0, width: pt(spec.width), height: pt(spec.height) });
  return new Blob([(await doc.save()) as BlobPart], { type: "application/pdf" });
}

/** Vorschaubild, pxPerMm 6 ≈ 650 × 990 px bei einer Long Card */
export async function cardPreview(spec: CardSpec, data: CardData, images: CardImages, pxPerMm = 6): Promise<File> {
  await ensureFonts(spec.definition);
  const canvas = renderToCanvas(spec, data, images, pxPerMm);
  // Safari kann kein WebP erzeugen und liefert dann PNG
  const blob = await canvasToBlob(canvas, "image/webp", 0.9);
  const ext = blob.type === "image/webp" ? "webp" : "png";
  return new File([blob], `karte.${ext}`, { type: blob.type });
}

export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
