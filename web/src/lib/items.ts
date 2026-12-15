// Exemplar (das physische Stück) und seine Fotos. Felder laut
// docs/feldkatalog.md Kap. 4, Schema in pocketbase/pb_migrations/.

import { queryOptions } from "@tanstack/react-query";
import type { RecordModel } from "pocketbase";
import { z } from "zod";
import { pb } from "@/lib/pb";
import type { Choice } from "@/lib/releases";

export type ItemRecord = RecordModel & {
  release: string;
  packaging: "sealed" | "opened" | "loose";
  card_condition: string;
  car_condition: string;
  is_error: boolean;
  error_types: string[];
  error_note: string;
  serial_no: string;
  purchase_date: string;
  price: number;
  source: string;
  location: string;
  note: string;
};

export type PhotoRecord = RecordModel & {
  item: string;
  file: string;
  role: string;
  sort: number;
};

export const PACKAGING: Choice[] = [
  { value: "sealed", label: "Originalverpackt" },
  { value: "opened", label: "Geöffnet" },
  { value: "loose", label: "Lose" },
];

export const CONDITIONS: Choice[] = [
  { value: "mint", label: "Mint" },
  { value: "near_mint", label: "Near Mint" },
  { value: "good", label: "Gut" },
  { value: "damaged", label: "Beschädigt" },
];

export const PHOTO_ROLES: Choice[] = [
  { value: "front", label: "Vorderseite" },
  { value: "back", label: "Rückseite" },
  { value: "detail", label: "Detail" },
  { value: "error", label: "Error" },
  { value: "loose", label: "Lose" },
  { value: "other", label: "Sonstiges" },
];

export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/avif"];
export const PHOTO_MAX = 25 * 1024 * 1024;

export const labelOf = (choices: Choice[], value: string) => choices.find((c) => c.value === value)?.label ?? "";

// ---------------------------------------------------------------------------
// Formular
// ---------------------------------------------------------------------------

const text = (max: number) => z.string().trim().max(max, `Höchstens ${max} Zeichen.`);

export const itemSchema = z.object({
  packaging: z.enum(["sealed", "opened", "loose"], { message: "Bitte wählen." }),
  card_condition: z.string(),
  car_condition: z.string(),
  is_error: z.boolean(),
  error_types: z.array(z.string()),
  error_note: text(5000),
  serial_no: text(40),
  purchase_date: z.string().refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), "Datum ungültig."),
  // Betrag mit Komma oder Punkt, höchstens zwei Nachkommastellen
  price: z
    .string()
    .trim()
    .refine((v) => v === "" || /^\d{1,7}([.,]\d{1,2})?$/.test(v), "Betrag wie 12,50 eingeben."),
  source: text(200),
  location: z.string(),
  note: text(5000),
});

export type ItemValues = z.infer<typeof itemSchema>;

export function toItemValues(r?: ItemRecord): ItemValues {
  return {
    packaging: r?.packaging ?? "sealed",
    card_condition: r?.card_condition ?? "",
    car_condition: r?.car_condition ?? "",
    is_error: !!r?.is_error,
    error_types: r?.error_types ?? [],
    error_note: r?.error_note ?? "",
    serial_no: r?.serial_no ?? "",
    // PocketBase liefert "2026-12-15 00:00:00.000Z"
    purchase_date: r?.purchase_date ? r.purchase_date.slice(0, 10) : "",
    price: r?.price ? String(r.price).replace(".", ",") : "",
    source: r?.source ?? "",
    location: r?.location ?? "",
    note: r?.note ?? "",
  };
}

export function toItemPayload(v: ItemValues, releaseId: string): Record<string, unknown> {
  return {
    release: releaseId,
    packaging: v.packaging,
    // Lose Autos haben keine Karte mehr
    card_condition: v.packaging === "loose" ? "" : v.card_condition,
    car_condition: v.car_condition,
    is_error: v.is_error,
    error_types: v.is_error ? v.error_types : [],
    error_note: v.is_error ? v.error_note.trim() : "",
    serial_no: v.serial_no.trim(),
    // Mitternacht UTC: so bleibt das Datum beim Zurücklesen unverändert
    purchase_date: v.purchase_date ? `${v.purchase_date} 00:00:00.000Z` : "",
    price: v.price ? Number(v.price.replace(",", ".")) : 0,
    source: v.source.trim(),
    location: v.location,
    note: v.note.trim(),
  };
}

export function formatPrice(n: number): string {
  return n.toLocaleString("de-DE", { style: "currency", currency: "EUR" });
}

export function formatDate(d: string): string {
  if (!d) return "";
  const [y, m, day] = d.slice(0, 10).split("-");
  return `${day}.${m}.${y}`;
}

// ---------------------------------------------------------------------------
// Abfragen. Schlüssel ["items", releaseId, …] → ein invalidate trifft Liste und Anzahl.
// ---------------------------------------------------------------------------

export const itemsQuery = (releaseId: string) =>
  queryOptions({
    queryKey: ["items", releaseId, "list"],
    queryFn: () =>
      pb.collection("items").getFullList<ItemRecord>({
        filter: pb.filter("release = {:id}", { id: releaseId }),
        sort: "created",
      }),
    staleTime: 10_000,
  });

export const photosQuery = (releaseId: string) =>
  queryOptions({
    queryKey: ["items", releaseId, "photos"],
    queryFn: () =>
      pb.collection("item_photos").getFullList<PhotoRecord>({
        filter: pb.filter("item.release = {:id}", { id: releaseId }),
        sort: "sort,created",
      }),
    staleTime: 10_000,
  });
