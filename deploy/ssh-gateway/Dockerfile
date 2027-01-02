FROM node:24-alpine AS deps
WORKDIR /app
RUN corepack enable pnpm
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --prod --frozen-lockfile --no-optional --ignore-scripts
FROM node:24-alpine AS putty
WORKDIR /tmp
RUN apk fetch --no-cache putty && tar xf putty-*.apk usr/bin/puttygen
FROM node:24-alpine
COPY --from=putty /tmp/usr/bin/puttygen /usr/local/bin/puttygen
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY server.mjs putty.mjs ./
USER node
CMD ["node","server.mjs"]
