# Garage: web app built with Vite, served with its API by a small Node server.
FROM node:22-alpine AS web
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM node:22-alpine
ARG VERSION=dev
ENV NODE_ENV=production PORT=3000 DATA_DIR=/data BACKUP_DIR=/backups STATIC_DIR=/app/web/dist GARAGE_VERSION=$VERSION
WORKDIR /app
COPY server/package.json server/package-lock.json ./server/
RUN cd server && npm ci --omit=dev
COPY server/ ./server/
COPY --from=web /app/web/dist ./web/dist
# The server's emails use the app's reminder logic straight from its source (Node 22.18+ runs TypeScript files).
COPY web/src/lib/model.ts web/src/lib/notify.ts web/src/lib/mentions.ts web/src/lib/actions.ts web/src/lib/ai.ts web/src/lib/tyres.ts web/src/lib/manual.ts ./web/src/lib/
# cloudflared for the Cloudflare tunnel (Admin settings). It's a static binary; the image picks the right architecture.
# Pinned so a cloudflared release can't change the image under us; bump it deliberately.
COPY --from=cloudflare/cloudflared:2026.12.0 /usr/local/bin/cloudflared /usr/local/bin/cloudflared
RUN mkdir -p /data /backups && chown node:node /data /backups && chmod 0700 /backups
USER node
VOLUME ["/data", "/backups"]
EXPOSE 3000
HEALTHCHECK CMD wget -qO- http://localhost:3000/api/state >/dev/null || exit 1
CMD ["node", "--disable-warning=ExperimentalWarning", "server/index.js"]
