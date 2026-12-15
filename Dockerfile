# Produktion: ein Container – PocketBase liefert API, Admin-UI und die gebaute App.
#
#   docker compose up -d --build hw-prod      (oder ./deploy.sh)
#   docker exec -it hw-prod hw totp init

ARG PB_VERSION=0.40.6
ARG PB_SHA256=0e1f609158ed945f809f8a02ae012aa0427129c66ebb63c1aee76f2c0309373f

# --- App bauen -------------------------------------------------------------
FROM node:24-alpine AS web
WORKDIR /src/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
RUN npm run build

# --- PocketBase holen (Version und Prüfsumme fest) ------------------------
FROM alpine:3 AS pocketbase
ARG PB_VERSION
ARG PB_SHA256
RUN apk add --no-cache curl unzip && \
    curl -fsSL -o /tmp/pb.zip \
      "https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/pocketbase_${PB_VERSION}_linux_amd64.zip" && \
    echo "${PB_SHA256}  /tmp/pb.zip" | sha256sum -c - && \
    unzip -q /tmp/pb.zip pocketbase -d /usr/local/bin && \
    rm /tmp/pb.zip

# --- Laufzeit ---------------------------------------------------------------
FROM alpine:3
RUN apk add --no-cache ca-certificates tzdata
COPY --from=pocketbase /usr/local/bin/pocketbase /usr/local/bin/pocketbase
COPY pocketbase/pb_hooks /pb/pb_hooks
COPY pocketbase/pb_migrations /pb/pb_migrations
COPY --from=web /src/web/dist /pb/pb_public

# "hw" = pocketbase mit den Pfaden dieses Containers, z. B. "hw totp status"
RUN printf '#!/bin/sh\nexec pocketbase "$@" --dir=/pb/pb_data --hooksDir=/pb/pb_hooks --migrationsDir=/pb/pb_migrations --publicDir=/pb/pb_public\n' \
      > /usr/local/bin/hw && chmod +x /usr/local/bin/hw

EXPOSE 8090
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- http://127.0.0.1:8090/api/health >/dev/null || exit 1
CMD ["hw", "serve", "--http=0.0.0.0:8090", "--hooksWatch=false", "--origins=https://hw.deak.it"]
