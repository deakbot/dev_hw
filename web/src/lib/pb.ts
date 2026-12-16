import PocketBase from "pocketbase";

// Gleiche Origin wie die App. Die Anmeldung läuft über das httpOnly-Cookie
// (siehe pocketbase/pb_hooks/auth.pb.js), der authStore des SDK bleibt leer.
export const pb = new PocketBase("/");

// Mehrere gleichzeitige Anfragen (z. B. Live-Suche) nicht gegenseitig abbrechen
pb.autoCancellation(false);

export type Status = "normal" | "th" | "sth" | "chase" | "limited";

export const STATUS_LABEL: Record<Status, string> = {
  normal: "Normal",
  th: "TH",
  sth: "STH",
  chase: "Chase",
  limited: "Limitiert",
};

export interface Named {
  id: string;
  name: string;
}

export interface Release {
  id: string;
  name: string;
  year: number;
  toy_number: string;
  year_no: number;
  year_total: number;
  collection_no: number;
  collection_total: number;
  status: Status;
  body_color: string;
  category: string;
  collection: string;
  expand?: {
    category?: Named;
    collection?: Named;
  };
}
