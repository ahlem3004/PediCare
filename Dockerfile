# ============================================================================
# PediCare — image de production
# Interface statique + API Express + Prisma, dans une seule image légère.
# ============================================================================
FROM node:22-alpine AS deps

WORKDIR /app
# Outils de compilation pour les dépendances natives éventuelles.
RUN apk add --no-cache python3 make g++ openssl

COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev

# ----------------------------------------------------------------------------
FROM node:22-alpine AS runtime

WORKDIR /app
ENV NODE_ENV=production
RUN apk add --no-cache openssl curl

COPY --from=deps /app/node_modules ./node_modules
COPY backend/package.json ./package.json
COPY backend/prisma ./prisma
COPY backend/prisma.config.ts ./prisma.config.ts
COPY backend/src ./src
COPY backend/scripts ./scripts

# L'interface est servie par Express : on la copie à côté du backend.
COPY index.html doctors.html doctor.html login.html register.html book.html \
     dashboard-parent.html dashboard-pediatre.html dashboard-secretaire.html dashboard-admin.html ./
COPY css ./css
COPY js ./js
COPY assets ./assets

# Le serveur cherche le frontend dans ../public par défaut : on aligne le chemin.
ENV FRONTEND_DIR=/app

# Utilisateur non privilégié.
RUN addgroup -S pedicare && adduser -S pedicare -G pedicare && chown -R pedicare:pedicare /app
USER pedicare

EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD curl -fsS http://127.0.0.1:4000/api/v1/health || exit 1

# Les migrations sont appliquées au démarrage (idempotent), puis le serveur démarre.
CMD ["sh", "-c", "npx prisma migrate deploy && node src/server.js"]
