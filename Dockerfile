FROM node:22-alpine
RUN apk add --no-cache openssl

EXPOSE 3000

WORKDIR /app

ENV NODE_ENV=production

COPY package.json package-lock.json* ./

RUN npm ci --omit=dev && npm cache clean --force

COPY . .

# Gera o Prisma Client no build (não a cada inicialização) para encurtar o
# cold start do plano gratuito do Render.
RUN npx prisma generate && npm run build

# Migrações usam DIRECT_URL (conexão direta do Neon, sem pooler).
CMD ["sh", "-c", "npx prisma migrate deploy && npm run start"]
