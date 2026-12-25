import { PrismaClient } from '@prisma/client';

const TIDB_GATEWAY_TARGET = 'gateway01.ap-southeast-1.prod.aws.tidbcloud.com:4000/test?sslaccept=strict';

function resolveDatabaseUrl(rawUrl) {
  if (!rawUrl) return rawUrl;
  const idx = rawUrl.lastIndexOf('@tidbcloud.com');
  if (idx === -1) return rawUrl;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.hostname === 'tidbcloud.com') {
      return `${rawUrl.slice(0, idx + 1)}${TIDB_GATEWAY_TARGET}`;
    }
  } catch {
    return `${rawUrl.slice(0, idx + 1)}${TIDB_GATEWAY_TARGET}`;
  }
  return rawUrl;
}

const g = globalThis;
const url = resolveDatabaseUrl(process.env.DATABASE_URL);

export const prisma =
  g.__prisma ||
  new PrismaClient(url ? { datasources: { db: { url } } } : undefined);

if (process.env.NODE_ENV !== 'production') g.__prisma = prisma;
