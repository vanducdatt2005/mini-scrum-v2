require('dotenv').config();
const { PrismaClient } = require('@prisma/client');

const DEFAULT_CONNECTION_LIMIT = 5;
const DEFAULT_POOL_TIMEOUT = 10;

function parsePositiveInt(value, defaultValue) {
  if (value === undefined || value === null || String(value).trim() === '') {
    return defaultValue;
  }
  const parsed = Number.parseInt(String(value).trim(), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return defaultValue;
  }
  return parsed;
}

function getPoolConfig(env = process.env) {
  return {
    connectionLimit: parsePositiveInt(env.PRISMA_CONNECTION_LIMIT, DEFAULT_CONNECTION_LIMIT),
    poolTimeout: parsePositiveInt(env.PRISMA_POOL_TIMEOUT, DEFAULT_POOL_TIMEOUT),
  };
}

/**
 * Append connection_limit and pool_timeout to a PostgreSQL URL without overwriting existing params.
 */
function buildPooledDatabaseUrl(rawUrl, options = {}) {
  if (!rawUrl || typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return rawUrl;
  }

  const connectionLimit = parsePositiveInt(options.connectionLimit, DEFAULT_CONNECTION_LIMIT);
  const poolTimeout = parsePositiveInt(options.poolTimeout, DEFAULT_POOL_TIMEOUT);

  try {
    const url = new URL(rawUrl);
    if (!url.searchParams.has('connection_limit')) {
      url.searchParams.set('connection_limit', String(connectionLimit));
    }
    if (!url.searchParams.has('pool_timeout')) {
      url.searchParams.set('pool_timeout', String(poolTimeout));
    }
    return url.toString();
  } catch {
    return rawUrl;
  }
}

const poolConfig = getPoolConfig();
const pooledUrl = buildPooledDatabaseUrl(process.env.DATABASE_URL, poolConfig);

const prisma =
  globalThis.__prisma ||
  new PrismaClient(
    pooledUrl ? { datasources: { db: { url: pooledUrl } } } : undefined
  );

if (!globalThis.__prisma) {
  globalThis.__prisma = prisma;
  console.log(
    `[Prisma] Pool config: connection_limit=${poolConfig.connectionLimit}, pool_timeout=${poolConfig.poolTimeout}s`
  );
}

module.exports = {
  prisma,
  buildPooledDatabaseUrl,
  getPoolConfig,
  DEFAULT_CONNECTION_LIMIT,
  DEFAULT_POOL_TIMEOUT,
};

