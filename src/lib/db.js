import { PrismaClient } from '@prisma/client';

const TIDB_GATEWAY_HOST = 'gateway01.ap-southeast-1.prod.aws.tidbcloud.com';
const TIDB_GATEWAY_TARGET = `${TIDB_GATEWAY_HOST}:4000/test?sslaccept=strict`;
const TIDB_FALLBACK_URL = `mysql://4Vw4PAKU1zwEEdD.root:Hj1x6J00BVWlAL5w@${TIDB_GATEWAY_TARGET}`;

function resolveDatabaseUrl(rawUrl) {
  const isVercel = Boolean(process.env.VERCEL);
  const isProd = process.env.NODE_ENV === 'production';

  if (!rawUrl) {
    return isVercel || isProd ? TIDB_FALLBACK_URL : rawUrl;
  }

  let hostname = '';
  try {
    hostname = new URL(rawUrl).hostname;
  } catch {
    if (isVercel || isProd) return TIDB_FALLBACK_URL;
    return rawUrl;
  }

  if (hostname === 'tidbcloud.com') {
    const idx = rawUrl.lastIndexOf('@tidbcloud.com');
    if (idx !== -1) return `${rawUrl.slice(0, idx + 1)}${TIDB_GATEWAY_TARGET}`;
    return TIDB_FALLBACK_URL;
  }

  if (
    isVercel &&
    (!hostname.includes(TIDB_GATEWAY_HOST) ||
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === 'mysql')
  ) {
    return TIDB_FALLBACK_URL;
  }

  if (isProd && hostname === 'mysql') {
    return TIDB_FALLBACK_URL;
  }

  return rawUrl;
}

const g = globalThis;
const url = resolveDatabaseUrl(process.env.DATABASE_URL);

export const prisma =
  g.__prisma ||
  new PrismaClient(url ? { datasources: { db: { url } } } : undefined);

if (process.env.NODE_ENV !== 'production') g.__prisma = prisma;
