# CLAUDE.md – HW (Hot-Wheels-Sammlung)

Private Sammlungsverwaltung für einen einzigen Benutzer. Oberfläche und Texte auf Deutsch.

**Einstieg:** `docs/projektstand.md` enthält Ziel, Stand, nächste Schritte und Stolperfallen. Zuerst lesen.

## Stack
- `web/`: React 19, TypeScript, Vite 8, Tailwind CSS v4 (Theme in `src/index.css`), TanStack Router (Code-basiert, `src/router.tsx`), TanStack Query, Motion (`motion/react`), PocketBase-JS-SDK
- `pocketbase/`: PocketBase 0.40.6, offizielles Binary. Eigene Logik nur in JS-Hooks (`pb_hooks/*.pb.js`), Schema nur über Migrationen (`pb_migrations/`)
- shadcn/ui mit Base UI (Stil `base-lyra`, Radius 0), Komponenten in `web/src/components/ui/`, Icons lucide-react. Neue Komponenten: `cd web && npx shadcn@latest add <name>`. Kein `--overwrite`: Button, Input, Select, Table, Badge u. a. sind an Design B angepasst (siehe `docs/projektstand.md` Kap. 6)

## Regeln
- **Design:** Variante B „Datenblatt“ (Farben, Schrift, Aufbau: `docs/projektstand.md` Kap. 6, Entwürfe: https://claude.ai/artifact/7YkoPcfQnbJpAcea2z5e31). Nur Dark Mode, keine Rundungen (Radius überall 0). Kein Light Mode, kein Theme-Toggle. Die Galerie zeigt die Karten aus dem Card Designer.
- **Begriffe:** Kollektion = `collections`, Serie = `series` (kann zu mehreren Kollektionen gehören, `collections`), Unterserie = `subseries` (kann zu mehreren Serien und/oder Kollektionen gehören, `series`, `collections`, z. B. DC); ein Release hat je eine, Modell = `releases.name`, Jahresnr. = `year_no`, Kollektionsnr. = `collection_no`. Die Sammlung heißt im Code `library`. Wie sie zusammenhängen (Listen filtern, Eltern übernehmen): `web/src/lib/classification.ts`. Migrationen vor `1797900000` nutzen die alten Namen (`series` = Kollektion, `subseries` = Serie, `licensors` = Unterserie).
- **Kein Benutzersystem.** Es gibt genau einen Datensatz in `owner`. Alle Collections haben die Regel `@request.auth.collectionName = "owner"`. Neue Collections bekommen dieselbe Regel.
- **Login:** nur TOTP über `/api/hw/login`. Die Session ist das httpOnly-Cookie `hw_auth`. Der authStore des SDK bleibt leer. Nicht auf `pb.authStore` setzen.
- **Dateien** sind `protected`. URLs brauchen einen File-Token (`pb.files.getToken()`).
- **Auswahllisten** (Kategorien, Kollektionen, Serien, Unterserien, Error-Typen) sind Stammdaten-Collections, keine fest codierten Listen. Feste Werte nur bei Status (normal/th/sth/chase/limited), Packungstyp, Kartentyp, Zustand.
- **JS-Hooks:** Jeder Handler läuft isoliert. Module innerhalb des Handlers laden: `require(\`${__hooks}/lib/…\`)`. Typen stehen in `data/dev/pb_data/types.d.ts`.
- `pocketbase/pb_hooks/lib/totp.js` ist gegen RFC-Testvektoren getestet. Nach jeder Änderung `npm test` und `npm run test:e2e` ausführen.
- **Versionierung:** Nach jedem abgeschlossenen Schritt und jedem bestandenen Test: Doku nachziehen (`docs/projektstand.md`), committen und pushen. Ein Commit pro Schritt, damit sich jede Änderung einzeln zurücknehmen lässt.
- Keine Secrets ins Repo. `data/` und `ssh-config/` sind ignoriert.

## Befehle (im Dev-Container, `/docker/dev_hw`)
- `hw <befehl>` = pocketbase mit Dev-Pfaden, z. B. `hw totp status`, `hw migrate create name`
- `cd web && npm run typecheck`
- `npm test` · `npm run test:e2e`
- App: http://192.168.10.50:8108 · Admin: http://192.168.10.50:8108/_/

## Deploy
Auf dem Unraid-Host (nicht im Dev-Container): `cd /mnt/disk4/Websites/dev_hw && ./deploy.sh`. Das Skript braucht einen sauberen Stand auf `main`.

## Fachliche Grundlage
- `docs/feldkatalog.md`: alle Felder der Eingabemasken, drei Ebenen (Stammdaten → Release → Exemplar)
- `docs/architektur.md`: Entscheidungen zu Stack, Login, Betrieb und Design
- `docs/projektstand.md`: Gesamtstand, Roadmap, Stolperfallen
