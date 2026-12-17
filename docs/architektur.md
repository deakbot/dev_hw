# Hot Wheels Verwaltung – Architektur-Entscheidungen

Stand: 15.12.2026. Ersetzt das frühere React/Vite-Gerüst (VPS, Traefik, hw.deak.it/hw) und die SvelteKit-Vorgabe in den Projektanweisungen.

## Rahmen
- Ein Benutzer, keine Benutzerverwaltung. Alles liegt hinter dem Login, nichts ist öffentlich sichtbar.
- Erreichbar unter `https://hw.deak.it` (Root, kein Unterpfad).
- In die App kommt nur die eigene Sammlung. Es gibt keine Wunschliste und keine importierten Checklisten.

## Stack
| Bereich | Wahl |
|---|---|
| Frontend | React 19, TypeScript, Vite 8 (SPA) |
| UI | Tailwind CSS v4, Motion (`motion/react`), shadcn/ui mit Base UI (Stil `base-lyra`, Radius 0), IBM Plex über Fontsource |
| Routing / Daten | TanStack Router (Filter in der URL), TanStack Query |
| Formulare | React Hook Form + Zod (kommt mit den Editoren) |
| Backend | PocketBase 0.40.6, offizielles Binary (Version und SHA-256 fest), Logik in JS-Hooks, Schema als JS-Migrationen |
| Card Designer | Konva / react-konva, Vorlagen als JSON in PocketBase |
| Export | PNG mit 300 dpi und PDF in exakter Originalgröße (mm) |

## Design: Variante B „Datenblatt“ (gewählt am 15.12.2026)
Entwürfe: https://claude.ai/artifact/7YkoPcfQnbJpAcea2z5e31
- Nur Dark Mode, keine Rundungen
- Navigation oben. Akzent Elektroblau `#3D9BFF` (über Tweaks noch änderbar)
- Farben: Grund `#07090C`, Flächen `#0D1117` / `#131A23`, Linien `#1F2833`, Text `#E6EDF5`, gedämpft `#8A97A8`. STH Gold `#E8B931`, TH Silber `#C9CED6`, Error `#F87171`
- Schrift: IBM Plex Sans, Beschriftungen in IBM Plex Mono (Großbuchstaben, gesperrt)
- Abschnitte nummeriert („01 Identifikation“)
- **Galerie zeigt die Karten aus dem Card Designer** (Hochformat, Vorlage je Kollektion), darunter Toy-Nr., Jahr und Markierungen (Chase, Error, Anzahl Exemplare). TH/STH erkennt man an der Flamme auf der Karte.
- Tabelle als zweite Ansicht, umschaltbar
- Einordnung im Release-Editor mit Logos je Kategorie, Kollektion, Serie und Unterserie. Gepflegt werden die Logos zentral in den Stammdaten.

## Login: nur TOTP
- Kein Passwort. Der Code kommt aus dem integrierten Authenticator von Bitwarden (SHA-1, 30 s, 8 Stellen, bei Bedarf 6).
- TOTP ist in `pocketbase/pb_hooks/lib/totp.js` umgesetzt. Die PocketBase-JSVM kennt kein HMAC-SHA-1, deshalb eine eigene Implementierung. Sie ist gegen die Testvektoren aus RFC 3174, 2202, 4226 und 6238 getestet.
- Ursprünglich war eine Go-Erweiterung geplant. JS-Hooks wurden gewählt, weil sie mit dem offiziellen Binary laufen, keinen Compile-Schritt brauchen und im Dev-Container bei jeder Änderung neu laden.
- Schutz:
  - globale Sperre nach 5 Fehlversuchen, Wartezeit 1 min und doppelt so lang bei jedem weiteren Fehlversuch, max. 24 h
  - jeder Code nur einmal gültig (Replay-Schutz)
  - Rate-Limit auf `/api/hw/login`
- Session: httpOnly-Cookie `hw_auth` (Secure, SameSite=Strict, 30 Tage). Eine Middleware (Priorität -1021) übergibt es vor der PocketBase-Token-Prüfung als Authorization-Header.
- „Alle abmelden“ erneuert den Token-Key des Owner-Datensatzes.
- Secret-Wechsel und Entsperren nur per CLI im Container (`hw totp …`).
- Intern gibt es einen einzigen Datensatz in der Auth-Collection `owner` (Passwort-Login deaktiviert). Alle Collections erlauben Zugriff nur mit `@request.auth.collectionName = "owner"`.
- Admin-UI `/_/` und Superuser-Login: Anfragen mit Proxy-Headern bekommen 404. Erreichbar sind sie nur direkt im LAN/über NetBird.

## Infrastruktur (Unraid 192.168.10.50)
| | Dev | Prod |
|---|---|---|
| Container | `hw-dev` (`Dockerfile.unraid`) | `hw-prod` (`Dockerfile`) |
| Code | `/mnt/disk4/Websites/dev_hw` → `/docker/dev_hw` | ins Image gebaut |
| Daten | `dev_hw/data/dev` (gitignored) | `/mnt/disk4/Websites/prod_hw/pb_data` |
| Ports | SSH 2233, Vite 8108 (nur LAN/NetBird) | 8106 → NPM `hw.deak.it` → Cloudflare Tunnel |

- Die Prod-Daten liegen außerhalb des Repos. So kommt der Dev-Container nicht an die echte Datenbank.
- Versionierung: GitHub (privates Repo unter `deakbot`)
- Backup: Das vorhandene User-Script sichert alle Websites auf die UNAS. `dev_hw` und `prod_hw` liegen beide unter `/mnt/disk4/Websites`.
- Deploy: `./deploy.sh` auf dem Unraid-Host. Es baut nur von einem sauberen `main`-Stand.

## Offen
- Design-Details
- Editoren (Stammdaten, Release, Exemplar), Filter, Card Designer
