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
  collector_no: number;
  collector_total: number;
  series_no: number;
  series_total: number;
  status: Status;
  body_color: string;
  category: string;
  series: string;
  expand?: {
    category?: Named;
    series?: Named;
  };
}
