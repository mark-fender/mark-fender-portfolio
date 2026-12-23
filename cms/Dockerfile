# Strapi for Render. The admin panel is built here, so the 512 MB runtime never has to build it.
FROM node:26.15.1-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends build-essential python3 \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ENV NODE_ENV=production STRAPI_TELEMETRY_DISABLED=true
RUN npm run build && npm prune --omit=dev

FROM node:26.15.1-slim
WORKDIR /app
ENV NODE_ENV=production STRAPI_TELEMETRY_DISABLED=true NODE_OPTIONS=--max-old-space-size=384
COPY --from=build --chown=node:node /app ./
USER node
EXPOSE 1337
CMD ["npm", "run", "start"]
