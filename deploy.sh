#!/bin/bash
# Deployment auf Unraid (auf dem Host ausführen, nicht im Dev-Container):
#   cd /mnt/disk4/Websites/dev_hw && ./deploy.sh
#
# Baut den Prod-Container aus dem aktuellen, committeten Stand von main.
set -euo pipefail
cd "$(dirname "$0")"

branch=$(git rev-parse --abbrev-ref HEAD)
if [ "$branch" != "main" ]; then
  echo "❌ Nicht auf main (aktuell: $branch)."
  exit 1
fi
if [ -n "$(git status --porcelain)" ]; then
  echo "❌ Es gibt nicht committete Änderungen. Erst committen und pushen."
  git status --short
  exit 1
fi
if git rev-parse --abbrev-ref '@{u}' >/dev/null 2>&1; then
  ahead=$(git rev-list --count '@{u}..HEAD')
  [ "$ahead" -gt 0 ] && echo "⚠️  $ahead Commit(s) noch nicht gepusht – deploye trotzdem."
fi

mkdir -p /mnt/disk4/Websites/prod_hw/pb_data

echo "🚀 Baue hw-prod ($(git rev-parse --short HEAD)) …"
docker compose build hw-prod
docker compose up -d hw-prod

for i in $(seq 1 20); do
  if curl -fsS http://127.0.0.1:8106/api/health >/dev/null 2>&1; then
    echo "✅ Läuft: https://hw.deak.it  ($(git log -1 --format='%h %s'))"
    exit 0
  fi
  sleep 1
done
echo "❌ Health-Check fehlgeschlagen:"
docker logs --tail 40 hw-prod
exit 1
