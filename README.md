# HW – Hot-Wheels-Sammlung

Private Verwaltung der eigenen Hot-Wheels-Sammlung unter **https://hw.deak.it**.
Ein Benutzer, Login nur per TOTP (Bitwarden), alles hinter dem Login.

| Teil | Technik |
|---|---|
| App | React 19, TypeScript, Vite 8, Tailwind CSS v4, TanStack Router + Query, Motion |
| Backend | PocketBase 0.40.6 (offizielles Binary) mit JS-Hooks und JS-Migrationen |
| Betrieb | Unraid, Docker Compose, NPM, Cloudflare Tunnel |

Entscheidungen und Datenmodell: [`docs/architektur.md`](docs/architektur.md) und [`docs/feldkatalog.md`](docs/feldkatalog.md).

---

## Struktur

```
docker-compose.yml     hw-dev (SSH + Vite) und hw-prod (PocketBase + App)
Dockerfile             Prod-Image: App bauen, PocketBase mit Prüfsumme, alles in einem Container
Dockerfile.unraid      Dev-Container: Node 24, PocketBase, SSH (nur Schlüssel)
deploy.sh              Prod bauen und starten (auf dem Unraid-Host)
scripts/dev.sh         Startskript des Dev-Containers
pocketbase/
  pb_hooks/            Login (TOTP), Cookie-Session, Admin-Sperre, CLI
  pb_migrations/       Datenbankschema
  tests/               TOTP-Unit-Tests (RFC-Vektoren) und Login-Ende-zu-Ende-Test
web/                   React-App
data/                  Dev-Daten (nicht im Git)
```

Prod-Daten liegen außerhalb des Repos unter `/mnt/disk4/Websites/prod_hw/`.

---

## Einrichtung auf Unraid

### 1. Repo und Ordner

```bash
cd /mnt/disk4/Websites
git clone <repo-url> dev_hw
mkdir -p dev_hw/ssh-config prod_hw/pb_data
cp dev_safe-sleep/ssh-config/authorized_keys dev_hw/ssh-config/   # gleiche SSH-Schlüssel wie bisher
```

### 2. Dev-Container

```bash
cd /mnt/disk4/Websites/dev_hw
docker compose up -d --build hw-dev
```

- SSH: `ssh hw-dev` (Eintrag unten) → Arbeitsordner `/docker/dev_hw`. In VS Code: Remote-SSH → `hw-dev` → `/docker/dev_hw`

  ```
  # ~/.ssh/config auf dem Mac
  Host hw-dev dev_hw
      HostName 192.168.10.50
      Port 2233
      User root
      IdentityFile ~/.ssh/id_ed25519
      ServerAliveInterval 60
      ServerAliveCountMax 3
  ```
- App: http://192.168.10.50:8108 (nur LAN/NetBird)
- PocketBase-Admin: http://192.168.10.50:8108/_/

Login für Dev einrichten (eigener Bitwarden-Eintrag „HW dev“):

```bash
docker exec -it hw-dev hw totp init          # zeigt die otpauth-Zeile
docker exec -it hw-dev hw totp activate 12345678
docker exec -it hw-dev hw superuser upsert <email> <passwort>   # für das Admin-UI
```

### 3. Produktion

```bash
cd /mnt/disk4/Websites/dev_hw
./deploy.sh
docker exec -it hw-prod hw totp init
docker exec -it hw-prod hw totp activate <code>
docker exec -it hw-prod hw superuser upsert <email> <passwort>
```

**NPM:** Proxy Host `hw.deak.it` → `http://192.168.10.50:8106`, „Block Common Exploits“ an, kein Zertifikat (TLS endet bei Cloudflare, wie bei tt/led/fgm).
**Cloudflare Tunnel:** Public Hostname `hw.deak.it` auf dasselbe Ziel wie die anderen Hosts (NPM).

Das Admin-UI der Produktion ist nur direkt erreichbar: http://192.168.10.50:8106/_/ (über NPM/Cloudflare kommt 404).

---

## Login per TOTP

- Bitwarden: Eintrag anlegen → Feld „Authenticator-Schlüssel (TOTP)“ → die komplette `otpauth://…`-Zeile aus `hw totp init` einfügen.
- Standard sind 8 Stellen. Zeigt Bitwarden nur 6, dann `hw totp init 6`.
- Nach 5 Fehlversuchen greift eine Sperre (1 min, verdoppelt sich, max. 24 h). Aufheben: `hw totp unlock`.
- Jeder Code gilt nur einmal. Die Sitzung hält 30 Tage (httpOnly-Cookie).
- „Alle Sitzungen beenden“: `POST /api/hw/logout-all` (kommt in die Oberfläche).
- Neues Secret: `hw totp init` + `hw totp activate <code>`. Das alte bleibt bis zur Aktivierung gültig.
- `hw totp status` zeigt den Zustand.

`hw` ist `pocketbase` mit den passenden Pfaden des jeweiligen Containers.

---

## Entwicklung

```bash
# im Dev-Container
cd /docker/dev_hw/web && npm install      # nach Änderungen an package.json
npm run typecheck
cd /docker/dev_hw && npm test             # TOTP gegen RFC-Testvektoren
npm run test:e2e                      # Login Ende-zu-Ende gegen echte PocketBase
```

- Hooks in `pocketbase/pb_hooks` laden bei Änderungen automatisch neu.
- Schemaänderungen nur als Migration in `pocketbase/pb_migrations`. Änderungen im Admin-UI erzeugen dort automatisch Migrationsdateien, die mit ins Git gehören.
- Deploy: committen, pushen, dann auf dem Unraid-Host `./deploy.sh`.
