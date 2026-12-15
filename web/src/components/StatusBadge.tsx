import { Badge } from "@/components/ui/badge";
import { STATUS_LABEL, type Status } from "@/lib/pb";

/** Markierung für Seltenheit (TH, STH, Chase, Limitiert). „normal“ zeigt nichts. */
export function StatusBadge({ status }: { status: Status }) {
  if (status === "normal") return null;
  return <Badge variant={status}>{STATUS_LABEL[status]}</Badge>;
}

/** Markierung für ein Exemplar mit Fehler */
export function ErrorBadge() {
  return <Badge variant="error">Error</Badge>;
}
