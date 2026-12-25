# Production image (docs/deploy.md). Build: docker build -t ajr-crm .
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:22-alpine AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN addgroup -S app && adduser -S app -G app
COPY --from=build --chown=app:app /app/.next/standalone ./
# The commands of docs/deploy.md. Next.js packs these two packages into its own files, so the scripts need their own copy
# (neither has dependencies). Checked by scripts/check-image.sh.
COPY --from=build --chown=app:app /app/scripts/db-migrate.mjs /app/scripts/create-user.mjs /app/scripts/db-move.mjs /app/scripts/active-db.mjs ./scripts/
COPY --from=deps --chown=app:app /app/node_modules/postgres ./node_modules/postgres
COPY --from=deps --chown=app:app /app/node_modules/bcryptjs ./node_modules/bcryptjs
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "server.js"]
