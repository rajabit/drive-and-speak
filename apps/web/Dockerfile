# Build from the repository root: docker build -f apps/web/Dockerfile .
FROM node:26-alpine AS build
RUN npm install -g pnpm@12.21.0
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/content/package.json packages/content/
COPY packages/contracts/package.json packages/contracts/
COPY packages/scoring/package.json packages/scoring/
RUN pnpm install --frozen-lockfile --filter "@ds/web..."

COPY tools/copy-vendor.mjs tools/
COPY apps/web apps/web
COPY packages packages
RUN pnpm --filter @ds/web build

FROM nginx:stable-alpine
# Runs as the nginx user with a read-only disk: everything it writes goes to /tmp.
RUN sed -i -e '/^user /d' -e 's#^pid .*#pid /tmp/nginx.pid;#' /etc/nginx/nginx.conf
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY apps/web/start.sh /start.sh
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
USER nginx
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --start-interval=1s \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1
# Skips the image's start-up scripts, which want to edit the configuration.
ENTRYPOINT ["sh", "/start.sh"]
