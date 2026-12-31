# Imagem leve, node 20 LTS
FROM node:20-slim

# Dependências nativas + Chromium para compilar better-sqlite3 e gerar PDFs
RUN apt-get update && apt-get install -y --no-install-recommends \
      python3 make g++ ca-certificates chromium ffmpeg \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Instala deps de produção primeiro (cache layer)
COPY package*.json ./
RUN npm install --omit=dev

# Copia o resto do código
COPY . .

# O Railway (e outros) injetam a variável PORT
ENV NODE_ENV=production
ENV PORT=3000
ENV CHROMIUM_PATH=/usr/bin/chromium
EXPOSE 3000

# Para que a BD SQLite viva num volume persistente, monta-o em /data
# e define DATABASE_PATH=/data/portal.db nas variáveis do serviço.

# Arranca pela camada CRM e carrega automaticamente todos os seeds diários de prospects
CMD ["node", "backend/run.js"]
