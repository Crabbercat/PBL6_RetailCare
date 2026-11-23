FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine
WORKDIR /app
# Settings: /app/config.json (paths in it are relative to /app). Model endpoint: mounted at
# /home/node/.config/retail-care/assistant-gateway/config.json (see compose.yaml). Env: secrets only.
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json config.json ./
COPY prompts ./prompts
COPY kb ./kb
COPY contract ./contract
RUN mkdir -p /app/data && chown node:node /app/data
USER node
EXPOSE 8090
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8090/healthz || exit 1
CMD ["node", "dist/server.js"]
