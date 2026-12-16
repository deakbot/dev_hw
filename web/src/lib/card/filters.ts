// Card Designer: welche Releases eine Kartenvorschau brauchen bzw. von einer
// Änderung betroffen sind. PocketBase-Filter, ohne Abhängigkeiten
// (Tests: pocketbase/tests/cards.e2e.mjs).

/** Releases mit Karte: eigene Vorlage, Vorlage der Kollektion oder eine alte Vorschau (wird dann entfernt) */
export const WITH_CARD = `(card_template != "" || collection.card_template != "" || card_preview != "")`;

/** Felder im Release, deren Stammdaten auf der Karte erscheinen (Name, Logo) */
export const CARD_SOURCES: Record<string, string> = {
  categories: "category",
  collections: "collection",
  series: "series",
  subseries: "subseries",
};

function id(v: string): string {
  if (!/^[a-z0-9]+$/.test(v)) throw new Error(`Ungültige ID: ${v}`);
  return v;
}

/** Releases, deren Karte diese Vorlage verwendet (eigene oder über die Kollektion) */
export function usingTemplate(templateId: string): string {
  const t = id(templateId);
  return `(card_template = "${t}" || (card_template = "" && collection.card_template = "${t}"))`;
}

/** Releases, die auf einen Stammdatensatz verweisen ("" = Collection ohne Einfluss auf die Karte) */
export function referencing(collection: string, recordId: string): string {
  const field = CARD_SOURCES[collection];
  return field ? `${field} = "${id(recordId)}"` : "";
}

/** Bedingung und WITH_CARD verknüpfen */
export function withCard(filter: string): string {
  return filter ? `(${filter}) && ${WITH_CARD}` : WITH_CARD;
}
