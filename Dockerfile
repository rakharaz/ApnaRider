FROM node:20-alpine AS base

RUN apk add --no-cache libc6-compat openssl
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
ENV DATABASE_URL="mysql://root:rootpassword@localhost:3306/smartrider"
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci
RUN npx prisma generate

FROM deps AS builder
COPY . .
RUN npx prisma generate
RUN npm run build
RUN npm prune --omit=dev \
  && npx prisma generate

FROM base AS runner
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

RUN addgroup --system --gid 1001 nextjs \
  && adduser --system --uid 1001 nextjs

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder --chown=nextjs:nextjs /app/.next ./.next
COPY --from=builder --chown=nextjs:nextjs /app/public ./public
COPY --from=builder --chown=nextjs:nextjs /app/prisma ./prisma
COPY --from=builder --chown=nextjs:nextjs /app/next.config.js ./next.config.js
COPY --from=builder --chown=nextjs:nextjs /app/package.json ./package.json
RUN mkdir -p /app/public/uploads/slips \
  && chown -R nextjs:nextjs /app/public/uploads

USER nextjs
EXPOSE 3000
CMD ["npm", "run", "start"]
