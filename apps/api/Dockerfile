# Build from the repository root: docker build -f apps/api/Dockerfile .
FROM node:26-alpine
# Recordings are converted with ffmpeg before they are scored.
RUN apk add --no-cache ffmpeg && npm install -g pnpm@12.21.0
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/content/package.json packages/content/
COPY packages/contracts/package.json packages/contracts/
COPY packages/scoring/package.json packages/scoring/
RUN pnpm install --frozen-lockfile --prod --filter "@ds/api..." && rm -rf /root/.local/share/pnpm /root/.cache /root/.npm

COPY apps/api apps/api
COPY packages/content packages/content
COPY packages/contracts packages/contracts

# The counts live here; a new volume takes its owner from this folder.
RUN mkdir /data && chown node:node /data
USER node
ENV NODE_ENV=production API_HOST=0.0.0.0 API_PORT=8790 LIMITS_FILE=/data/limits.json TSX_DISABLE_CACHE=1
EXPOSE 8790
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --start-interval=1s \
  CMD node -e "fetch('http://127.0.0.1:8790/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
WORKDIR /app/apps/api
CMD ["node", "--import", "tsx", "src/server.ts"]
