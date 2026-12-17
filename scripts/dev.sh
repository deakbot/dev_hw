#!/bin/bash
# Start des Dev-Containers: SSH, PocketBase (Port 8090, nur intern) und Vite (5173).
set -e

# Container-Variablen auch in SSH-Sitzungen verfügbar machen
printenv | grep -E '^(TZ|HW_[A-Z_]+)=' > /etc/environment || true
service ssh start

mkdir -p /docker/dev_hw/data/dev

# PocketBase in einer Schleife: startet nach Absturz neu, Hooks laden bei
# Änderungen automatisch neu (--hooksWatch ist Standard)
(
  while true; do
    hw serve --http=127.0.0.1:8090 || true
    echo "[dev] PocketBase beendet – Neustart in 2 s"
    sleep 2
  done
) &

cd /docker/dev_hw/web
# node_modules liegt in einem eigenen Volume; nach Änderungen an package.json
# im Container "npm install" ausführen
exec npm run dev
