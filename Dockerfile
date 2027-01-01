# Garage: web app built with Vite, served with its API by a small Node server.
# Both build stages run on the builder's own CPU, even for the arm64 image: their output (the built web app, and the
# server's packages, which are plain JavaScript) is the same on every CPU, and building under emulation is slow.
FROM --platform=$BUILDPLATFORM node:22-alpine AS web
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM --platform=$BUILDPLATFORM node:22-alpine AS deps
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev

FROM node:22-alpine
ARG VERSION=dev
ENV NODE_ENV=production PORT=3000 DATA_DIR=/data BACKUP_DIR=/backups STATIC_DIR=/app/web/dist GARAGE_VERSION=$VERSION
WORKDIR /app
COPY server/ ./server/
COPY --from=deps /app/server/node_modules ./server/node_modules
COPY --from=web /app/web/dist ./web/dist
# The server's emails use the app's reminder logic straight from its source (Node 22.18+ runs TypeScript files).
COPY web/src/lib/model.ts web/src/lib/i18n.ts web/src/lib/notify.ts web/src/lib/mentions.ts web/src/lib/actions.ts web/src/lib/ai.ts web/src/lib/tyres.ts web/src/lib/manual.ts web/src/lib/vin.ts ./web/src/lib/
# cloudflared for the Cloudflare tunnel (Admin settings). It's a static binary; the image picks the right architecture.
# Pinned so a cloudflared release can't change the image under us; bump it deliberately.
COPY --from=cloudflare/cloudflared:2026.12.0 /usr/local/bin/cloudflared /usr/local/bin/cloudflared
# Tesseract reads receipt photos and scanned manual pages on the server (/api/ocr), so phones don't have to.
RUN apk add --no-cache tesseract-ocr tesseract-ocr-data-eng
# The CrowdSec log source, parser and scenario. Garage copies them into the shared volume at start, and the CrowdSec container installs them from there.
COPY docker/crowdsec/ ./crowdsec-config/
# /crowdsec-logs: where Garage writes auth events for a CrowdSec container to read (GARAGE_CROWDSEC_LOG_DIR, compose-crowdsec.yaml).
RUN mkdir -p /data /backups /crowdsec-logs && chown node:node /data /backups /crowdsec-logs && chmod 0700 /backups
USER node
VOLUME ["/data", "/backups"]
EXPOSE 3000
HEALTHCHECK CMD wget -qO- http://localhost:3000/api/health >/dev/null || exit 1
CMD ["node", "--disable-warning=ExperimentalWarning", "server/index.js"]
