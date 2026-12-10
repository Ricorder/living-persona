# syntax=docker/dockerfile:1

# Сборка. Слой зависимостей отделён от слоя кода, чтобы pnpm install не
# переделывался на каждую правку.
FROM node:26.5.1-bookworm-slim AS builder

# Corepack больше не входит в официальные образы Node (проверено сборкой:
# `corepack: not found`, exit 127), поэтому pnpm ставится явно — той же версии,
# что указана в packageManager корневого package.json.
RUN npm install -g pnpm@12.9.1

WORKDIR /repo

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY apps/web/package.json ./apps/web/
COPY packages/contracts/package.json ./packages/contracts/
COPY packages/characters/package.json ./packages/characters/
COPY packages/avatar/package.json ./packages/avatar/

RUN pnpm install --frozen-lockfile

COPY . .

RUN pnpm --filter web build

# Рантайм. Из монорепо берётся только standalone-вывод Next: в образе нет
# devDependencies, исходников пакетов и node_modules целиком.
FROM node:26.5.1-bookworm-slim AS runner

ENV NODE_ENV=production
WORKDIR /app

RUN addgroup --system --gid 1001 nodejs \
 && adduser --system --uid 1001 nextjs

# outputFileTracingRoot = корень монорепо, поэтому внутри standalone сохраняется
# раскладка /app/apps/web/server.js + /app/node_modules.
COPY --from=builder --chown=nextjs:nodejs /repo/apps/web/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /repo/apps/web/.next/static ./apps/web/.next/static

# Каталог для базы и карточек, созданных через админку. В проде монтируется томом,
# чтобы история диалога переживала пересоздание контейнера.
RUN mkdir -p /app/apps/web/data && chown -R nextjs:nodejs /app/apps/web/data

USER nextjs

ENV HOSTNAME=0.0.0.0
ENV PORT=3000
ENV DATABASE_PATH=/app/apps/web/data/persona.db
EXPOSE 3000

CMD ["node", "apps/web/server.js"]
