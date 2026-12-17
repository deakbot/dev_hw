# HW – Projektstand und Übergabe

Stand: 16.12.2026 · Repo: `github.com/deakbot/dev_hw` (privat, Branch `main`)

Diese Datei fasst alles zusammen, was bisher entschieden, gebaut und getestet wurde, und was als Nächstes kommt. Sie ist der Einstieg für die Weiterarbeit in VS Code (Remote-SSH in den Dev-Container). Ergänzend gibt es:
- `CLAUDE.md`: Regeln für die Arbeit am Code
- `docs/feldkatalog.md`: alle Felder der Eingabemasken
- `docs/architektur.md`: Entscheidungen zu Stack, Login, Betrieb und Design
- `README.md`: Einrichtung und Befehle

---

## 1. Ziel

Eine private Web-App zur Verwaltung der **eigenen** Hot-Wheels-Sammlung unter **https://hw.deak.it**.

Anforderungen (vom Auftraggeber):
- **Keine fest vorgegebenen Reihen.** Kategorien (Mainline, Premium, Collectors …), Kollektionen und Serien werden selbst angelegt.
- **TH und STH** sind feste Merkmale. Dazu kommen Chase und Limitiert.
- **Mehrere Exemplare** pro Auto. Ein Exemplar kann als **Error** gekennzeichnet werden (mit Error-Typen, Beschreibung und Fotos).
- **Bilder hochladen** (Fotos je Exemplar, Logos je Einordnung).
- **Logos** für jeden Bereich der Einordnung: Kategorie, Kollektion, Serie, Unterserie.
- **Unterserie** als eigene Achse, z. B. DC. Händler werden nicht gebraucht (entfallen am 15.12.2026). Marken, Lackarten, Radtypen und Lagerorte entfallen (16.12.2026); die Marke steckt im Modell.
- **Card Designer:** Die Blisterkarten haben sich von Jahr zu Jahr verändert. Vorlagen werden selbst gestaltet (Grundform fast gleich, je Release anpassbar). Die Karte wird in der App angezeigt und als PNG/PDF **in Originalgröße** exportiert.
- **Die Galerie zeigt die Karten aus dem Card Designer.**
- **Live-Suche mit Debounce** und **Filter nach allen Kriterien**.
- Nur die eigene Sammlung: keine Wunschliste, keine importierten Checklisten oder Fremddaten.
- **Ein Benutzer, keine Benutzerverwaltung, alles hinter dem Login.** Login **nur per TOTP** (Code aus Bitwarden).

---

## 2. Infrastruktur

| Was | Wert |
|---|---|
| Server | Unraid 7.4.1 auf `192.168.10.50`, Docker 29.8, Compose v2.40 |
| Code | `/mnt/disk4/Websites/dev_hw` (dieses Repo) → im Dev-Container `/docker/dev_hw` |
| Dev-Daten | `dev_hw/data/dev/pb_data` (nicht im Git) |
| Prod-Daten | `/mnt/disk4/Websites/prod_hw/pb_data` (außerhalb des Repos, für den Dev-Container unsichtbar) |
| Dev-Container | `hw-dev`: SSH **2233**, Vite **8108** (nur LAN/NetBird), PocketBase intern 8090 |
| Prod-Container | `hw-prod`: Port **8106** → NPM-Host `hw.deak.it` → Cloudflare Tunnel |
| Proxy-Kette | Cloudflare Tunnel (`cloudflared`) → Nginx Proxy Manager → Container. TLS endet bei Cloudflare, NPM-Hosts haben kein Zertifikat |
| Backup | vorhandenes User-Script sichert alle Websites (`dev_hw` und `prod_hw`) auf die UNAS |
| GitHub | Account `deakbot`. Der Host selbst hat keinen GitHub-Schlüssel. Im Dev-Container liegt er über `devhome-boti` (`~/.ssh/github_vps`). Git-Arbeit daher im Container |

### SSH-Eintrag für VS Code (`~/.ssh/config` auf dem Mac)

```
Host hw-dev dev_hw
    HostName 192.168.10.50
    Port 2233
    User root
    IdentityFile ~/.ssh/id_ed25519
    ServerAliveInterval 60
    ServerAliveCountMax 3
```

In VS Code: „Remote-SSH: Connect to Host…“ → `hw-dev` → Ordner `/docker/dev_hw` öffnen (oder `hw.code-workspace`).
Der Schlüssel muss in `dev_hw/ssh-config/authorized_keys` stehen. Die Datei wurde von safe-sleep übernommen, enthält also dieselben Schlüssel.

---

## 3. Stack

| Teil | Technik (Version im Repo) |
|---|---|
| App | React 19.3, TypeScript 7, Vite 8.4 (SPA) |
| Styling | Tailwind CSS 4.3 (Theme in `web/src/index.css`), shadcn/ui mit Base UI 1.9 (Stil `base-lyra`), Motion 15 (`motion/react`), lucide-react, IBM Plex über Fontsource |
| Routing/Daten | TanStack Router 1.171 (Code-basiert, `web/src/router.tsx`), TanStack Query 5.108, PocketBase-JS-SDK 0.29 |
| Backend | PocketBase **0.40.6**, offizielles Binary, SHA-256 im Dockerfile gepinnt. Eigene Logik in JS-Hooks, Schema als JS-Migrationen |
| Laufzeit | Node 24 im Dev-Container, Alpine im Prod-Image |
| Formulare | React Hook Form + Zod 4, Meldungen mit sonner (fest dunkel) |
| Card Designer | Konva 10 (imperativ, ohne react-konva), pdf-lib für PDF, Barlow Condensed als Kartenschrift. Alles per Lazy Load nur unter `/karten` |

Warum JS-Hooks statt einer Go-Erweiterung: Sie laufen mit dem offiziellen Binary, brauchen keinen Compile-Schritt und laden im Dev-Container bei Änderungen sofort neu. Die TOTP-Prüfung (HMAC-SHA-1) ist selbst implementiert und gegen die RFC-Testvektoren getestet, weil die JSVM kein SHA-1 bietet.

---

## 4. Login (fertig, getestet)

- `POST /api/hw/login {code}` prüft den TOTP-Code (SHA-1, 30 s, **8 Stellen**, die Bitwarden nachweislich korrekt erzeugt) und setzt das httpOnly-Cookie `hw_auth` (Secure in Prod, SameSite=Strict, 30 Tage).
- Eine Middleware (Priorität -1021) setzt das Cookie als Authorization-Header, bevor PocketBase das Token prüft (Priorität -1020). Der authStore des SDK bleibt leer.
- Schutz:
  - Nach 5 Fehlversuchen greift eine globale Sperre: 1 min, bei jedem weiteren Fehlversuch doppelt so lang, max. 24 h.
  - Jeder Code gilt nur einmal (Replay-Schutz).
  - Rate-Limit auf der Login-Route.
