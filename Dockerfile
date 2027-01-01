# One image: the API, which also serves the built website.
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY client/package.json client/
COPY server/package.json server/
RUN npm ci
COPY shared shared
COPY server server
COPY client client
RUN npm run typecheck && npm run build

FROM node:22-slim
ENV NODE_ENV=production PORT=4100 SERVE_CLIENT=true
WORKDIR /app
COPY package.json package-lock.json ./
COPY client/package.json client/
COPY server/package.json server/
RUN npm ci --omit=dev -w server && npm cache clean --force
COPY --from=build /app/server/dist server/dist
COPY --from=build /app/client/dist client/dist
RUN mkdir -p server/var/uploads && chown -R node:node server/var
USER node
EXPOSE 4100
HEALTHCHECK --interval=20s --timeout=5s --start-period=20s CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "server/dist/index.js"]
