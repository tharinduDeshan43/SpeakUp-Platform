FROM node:24-bookworm-slim
WORKDIR /opt/speak
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package*.json ./
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm ci --ignore-scripts --no-fund
COPY . .
RUN npm run generate && npm run build && mkdir -p .local && chown node:node .local
USER node
CMD ["node","--import","tsx","api/server.ts"]
