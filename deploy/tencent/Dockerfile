FROM node:24-bookworm-slim

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY --chown=node:node . .
RUN npm run build:client && mkdir -p /app/.data && chown node:node /app/.data

ENV NODE_ENV=production
USER node
EXPOSE 4174
CMD ["node", "server/index.mjs"]