- `POST /api/hw/logout`, `POST /api/hw/logout-all` (erneuert den Token-Key), `GET /api/hw/session`
- Das Admin-UI `/_/` und der Superuser-Login liefern 404, sobald Proxy-Header da sind (`HW_ADMIN_LAN_ONLY=1` in Prod). Erreichbar nur direkt: Prod `http://192.168.10.50:8106/_/`, Dev `http://192.168.10.50:8108/_/`.
- CLI: `hw totp init [6|8]`, `hw totp activate <code>`, `hw totp status`, `hw totp unlock`. `hw` = pocketbase mit den Container-Pfaden.
- Dateien: `pocketbase/pb_hooks/auth.pb.js`, `cli.pb.js`, `lib/auth.js`, `lib/totp.js`

**Stand Dev:** TOTP aktiv (8 Stellen, Bitwarden-Eintrag „HW dev“), Superuser angelegt, Login in der App funktioniert.

---

## 5. Datenmodell (Migrationen in `pocketbase/pb_migrations/`)

Alle Collections haben die Regel `@request.auth.collectionName = "owner"`.

| Collection | Inhalt |
|---|---|
| `owner` | Auth-Collection mit genau einem Datensatz, Passwort-Login aus. Token gilt 30 Tage |
| `auth_state` | TOTP-Secret, Stellen, letzter Schritt, Fehlversuche, Sperre (nur Superuser) |
| `categories` | Name, **logo**, Farbe, Sortierung, Notiz |
| `collections` | Kollektion: Name, **logo**, Kategorie, Jahr, Größe, Kartenvorlage, Notiz, für die Karte: `band_color`, `text_color` (#RRGGBB oder leer), `band_pattern` (Bandhintergrund, geschützt) |
| `series` | Serie: Name, **logo**, Kollektionen (`collections`, mehrfach, optional), Jahr, Notiz |
| `subseries` | Unterserie: Name, **logo**, Serien (`series`, mehrfach, optional), Kollektionen (`collections`, mehrfach, optional), Sortierung, Notiz |
| `error_types` | Auswahlliste (Name, Sortierung) |
| `card_templates` | Name, Kartentyp, Kategorie, Jahre, Breite/Höhe in mm, `definition` (JSON), Vorschau, **`assets`** (Bilder der Vorlage, Migration 5) |
| `releases` | A Identifikation (`name` = Modell, `year_no`/`year_total` = Jahresnr. 105/250, `collection_no`/`collection_total` = Kollektionsnr. 3/5) · B Einordnung (`category`, `collection`, `series`, `subseries`, `pack_type`, `parent`) · C Seltenheit (`status`: normal/th/sth/chase/limited) · D Aussehen · E Karte (`card_type`, `card_template`, `card_overrides`, **`card_preview`**) · Tags, Notizen |
| `items` | Exemplar: Verpackung, Zustand Karte/Auto, `is_error`, `error_types`, Error-Notiz, Seriennr., Kaufdatum, Preis, Quelle |
| `item_photos` | Foto je Exemplar mit Rolle (front/back/detail/error/loose) und Sortierung |
| `release_stats` | **View**, eine Zeile je Release (gleiche ID): `items`, `errors`, `packed`, `loose`, `photos`, Titelfoto (`cover`, `cover_file`, Vorderseite bevorzugt). Spalte `release` ist eine Relation auf `releases` → Rückverknüpfung `release_stats_via_release` für Filter und `expand`. Nur lesbar |

Alle Dateien sind `protected`. URLs brauchen einen File-Token (`pb.files.getToken()`).

**Stammdaten-Schutz** (`pocketbase/pb_hooks/masterdata.pb.js`, `lib/refs.js`):
- `GET /api/hw/usage/{collection}` zählt je Datensatz, wer darauf verweist: `{ "<id>": { total, by: { releases: n, collections: m } } }`. Die Verweise werden aus dem Schema ermittelt (alle Relationsfelder auf die Collection, auch Mehrfachrelationen wie `items.error_types`).
- Löschen eines Stammdatensatzes mit Verweisen liefert 400 „Wird noch verwendet: …“. Ohne die Sperre würde PocketBase optionale Verweise still leeren.
- Dieselbe Sperre gilt für **Releases**: Löschen erst, wenn keine Exemplare (`items.release`) und kein anderes Release über „Teil von“ (`releases.parent`) mehr darauf zeigen.
- Views zählen nicht als Verweis (`lib/refs.js` überspringt `type = "view"`), sonst wäre jedes Release über `release_stats.release` gesperrt.
- Tests: `pocketbase/tests/masterdata.e2e.mjs`, `pocketbase/tests/releases.e2e.mjs` (Pflichtfelder, leere Zahlen, Löschsperre, Fotos werden mit dem Exemplar gelöscht), `pocketbase/tests/collection.e2e.mjs` (Kennzahlen der View, Filter darüber, Löschbarkeit). Gemeinsamer Aufbau aller E2E-Tests (PocketBase starten, TOTP, Login): `pocketbase/tests/helpers.mjs`. `npm run test:e2e` führt alle `*.e2e.mjs` aus.
Details zu jedem Feld: `docs/feldkatalog.md`.

---

## 6. Design: Variante B „Datenblatt“ (gewählt)

Entwürfe (Galerie, Tabelle, Release-Editor, Stammdaten): https://claude.ai/artifact/7YkoPcfQnbJpAcea2z5e31

- Nur Dark Mode, **keine Rundungen**
- Navigation oben (Sammlung · Card Designer · Stammdaten · Abmelden)
- Farben:

| Rolle | Wert |
|---|---|
| Grund | `#07090C` |
| Fläche | `#0D1117` |
| Fläche 2 | `#131A23` |
| Linie | `#1F2833` |
| Text | `#E6EDF5` |
| gedämpft | `#8A97A8` |
| Akzent | `#3D9BFF` |
| STH | `#E8B931` |
| TH | `#C9CED6` |
| Error | `#F87171` |

- Schrift: IBM Plex Sans, Beschriftungen in IBM Plex Mono (Großbuchstaben, Sperrung 0.08em)
- Abschnitte im Editor nummeriert: 01 Identifikation · 02 Einordnung · 03 Seltenheit · 04 Aussehen
- **Galerie:** Raster aus Karten im Hochformat (`card_preview`), darunter Toy-Nr., Jahr und Markierungen (Chase, Error, ×Anzahl). TH/STH erkennt man an der Flamme auf der Karte.
- **Tabelle** als zweite Ansicht, umschaltbar. Live-Suche und Filter-Chips gelten für beide.
- **Einordnung:** Logo-Kachel neben jeder Auswahl. Logos werden zentral in den Stammdaten gepflegt.
- **Stammdaten:** links die Bereiche, Mitte Liste mit Logo-Spalte, rechts das Bearbeiten-Panel mit Logo-Upload

### Umsetzung im Code

- **Tokens** in `web/src/index.css` als shadcn-Variablen, nur in `:root` (kein Light Mode). `<html class="dark">` bleibt fest gesetzt, damit die `dark:`-Varianten der Komponenten greifen.

| Rolle | Variable / Klasse |
|---|---|
| Grund | `background` (`bg-background`) |
| Fläche | `card` (`bg-card`, Kopfzeile, Tabellen, Eingabefelder) |
| Fläche 2 | `muted`, `secondary`, `accent`, `popover` |
| Linie | `border`, `input` |
| Text / gedämpft | `foreground` / `muted-foreground` |
| Akzent | `primary`, `ring` (`text-primary`, `bg-primary`) |
| Error | `destructive`, Alias `error` |
| STH / TH / Chase | `sth`, `th`, `chase` (= Akzent) |

  Achtung: `accent` ist bei shadcn die **Hover-Fläche**, nicht die Akzentfarbe. Die Akzentfarbe heißt `primary`.
- **Radius** `--radius: 0`, alle Stufen leiten sich davon ab. Zusätzlich setzt eine Regel `border-radius: 0 !important` auf alles.
- **Schrift:** `@fontsource-variable/ibm-plex-sans` (Text, Überschriften) und `@fontsource/ibm-plex-mono` 400/500. Beschriftungen mit der Utility `label-caps` (Mono, 12 px, Großbuchstaben, Sperrung 0.08em).
- **Shell:** `components/AppShell.tsx`, Kopfzeile mit „HW/DB“, Navigation in Mono mit Unterstrich im Akzent, Inhalt max. 1360 px. Seitenkopf: `components/PageHeader.tsx`.
- **Markierungen:** `Badge` hat die Varianten `sth`, `th`, `chase`, `limited`, `error`. Für den Status: `components/StatusBadge.tsx`.
- **shadcn:** `npx shadcn@latest init -b base -p lyra`, `components.json` mit `iconLibrary: lucide`. Vorhanden: button, input, input-group, label, textarea, field, badge, select, combobox, checkbox, switch, toggle, toggle-group, dialog, alert-dialog, dropdown-menu, popover, tooltip (Provider in `main.tsx`), table, separator, skeleton, scroll-area. `cn` kommt aus shadcns Paket `cn` (ersetzt clsx + tailwind-merge).
- **Stammdaten-Seite** (`/stammdaten/<bereich>?id=<id|neu>`): links die Bereiche (Einordnung: Kategorien, Kollektionen, Serien, Unterserien · Auswahllisten: Error-Typen), Mitte die Liste mit Logo, Suchfeld und Spalte „Verwendet“, rechts das Panel zum Anlegen und Bearbeiten.
  - Alles wird aus `web/src/lib/masterdata.ts` erzeugt (Spalten, Felder, Pflichtfelder, Grenzen). Ein neues Feld oder ein neuer Bereich ist dort ein Eintrag.
  - Formular: React Hook Form + Zod. Zahlen: leer = 0 = keine Angabe. Doppelte Namen meldet PocketBase am Feld („Schon vorhanden.“).
  - Logo: Hochladen, Ersetzen, Entfernen. Die Änderung wird erst mit „Speichern“ übernommen. Anzeige über `components/LogoTile.tsx` mit File-Token (`hooks/useFileToken.ts`, erneuert alle 110 s).
  - Verknüpfungen (Kategorie einer Kollektion, Kollektion einer Serie, Kartenvorlage) über `components/RelationCombobox.tsx` mit Suche. Kollektionen erscheinen mit Jahr.
  - Löschen: deaktiviert, solange der Eintrag verwendet wird (mit Hinweis, wer ihn verwendet). Sonst Rückfrage. Der Server sperrt zusätzlich.
  - Wechsel zwischen Bereichen ohne Flackern: Der Route-Loader lädt Liste und Nutzung vorab (beim Überfahren des Menüpunkts), die Einblende-Animation der Shell gilt nur für Hauptbereiche (erstes Pfadsegment). Abfragen: `listQuery`/`usageQuery` in `lib/masterdata.ts`.
  - Kartenvorlagen fehlen bewusst in den Stammdaten. Sie werden im Card Designer gepflegt (Schritt 5).
- **Release-Editor** (`/release/<id>`, neu: `/release/neu`, als Kopie: `/release/neu?von=<id>`), Datei `routes/ReleaseEditorPage.tsx`:
  - Links die Abschnitte 01 Identifikation · 02 Einordnung · 03 Seltenheit · 04 Aussehen · 05 Notizen, rechts die Karte.
  - Felder, Auswahlwerte, Zod-Schema und Umwandlung in `lib/releases.ts`, Bausteine (Abschnitt, Feld, Zahlenpaar, Auswahl, Einordnung mit Logo) in `components/release/fields.tsx`.
  - Werte im Formular sind Texte. Leere Zahl = 0 = keine Angabe. Toy-Nr., Assortment, Case und Base-Code werden in Großbuchstaben gespeichert. Tags als kommagetrennte Liste, gespeichert als JSON-Array ohne Doppelte.
  - Einordnung: Logo-Kachel neben jeder Auswahl, Klick öffnet den Eintrag in den Stammdaten (ohne Auswahl: „Neu“). Verknüpfungen und Auswahl in `lib/classification.ts` (ohne Abhängigkeiten, auch für die Filter): Eine Unterserie ohne eigene Kollektionen gehört zu den Kollektionen ihrer Serien. Die Listen zeigen nur, was zur übrigen Auswahl passt (ohne Verknüpfung passt alles). Wählen übernimmt die Eltern des Eintrags (Unterserie → Serie → Kollektion → Kategorie), wenn sie eindeutig sind (genau einer passt, Schnittmenge aller gewählten Kinder); sonst bleibt das Feld offen und die Liste zeigt die möglichen. Danach wird geleert, was nicht mehr passt. „Kollektionsnr. … / Gesamt“ übernimmt die Größe der Kollektion, wenn leer.
  - Status als Umschalter in der Farbe der Stufe (TH silber, STH gold, Chase Akzent) mit kurzem Hilfetext.
  - Karte: Kartentyp, Kartenvorlage (leer = Vorlage der Kollektion, als Platzhalter angezeigt; Liste nach Kartentyp gefiltert), Vorschau aus `card_preview`, sonst Platzhalter.
  - „Kopie anlegen“ übernimmt alle Angaben außer der Vorlage und zählt die Variante hoch (Farbvarianten).
  - Ungespeicherte Änderungen: Rückfrage beim Verlassen (`useBlocker`, auch beim Schließen des Tabs).
  - Löschen ist gesperrt, solange Exemplare existieren. Der Server sperrt zusätzlich.
  - In der Sammlung führt jede Zeile in den Editor, oben rechts „Release anlegen“. Die Navigation markiert im Editor „Sammlung“.
  - Die rechte Spalte liegt **außerhalb** des Release-`<form>`: React reicht Submit-Events durch Portale weiter, ein Exemplar-Dialog im Formular würde sonst auch das Release speichern. Die Kartenfelder hängen über `control` trotzdem am Formular.
- **Exemplare** (`components/release/ItemsPanel.tsx`, Logik in `lib/items.ts`), rechts im Release-Editor nach dem Anlegen:
  - Liste „Exemplar 1 · Originalverpackt“ mit Zustand, Preis, Fotoanzahl und Error-Markierung. Darunter alle Fotos des Releases, ein Klick öffnet das Exemplar.
  - Dialog: Verpackung (Umschalter), Zustand Karte (nicht bei „lose“) und Auto, Error (Umschalter, dann Error-Typen zum Abhaken und Beschreibung), Kaufdatum, Preis in € (Komma oder Punkt), Bezugsquelle, Seriennummer, Notiz.
  - Fotos: mehrere auf einmal wählen oder hineinziehen, Rolle je Foto (Vorderseite, Rückseite, Detail, Error, Lose, Sonstiges), entfernen. Erstes Foto wird Vorderseite, bei Error-Exemplaren danach „Error“. Alles wird erst mit „Speichern“ übernommen; schlägt ein Foto fehl, bleibt das Exemplar gespeichert und eine Meldung nennt die Datei.
  - Speichern: Error aus → Typen und Beschreibung leer, „lose“ → Zustand Karte leer. Datum als `YYYY-MM-DD 00:00:00.000Z`, damit es beim Zurücklesen gleich bleibt.
  - Löschen mit Rückfrage, die Fotos löscht PocketBase mit (`cascadeDelete`).
  - Abfragen unter `["items", releaseId, …]` (Liste, Fotos, Anzahl), ein `invalidate` trifft alle.
- **Sammlung** (`/`, Datei `routes/LibraryPage.tsx`, Logik in `lib/library.ts`, Bausteine in `components/library/`):
  - Kopf: „N Releases · M Exemplare“ (für die gefilterte Menge), Live-Suche (300 ms), Umschalter Galerie/Tabelle, Sortierung (Jahr ↓/↑, Modell, Jahresnr., zuletzt angelegt), „Release anlegen“.
  - **Galerie:** Karten im Hochformat 2:3. Mit `card_preview` wird die Vorschau gezeigt, sonst eine Platzhalter-Karte (`ReleaseCard.tsx`): Kategoriefarbe als Grund (Schrift hell/dunkel nach Luminanz), Kategorie-Logo, Jahresnr., Kollektionsband mit Kollektionsnr. (Chase ohne Nr. als 0/Gesamt), Blister mit Titelfoto, TH/STH-Flamme, Modell. Darunter Toy-Nr. · Jahr und Chase/Limitiert, Error, ×Anzahl, „0 Ex.“.
  - **Tabelle:** Foto, Modell, Kollektion (+ Serie, Nr.), Jahresnr., Jahr, Toy-Nr., Status + Error, Anzahl. Zeile öffnet den Editor.
  - **Filter-Chips** (`FilterBar.tsx`): Kategorie, Kollektion, Jahr, Status (mehrfach), Unterserie, Exemplare (keine/eins/Duplikate), Error; unter „Weitere Filter“: Serie, Packungstyp, Kartentyp, Real Riders, Land, Verpackung, Error-Typ, Foto, Kaufdatum, Preis. Aktive Chips mit Entfernen-Knopf, „Zurücksetzen“ für alle. Die Einordnung (Kategorie, Kollektion, Serie, Unterserie) verhält sich wie im Release-Editor (`lib/classification.ts`): passende Listen, Eltern werden mitgewählt, Unpassendes geleert.
  - **Alles in der URL** (Lesezeichen): `q`, `ansicht=tabelle`, `sort`, `kat`, `kollektion`, `serie`, `userie`, `packung`, `karte`, `von`/`bis` (Jahr), `status=th,sth`, `rr`, `land`, `exemplare`, `verpackung`, `error`, `errortyp`, `foto`, `kauf_von`/`kauf_bis`, `preis_von`/`preis_bis`. `parseLibrarySearch` verwirft Ungültiges. Die Suche ersetzt den Verlaufseintrag, Filter legen einen an (Zurück nimmt den Filter zurück).
  - **Filter-Semantik:** Release-Felder direkt. Exemplar-Bedingungen (Verpackung, Error ja, Error-Typ, Kaufdatum, Preis) über `items_via_release`; alle treffen **dasselbe Exemplar** („lose + Error“ = ein loses Error-Exemplar). Zählungen (Exemplare, Error nein, Foto) über `release_stats_via_release`. Die Exemplar-Zahl im Kopf nutzt denselben Filter mit Präfix `release.` auf `items`.
  - Seitenweise 60 Releases, die nächste Seite lädt beim Scrollen (oder per Knopf). Abfragen unter `["releases", …]`, Änderungen im Editor und an Exemplaren invalidieren sie.
  - Der Editor merkt sich die letzte Sammlungsansicht (`lastLibrarySearch`): „Sammlung“, „Schließen“ und Löschen führen dorthin zurück, mit Filtern.
- **Card Designer** (`/karten`, `/karten/<id>`), Dateien `routes/CardTemplatesPage.tsx`, `routes/CardTemplateEditorPage.tsx`, `components/card/`, Logik in `lib/card/`:
  - **Modell** (`lib/card/model.ts`, ohne Abhängigkeiten): Definition = Hintergrund (Farbe, Bild) + Elemente (Text, Bild, Logo, Fotobereich, TH-Flamme, Rechteck, Ellipse). Lage und Größe in mm, Schrift in pt, Drehung um die linke obere Ecke. **Neigung** (`skewX`/`skewY` in Grad, ±60°, Richtung wie CSS: Neigung Y −3° hebt die rechte Seite) um die Mitte des Rahmens; geneigt wird nur der Inhalt (eigene Konva-Gruppe), Rahmen, Transformer und Fangen bleiben gerade. Nur in der Vorlage einstellbar, nicht als Anpassung je Release. Reihenfolge der Liste = Zeichenreihenfolge. `parseDefinition` füllt fehlende Werte auf und verwirft Unbekanntes.
  - **Form** (Element `shape`): SVG-Pfad mit Ausschnitt (`pathX/Y/Width/Height`), auf den Rahmen gestreckt; Kontur bleibt überall gleich dick (Path2D direkt gezeichnet). Vorlagen (`SHAPE_PRESETS`, Raster 727 = Kartenbreite): Kollektionsband 2021 (breiter Kopf) und 2024 (schmal), bis zur Unterkante der Short Card verlängert; Reiter für die Jahresnr. 2017 (orange), 2018–2022 (weiß), 2020 (orange mit Balken), 2023 (blau), 2024 (weiß), aus den alten PNGs nachgezeichnet. Einfügen über „Element → Form aus Vorlage“ an die richtige Stelle, im Inspector austauschbar. Eigene Form per SVG (`shapeFromSvg` in `lib/card/outline.ts`, alle Flächen werden eine Form): Hat die viewBox etwa das Seitenverhältnis der Karte (±15 %), kommt die Form an ihre Stelle (Kartenraster wie im Vorgängerprojekt), sonst in den bisherigen Rahmen mit ihrem Seitenverhältnis.
  - **Farbquelle** bei Form und Text: fest, Bandfarbe oder Schriftfarbe der Kollektion (`resolveColor`). Hat die Kollektion keine Farbe, gilt die feste als Ersatz. **Bandhintergrund**: Schalter an der Form, das Bild der Kollektion wird auf die Form zugeschnitten, einpassen wie ein Bild oder „wie auf der Karte“ (Bild in Kartenbreite an der Kartenecke, passt für SVGs im Kartenraster wie `customShapes/2024/batman.svg`; nur für Formen ohne Drehung sinnvoll). Farben und Bandhintergrund pflegt man in den Stammdaten der Kollektion; die Musterwerte im Editor haben keine, dort gilt die feste Farbe (echtes Release als Beispiel wählen).
  - **Kontur** (`definition.outline`, `null` = Rechteck): SVG-Pfad mit eigener Größe (viewBox), wird auf die Kartengröße skaliert. Der Renderer schneidet die Karte darauf zu (Editor, Vorschau, Export); außerhalb bleibt PNG/WebP transparent. Mitgeliefert: **Mainline Short Card** (`MAINLINE_SHORT_OUTLINE`, Umriss aus dem Vorgängerprojekt `blister.svg` 727 × 684, die abgerundeten unteren Ecken aus `blister.png` nachgemessen (Bézier, rechts etwas größer als links), gleichmäßig auf 108 mm skaliert und unten auf 109 mm verlängert, damit der Aufhänger nicht verzerrt). Neue Short-Card-Vorlagen starten damit. Eigene Kontur per SVG-Upload (`lib/card/outline.ts`: Pfade, Polygone, Rechtecke außerhalb von `<defs>`/`<clipPath>`, unsichtbare Gruppen übersprungen; SVG mit `transform` wird abgelehnt). Weicht das Seitenverhältnis ab, bietet das Panel „Kontur“ die passende Höhe an. Im Editor: Kontur als Linie, Überstand außerhalb blass.
  - **Logo** (Element `logo`): Größenart „Höhe fest“ (Standard für neue Logos): Höhe des Rahmens, Breite aus dem Seitenverhältnis des Logos (`logoBox`), Anker links/mittig/rechts im Rahmen, ohne Zuschnitt, darf also seitlich über Rahmen und Band hinausragen. Höchstbreite in mm (0 = ohne Grenze), breitere Logos werden kleiner und bleiben mittig in der Höhe. „Im Rahmen“ passt wie bisher ein (einpassen, füllen, strecken); Vorlagen von vorher lesen sich so ein. SVG-Logos ohne eigene Größe (width/height) werden in den Rahmen eingepasst.
  - Platzhalter in Texten: `{modell}`, `{kollektion}`, `{serie}`, `{kollektionsnr}`, `{jahresnr}`, `{toy_nr}`, `{jahr}`, `{kategorie}`, `{unterserie}`, `{case}`, `{assortment}`, `{farbe}`. Logos über das Element „Logo“ mit Quelle (Kategorie, Kollektion, Serie, Unterserie). Flamme nur bei TH (silber) und STH (gold).
  - **Anpassungen je Release** (`card_overrides`): nur Abweichungen je Element-ID (`x`, `y`, `width`, `height`, `rotation`, `visible`, `text`), `diffOverrides`/`applyOverrides`. Duplizierte Vorlagen behalten die Element-IDs, damit Anpassungen beim Vorlagenwechsel passen.
  - **Renderer** (`lib/card/render.ts`): baut die Karte imperativ als Konva-Gruppe in mm. Derselbe Code für Editor, Vorschau und Export. Bilder werden vorab geladen (Cache ohne File-Token im Schlüssel), Schriften über `document.fonts.load`.
  - **Editor:** links Ebenen (Sichtbarkeit, Sperre, Reihenfolge, Duplizieren, Löschen), Mitte Zeichenfläche (Ziehen, Griffe für Größe und Drehung, Zoom), rechts Eigenschaften bzw. Vorlage und Hintergrund. Beispiel: Musterwerte mit Status-Umschalter oder ein echtes Release. Rückgängig/Wiederholen (`hooks/useHistory.ts`), Tastatur: Pfeile 0,5 mm (Umschalt 5 mm), Entf, Strg+D, Strg+Z. Rückfrage bei ungespeicherten Änderungen.
  - **Fangen** (`lib/card/snap.ts`, ohne Abhängigkeiten): Ziehen fängt mit der umschließenden Box des Elements (bei 0/90/180/270° genau die Kante, bei schrägen Winkeln die äußersten Ecken), Größe-Ändern mit dem gezogenen Griff (Eckgriffe immer, Seitengriffe nur bei 0/90/180/270°). Fanglinien: Kartenrand und -mitte, Kanten und Mitten der anderen sichtbaren Elemente, gerade waagerechte/senkrechte Kanten der Kontur (aus dem SVG-Pfad gelesen, Kurven zählen nicht). Fangbereich 6 Bildschirmpixel, Hilfslinien in der Akzentfarbe. Drehen rastet bei 0/90/180/270°, mit Umschalt in 15°-Schritten. **Cmd/Strg** setzt das Fangen aus (auch beim Drehen). Alt skaliert von der Mitte aus, Umschalt hält beim Eckgriff das Seitenverhältnis (beides Konva).
  - Neue Vorlage startet mit dem Aufbau einer Mainline-Karte (`starterDefinition`). Maße je Kartentyp sind Richtwerte (`CARD_SIZES`, Short Card 108 × 109 mm nachgemessen). **Duplizieren** kopiert Definition und Bilder (für den nächsten Jahrgang).
  - Bilder der Vorlage werden sofort hochgeladen (`assets+`), beim Speichern fliegen ungenutzte raus (`assets-`). Speichern erzeugt die Vorschau der Vorlage (WebP, 4 px/mm).
  - **Export** (`lib/card/export.ts`): PNG mit 300 dpi samt pHYs-Chunk (`lib/card/png.ts`), PDF mit pdf-lib, Seite exakt in mm, Karte als 300-dpi-Bild.
  - **Karte je Release** (`/release/<id>/karte`, Datei `routes/ReleaseCardPage.tsx`): Vorlage (eigene, sonst die der Kollektion) mit den Daten des Releases. Anpassbar nur Lage, Größe, Drehung, Sichtbarkeit und Text je Element (Inspector im Modus `release`). Der Verlauf hält nur die Anpassungen, `setOverride` rechnet jede Änderung ein (gleich der Vorlage = Anpassung fällt weg). Die Vorlage kommt live aus der Abfrage, Änderungen daran erscheinen sofort. Angepasste Elemente sind in den Ebenen markiert und lassen sich einzeln oder alle zurücksetzen. Export PNG/PDF wie im Vorlagen-Editor, Rückfrage bei ungespeicherten Änderungen. Speichern schreibt `card_overrides` (leer = `null`) und erzeugt danach die Vorschau.
  - Einstieg im Release-Editor (Abschnitt „Karte“): Klick auf die Vorschau oder „Karte gestalten“. Aktiv, sobald das **gespeicherte** Release eine Vorlage hat (eigene oder über die Kollektion).
  - **Kartenvorschau automatisch** (`card_preview`, WebP mit 6 px/mm): `lib/card/preview.ts` rendert Vorlage + Anpassungen + Daten und speichert die Datei; ohne Vorlage wird eine alte Vorschau entfernt (Galerie zeigt dann den Platzhalter). Das Modul zieht Konva nach sich und wird nur per `import()` geladen. Auslöser über `lib/cardRefresh.ts` (Haupt-Bundle, Läufe nacheinander):
    - Release gespeichert, Exemplar-Fotos geändert, Exemplar mit Fotos gelöscht → `refreshCard` still im Hintergrund, Hinweis nur bei Fehler
    - Vorlage gespeichert → alle Releases mit dieser Vorlage (eigene oder über die Kollektion)
    - Stammdaten gespeichert (Name, Logo, bei Kollektionen Kartenvorlage, Band- und Schriftfarbe, Bandhintergrund) von Kategorie, Kollektion, Serie, Unterserie → alle Releases, die darauf verweisen
    - Card Designer: „Alle Vorschauen erneuern“
    - Sammelläufe zeigen den Fortschritt als Toast („Kartenvorschauen: 3 von 12“) und laden jede Vorlage nur einmal.
  - Welche Releases betroffen sind, steht als PocketBase-Filter in `lib/card/filters.ts` (ohne Abhängigkeiten, vom E2E-Test direkt importiert). Nur Releases mit Vorlage oder alter Vorschau.
  - Gemeinsame Hooks beider Editoren: `components/card/hooks.ts` (`useCardImages`, `useCardKeys`).
  - Tests: `web/tests/card.test.mjs` (24 Unit-Tests: Platzhalter, Einlesen, Neigung, Anpassungen, `setOverride`, pHYs/CRC, Kontur und SVG-Hilfen, Formen und Farbquelle, Fangen, Logogröße, läuft mit `npm test`), `pocketbase/tests/cards.e2e.mjs` (5 Tests: Bilder und Vorschau per multipart, Löschsperre, Anpassungen und `card_preview` am Release, Filter für betroffene Releases, Farben und Bandhintergrund der Kollektion).
- **Angepasst an Design B** (Lyra ist dichter: 12 px, 32 px hoch): Button (14 px, Standard 36 px, `lg` 44 px), Input, InputGroup, Select, Combobox, Textarea (14 px, 36 px, Grund `card`), Table (14 px, Kopf in `label-caps`, Zellen 12 px Innenabstand), Badge (Status-Varianten). Beim erneuten `shadcn add` dieser Komponenten gehen die Anpassungen verloren.

---

## 7. Was fertig ist

- [x] Serveranalyse, Stack-Entscheidung, Feldkatalog
- [x] Repo, Docker-Setup (`Dockerfile.unraid`, `Dockerfile`, `docker-compose.yml`, `deploy.sh`)
- [x] Dev-Container läuft auf Unraid
- [x] TOTP-Login inkl. CLI, Tests: 7 Unit-Tests (RFC-Vektoren), 6 Ende-zu-Ende-Tests
- [x] Stammdaten-Backend: Nutzung zählen, Löschsperre bei Verweisen, 5 Ende-zu-Ende-Tests
- [x] Stammdaten-UI: 8 Bereiche, Liste mit Logo und Nutzung, Anlegen/Bearbeiten/Löschen, Logo-Upload (im Browser bestätigt am 15.12.2026: Anlegen mit Logo, Zuordnung, Löschsperre, doppelter Name, Bereichswechsel)
- [x] Release-Editor: Abschnitte 01–05, Karte, Einordnung mit Logos und Abhängigkeiten, Kopie anlegen, Löschsperre
- [x] Exemplare mit Fotos (Rollen, Drag & Drop) und Error-Typen (Backend: 4 Ende-zu-Ende-Tests). Editor und Exemplare im Browser bestätigt am 15.12.2026: Exemplar mit zwei Fotos, Error-Exemplar mit Typen, Löschen samt Fotos, Kopie anlegen, Rückfrage bei ungespeicherten Änderungen
- [x] Lizenzen statt Händler: Lizenzgeber → Marke mit Logos in Stammdaten und Release-Editor (Migration 3, 1 Ende-zu-Ende-Test) (im Browser bestätigt am 15.12.2026: Lizenzgeber und Marke mit Logo angelegt, im Release-Editor gewählt)
- [x] Sammlung: Galerie (Karten, Platzhalter ohne Vorschau) und Tabelle, alle Filter aus Feldkatalog Kap. 7 im URL-State, Duplikate und mit/ohne Foto über die View `release_stats` (3 Ende-zu-Ende-Tests, Filter einzeln gegen PocketBase geprüft). Im Browser bestätigt am 15.12.2026: Galerie/Tabelle, Filter samt Zurück im Browser, Platzhalter-Karte, Rückkehr aus dem Editor mit Filtern
- [x] Datenmodell (10 Migrationen, hoch und runter getestet)
- [x] App-Gerüst: Login-Seite, Shell, Router mit Session-Schutz, Sammlung mit Live-Suche (300 ms Debounce, Suchbegriff in der URL)
- [x] Design-Entwürfe, Variante B gewählt
- [x] Design B im Gerüst: Tokens, IBM Plex, Navigation oben, shadcn/ui (Base UI) mit den Grundkomponenten (im Browser bestätigt am 15.12.2026)
- [x] Card Designer, Teil 1: Vorlagen-Editor mit Export (im Browser bestätigt am 16.12.2026: Vorlage anlegen, Elemente ziehen/drehen, Beispiel-Release, Bild hochladen, Export PNG und PDF, Speichern, Duplizieren, Löschsperre)
- [x] Card Designer, Teil 2: Karte je Release mit Anpassungen, `card_preview` automatisch (im Browser bestätigt am 16.12.2026: Vorschau nach dem Speichern in Editor und Galerie, Anpassungen samt Zurücksetzen, Foto auf der Karte, Erneuern nach Vorlagen- und Logo-Änderung, Platzhalter ohne Vorlage)
- [x] Card Designer, Teil 3, Schritte 1 bis 3: Kontur der Mainline Short Card, Fangen an Elementen und Kontur, Neigung je Element (im Browser bestätigt am 16.12.2026)
- [x] Card Designer, Teil 3, Schritt 4: Element „Form“ mit Vorlagen für Serienband und Reiter, Farben und Bandhintergrund an der Serie (Migration 6, im Browser bestätigt am 16.12.2026)
- [x] Card Designer, Teil 3, Schritt 5: Logos mit fester Höhe, Breite aus dem Logo, Anker und Höchstbreite (im Browser bestätigt am 16.12.2026)
- [x] Lackarten, Radtypen, Lagerorte und Marken entfernt (Migration 7, hoch und runter getestet; Marken-Logos und `{marke}` in Kartenvorlagen entfernt)
- [x] Einordnung umbenannt, auch in Datenbank und Code (Migration 8, hoch und runter getestet, schreibt Platzhalter, Logo- und Farbquellen und Elementnamen der Kartenvorlagen um; UI-Rauchtest im Headless-Browser): Kollektion → Serie → Unterserie, Jahresnr., Kollektionsnr., Modell. Sammlungs-Code heißt jetzt `library` (Bestätigung im Browser steht aus)
- [x] Verknüpfungen der Einordnung: Serie kann zu einer Kollektion, Unterserie zu Serie und/oder Kollektion gehören (Migration 9, `lib/classification.ts` mit 4 Unit-Tests, 1 Ende-zu-Ende-Test erweitert, UI-Rauchtest: Unterserie wählt Serie, Kollektion und Kategorie mit) (Bestätigung im Browser steht aus)
- [x] Mehrfache Verknüpfungen: Serie → mehrere Kollektionen, Unterserie → mehrere Serien und/oder Kollektionen (Migration 10, Stammdaten mit Mehrfachauswahl als Chips (`RelationMultiCombobox`, Feldart `relations`), Liste zeigt alle Namen; Auswahl übernimmt nur eindeutige Eltern; UI-Rauchtest: Speichern, mehrdeutige Kollektion bleibt offen) (Bestätigung im Browser steht aus)
- [ ] Prod-Deployment (noch nie gebaut; `Dockerfile` ungetestet)

Commits: `5eef9e8` Grundgerüst · `3f8d0f6` Logos, Kartenvorschau, Design B.
Ist die zweite Migration im Dev-Container noch nicht aktiv: `git pull` im Container und `docker restart hw-dev` auf dem Host.

---

## 8. Nächste Schritte (empfohlene Reihenfolge)

1. ~~**Design B ins Gerüst übernehmen**~~ (erledigt, siehe Kap. 6 „Umsetzung im Code“)
2. ~~**Stammdaten-UI**~~ (erledigt, siehe Kap. 6 „Stammdaten-Seite“)
3. ~~**Release-Editor**~~ (erledigt und im Browser bestätigt, siehe Kap. 6 „Release-Editor“ und „Exemplare“)
4. ~~**Sammlung**~~ (erledigt und im Browser bestätigt, siehe Kap. 6 „Sammlung“)
5. ~~**Card Designer**~~ (erledigt und im Browser bestätigt, siehe Kap. 6 „Card Designer“)
   - ~~Vorlagen-Editor: Konva, mm, Platzhalter, Logos, Flamme, Export PNG/PDF~~ (erledigt, im Browser bestätigt)
   - ~~Teil 2: Karte je Release, Vorschau automatisch~~ (erledigt, im Browser bestätigt)
   - **Teil 3: Mainline Short Card nach dem Vorgängerprojekt** (`firebase/`, Analyse am 16.12.2026) ← in Arbeit
     1. ~~Kartenkontur, Short Card 108 × 109 mm, untere Ecken abgerundet wie `blister.png`~~ (erledigt, im Browser bestätigt am 16.12.2026: Short Card 108 × 109 mm, abgerundete untere Ecken)
     2. ~~Fangen: gedrehte Elemente (umschließende Box, entschieden am 16.12.2026), Kanten anderer Elemente und der Kontur, auch beim Größe-Ändern; Cmd/Strg setzt das Fangen aus (statt Alt, das in Konva „von der Mitte aus skalieren“ ist)~~ (erledigt, im Browser bestätigt am 16.12.2026: an anderen Elementen, Serienname bei −90° an Kanten, Eckgriff an der Aufhänger-Kante, Cmd setzt das Fangen aus)
     3. ~~Skew je Element (Nr. in Serie im Band, z. B. 3/5)~~ (erledigt, im Browser bestätigt am 16.12.2026: Neigung X/Y im Inspector)
     4. ~~Element „Form“ (Vektorform aus SVG, Farbe fest oder aus der Serie): Bandform je Jahrgang, Bandfarbe, Schriftfarbe und Bandhintergrund je Serie (neue Felder an `series`). Ebenso der Reiter für die Kollektionsnr. oben rechts (Farbe je Jahrgang) statt der alten PNGs~~ (erledigt, im Browser bestätigt am 16.12.2026: Form aus Vorlage einfügen, eigenes SVG, Serie mit Farben und Bandhintergrund, Vorschau nach dem Speichern der Serie)
     5. ~~Logos dynamisch: Höhe fest, Breite aus dem Logo, darf über das Band hinausragen~~ (erledigt, im Browser bestätigt am 16.12.2026: Höhe fest, Anker, Höchstbreite, alte Vorlagen unverändert)
     6. ~~Nachrücken~~ (gebaut und am 16.12.2026 per `git revert` zurückgenommen; ersetzt durch die Logoreihe, Schritt 6c)
     6a. ~~Lackarten, Radtypen, Lagerorte und Marken entfernen (Marke steckt im Modellnamen)~~ (erledigt)
     6b. ~~Einordnung umbenennen, auch in Datenbank und Code: Serie → Kollektion, Unterserie → Serie, Lizenzgeber → Unterserie, Modellname → Modell, Kollektionsnr. (105/250) → Jahresnr., Nr. in Serie (3/5) → Kollektionsnr.~~ (erledigt, Bestätigung im Browser steht aus)
     6b2. ~~Verknüpfungen: Serie → Kollektion optional, Unterserie → Serie und/oder Kollektion~~ (erledigt, Bestätigung im Browser steht aus)
     6b3. ~~Mehrfach: Serie → Kollektionen, Unterserie → Serien und/oder Kollektionen~~ (erledigt, Bestätigung im Browser steht aus)
     6c. ← als Nächstes: Logoreihe oben links: Unterserie, rechts daneben Serie; fehlt eins, steht das andere an der Position (linke obere Ecke)
     7. Kostenlose Schrift, die TT Supermolot Condensed gleicht
     8. Startvorlage „Mainline Short Card“ aus den alten Grafiken, mit Reiter und {kollektionsnr} oben rechts (heute liegt die Kollektionsnr. der Startvorlage im ausgeschnittenen Bereich)
   - Erkenntnisse aus dem Vorgängerprojekt: Kap. 8a
6. **Produktion** ← als Nächstes
   - `./deploy.sh` auf dem Host
   - `hw totp init/activate` und `hw superuser upsert` im Prod-Container
   - NPM-Host `hw.deak.it` → `192.168.10.50:8106`, Cloudflare Public Hostname
7. Danach: Statistik/Dashboard, Export/Backup aus der App (optional)

### Offene Punkte
- Maße der Kartentypen (US Long, International …) einmal nachmessen. Die Vorlagen speichern mm. Short Card: 108 × 109 mm.
- Der Ordner `firebase/` (Vorgängerprojekt, 450 MB samt `.next`-Cache und `.env.local`) liegt nur lokal und wird nicht eingecheckt.
- Die Akzentfarbe ist vorläufig Elektroblau. In den Entwürfen ist sie über „Tweaks“ umschaltbar.
- Kartenvorschauen entstehen im Browser (Konva braucht einen Canvas). Änderungen direkt im Admin-UI von PocketBase lösen keine neue Vorschau aus; dann im Card Designer „Alle Vorschauen erneuern“.
- Code-Splitting: Das Haupt-Bundle liegt bei rund 990 kB (Base UI, React Hook Form, Zod, Release-Editor). Der Card Designer wird bereits per `lazyRouteComponent` nachgeladen, die anderen Editoren könnten folgen.

---

## 8a. Vorgängerprojekt `firebase/` (Analyse 16.12.2026)

Next.js 14 + Firebase, liegt nur lokal (`.gitignore`). Karten-Grafiken in `firebase/public/assets/card-design/`, alle im Raster 727 × 684 (= Short Card, außer wo angegeben). Die Karte war aus übereinanderliegenden Ebenen aufgebaut (`CompositePreview.tsx`, `CollectionModal.tsx`):

| Ebene | Datei(en) | Übernahme |
|---|---|---|
| Kartenumriss | `blister.svg` (unten eckig), **`blister.png` (unten abgerundet, maßgeblich)** | `MAINLINE_SHORT_OUTLINE` (Schritt 1) |
| Hintergrund | je Jahrgang hochgeladen, Verlauf `#0b80cc` → `#63b5ee` | Hintergrund der Vorlage |
| Serienband rechts, senkrecht | `2021_collection.svg` (breiter Kopf, Oberkante ca. −11°), `2024_collection.svg` (schmal, ca. −5°). Weißes Polygon, eingefärbt durch Ersetzen von `fill="#fff"` | Vorlagen `band_2021`, `band_2024` (Element „Form“, Farbe aus der Kollektion) |
| Bandhintergrund je Serie | `customShapes/2024/batman*.svg` (Muster im Band; die Form ändert sich nur je Jahrgang, nicht je Serie) | `collections.band_pattern`, Form mit „Bandhintergrund der Kollektion“, einpassen „wie auf der Karte“ |
| Im Band | Nr. in Serie oben (`skewY`, Standard −3°), Logo (x/y/B/H/Skalierung in %), Serienname senkrecht (−90°) | Schritt 3 (Neigung), Schritt 5 (Logo „Höhe fest“), Schritt 6 |
| Reiter oben rechts (Kollektionsnr.) | `series-number-<jahr>.png`: 2017 orange, 2018/19/21/22 und `series-number.png` weiß (identisch), 2020 orange mit Balken nach links, 2023 blau, 2024 weiß. 2017–2022: 727 × 767 px (Reiter ca. 17,7 × 7 mm, nur ~170 dpi), 2020/23/24: 1515 × 1421 px (2023/24: X 91,3 · Y 16,4 · B 16,7 · H 6,0 mm) | Vorlagen `tab_2017` … `tab_2024` (Element „Form“), Schritt 8 in der Startvorlage |
| TH/STH | `th.webp`, `sth.webp` (Kreis mit Flamme, silber/gold) | evtl. statt der gezeichneten Flamme |
| Schrift | TT Supermolot Condensed (Medium für Nummern, Bold für Namen, DemiBold Italic für den Modellnamen) | kostenpflichtig → freie, gleich aussehende Schrift (Schritt 7) |

Sonst: `card-design.ai` (Ebenen Longcard, Blanko Blister, Kollektionen, Jahr/Nummer und Logo leer), `long-card.png` (Long Card 2401 × 3631), `hw-logo-*.png` (HW-Logo als Wasserzeichen), `blister.psd` (Kartenausschnitt „Tokyo 2020“, nicht relevant).

---

## 9. Stolperfallen

- **Begriffe (seit 16.12.2026):** Kollektion = `collections`, Serie = `series` (kann zu mehreren Kollektionen gehören, `collections`), Unterserie = `subseries` (kann zu mehreren Serien und/oder Kollektionen gehören, `series`, `collections`, z. B. DC); ein Release hat je eine, Modell = `releases.name`, Jahresnr. = `year_no`/`year_total`, Kollektionsnr. = `collection_no`/`collection_total`. Vor Migration 8 hießen sie `series`, `subseries`, `licensors`, `collector_no`, `series_no`; alte Migrationen und Commits verwenden diese Namen. Der Sammlungs-Code heißt `library` (nicht `collection`), damit „collection“ eindeutig die Kollektion ist.
- **JS-Hooks:** Jeder Handler läuft isoliert. Module innerhalb des Handlers mit `require(\`${__hooks}/lib/…\`)` laden. Top-Level-Variablen sind im Handler nicht sichtbar.
- **CLI-Ausgaben** der eigenen Befehle (`cmd.println`) gehen auf stderr.
- **Hooks und Migrationen** liegen in `pocketbase/`. Im Admin-UI geänderte Collections erzeugen automatisch Migrationsdateien. Die gehören ins Git.
- **SDK:** `pb.autoCancellation(false)` ist gesetzt (Live-Suche). Gleiche Origin `/`, Vite proxyt `/api` und `/_/` auf 8090.
- **Vite im Container** braucht Polling (`usePolling`), weil die Dateien auf dem Unraid-Share liegen.
- **`crypto.randomUUID()`** gibt es nur in sicheren Kontexten (HTTPS, localhost). Die Dev-App läuft im LAN über HTTP, dort fehlt die Funktion.
- **`hw migrate down`** fragt nach (y/N) und hängt ohne Eingabe. In Skripten: `yes | hw migrate down 1`.
- **Weiße Seite nach `npm install`:** Vite liefert dann für neue Pakete 504 „Outdated Optimize Dep“. `optimizeDeps.entries` in `vite.config.ts` beugt vor. Tritt es trotzdem auf: `rm -rf web/node_modules/.vite && touch web/vite.config.ts` (Vite startet intern neu), danach die Seite neu laden.
- **Root-`package.json`** darf kein `"type": "module"` bekommen, sonst lässt sich `lib/totp.js` (CommonJS) in den Tests nicht mehr laden.
- **shadcn-Farben:** `accent` ist die Hover-Fläche, die Akzentfarbe ist `primary`. `shadcn add` ohne `--overwrite`, sonst gehen die Anpassungen an Design B verloren (Kap. 6).
- **`@collection.…` in Filtern** ist in PocketBase 0.40 nur für Superuser erlaubt (403). Für Kennzahlen deshalb eine View mit Relationsspalte und die Rückverknüpfung `<view>_via_<feld>` nutzen.
- **Mehrere `?`-Bedingungen auf derselben Rückverknüpfung** (`items_via_release.x ?= … && items_via_release.y ?= …`) beziehen sich auf denselben Datensatz.
- **View-Collections mit Relationsspalte** würden als Verweis zählen. `lib/refs.js` überspringt Views; neue Views mit Relationen sind damit kein Problem.
- **Kein zweiter Vite-Server** auf demselben `web/node_modules`: Beide teilen sich den Cache `node_modules/.vite`, die zweite Instanz liefert eine weiße Seite. Für UI-Tests gegen eine eigene PocketBase einen eigenen Cache setzen (`--force` bzw. `cacheDir`).
- **Konva in mm:** Die Kartengruppe wird skaliert, nicht die Stage. Der Transformer liegt unskaliert im Layer, sonst wachsen die Griffe mit dem Zoom. Nach dem Transformieren wird die Skalierung in Breite/Höhe umgerechnet und die Karte neu aufgebaut.
- **Konva-Transformer und Tasten:** Alt = von der Mitte aus skalieren, Umschalt = Seitenverhältnis halten bzw. beim Drehen 15°-Schritte. Das ist fest eingebaut; eigene Tastenbelegungen deshalb auf Cmd/Strg legen. Fangen beim Größe-Ändern über `anchorDragBoundFunc` (Bildschirmkoordinaten der Stage, nicht mm).
- **`deploy.sh`** läuft auf dem Host und baut nur von einem sauberen `main`-Stand. Es macht keinen `git pull`, weil der Host keinen GitHub-Schlüssel hat.

---

## 10. Befehle

```bash
# Dev-Container (Unraid-Host)
docker compose up -d --build hw-dev
docker restart hw-dev
docker logs --tail 50 hw-dev

# im Dev-Container (/docker/dev_hw)
hw totp status
hw migrate create <name>
cd web && npm run typecheck && npm run build
npm test && npm run test:e2e

# Produktion (Unraid-Host)
./deploy.sh
docker exec -it hw-prod hw totp init
```
