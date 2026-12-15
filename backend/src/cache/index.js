let Redis = null;
try {
  Redis = require('ioredis');
} catch {
  Redis = null;
}
const {
  PROJECT_KEY_TYPES,
  ALL_PROJECT_KEY_TYPES,
  projectCacheKeys,
  selectProjectKeys,
} = require('./cacheKeys');

const DEFAULT_TTL_SECONDS = parsePositiveInt(process.env.CACHE_TTL_SECONDS, 60);
const MAX_CACHE_VALUE_BYTES = 200 * 1024; // 200KB
const DEFAULT_CIRCUIT_ERROR_THRESHOLD = 3;
const DEFAULT_CIRCUIT_COOLDOWN_MS = 10000;

function parsePositiveInt(value, fallback) {
  if (value === undefined || value === null || String(value).trim() === '') {
    return fallback;
  }
  const parsed = Number.parseInt(String(value).trim(), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function sanitizeError(err) {
  if (!err) return 'UNKNOWN_ERROR';
  const code = err.code || err.name || 'REDIS_ERR';
  const rawMsg = typeof err.message === 'string' ? err.message : String(err);
  const cleanMsg = rawMsg
    .replace(/rediss?:\/\/[^\s'"]+/gi, '[REDACTED_URL]')
    .slice(0, 120);
  return `${code}: ${cleanMsg}`;
}

function buildRedisOptions(redisUrl) {
  const options = {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    connectTimeout: 2000,
    commandTimeout: 800,
    enableOfflineQueue: false,
    retryStrategy(times) {
      if (times > 3) return null;
      return Math.min(times * 200, 1000);
    },
  };
  if (typeof redisUrl === 'string' && redisUrl.trim().toLowerCase().startsWith('rediss://')) {
    options.tls = {};
  }
  return options;
}

function createCacheManager(config = {}) {
  const env = config.env || process.env;
  const redisUrl = config.redisUrl !== undefined ? config.redisUrl : (env.REDIS_URL || '').trim();
  const cacheEnabledFlag = config.enabled !== undefined
    ? Boolean(config.enabled)
    : String(env.CACHE_ENABLED || 'true').trim().toLowerCase() !== 'false';
  const defaultTtlSeconds = parsePositiveInt(
    config.defaultTtlSeconds !== undefined ? config.defaultTtlSeconds : env.CACHE_TTL_SECONDS,
    DEFAULT_TTL_SECONDS
  );
  const circuitErrorThreshold = parsePositiveInt(
    config.circuitErrorThreshold,
    DEFAULT_CIRCUIT_ERROR_THRESHOLD
  );
  const circuitCooldownMs = parsePositiveInt(
    config.circuitCooldownMs,
    DEFAULT_CIRCUIT_COOLDOWN_MS
  );
  const logger = config.logger || console;

  let client = config.client || null;
  const enabled = Boolean(client || (redisUrl && cacheEnabledFlag));

  if (!client && enabled && Redis) {
    try {
      client = new Redis(redisUrl, buildRedisOptions(redisUrl));
      client.on('error', (err) => {
        // Bắt sự kiện 'error' để không crash tiến trình; không log URL/password
        if (!config.silentErrors) {
          logger.warn(`[Cache] Redis error (${sanitizeError(err)})`);
        }
      });
    } catch (err) {
      logger.warn(`[Cache] Redis init failed (${sanitizeError(err)}), falling back to no-op`);
      client = null;
    }
  } else if (!client && enabled && !Redis) {
    logger.warn('[Cache] ioredis not installed, falling back to no-op');
  }

  let active = Boolean(client && cacheEnabledFlag);

  const stats = {
    hits: 0,
    misses: 0,
    errors: 0,
    skippedOversize: 0,
  };

  let consecutiveErrors = 0;
  let circuitOpenUntil = 0;

  function isCircuitOpen() {
    if (circuitOpenUntil === 0) return false;
    if (Date.now() < circuitOpenUntil) return true;
    circuitOpenUntil = 0;
    return false;
  }

  function recordSuccess() {
    consecutiveErrors = 0;
    circuitOpenUntil = 0;
  }

  function recordError(op, err) {
    stats.errors += 1;
    consecutiveErrors += 1;
    if (consecutiveErrors >= circuitErrorThreshold) {
      circuitOpenUntil = Date.now() + circuitCooldownMs;
    }
    logger.warn(`[Cache] ${op} fallback to DB (${sanitizeError(err)})`);
  }

  async function ensureConnected() {
    if (!client) return false;
    if (client.status === 'wait') {
      await client.connect();
    }
    return true;
  }

  async function getOrSet(key, ttlSeconds, loader) {
    let effectiveTtl = ttlSeconds;
    let loaderFn = loader;
    if (typeof ttlSeconds === 'function') {
      loaderFn = ttlSeconds;
      effectiveTtl = defaultTtlSeconds;
    }
    const ttl = parsePositiveInt(effectiveTtl, defaultTtlSeconds);

    if (!active || !key || isCircuitOpen()) {
      return loaderFn();
    }

    let cacheReadSucceeded = false;
    try {
      await ensureConnected();
      const raw = await client.get(key);
      cacheReadSucceeded = true;

      if (raw !== null && raw !== undefined) {
        try {
          const parsed = JSON.parse(raw);
          recordSuccess();
          stats.hits += 1;
          return parsed;
        } catch (parseErr) {
          recordError('JSON_PARSE', parseErr);
          return loaderFn();
        }
      }

      recordSuccess();
      stats.misses += 1;
    } catch (err) {
      recordError('GET', err);
      return loaderFn();
    }

    const value = await loaderFn();
    if (!cacheReadSucceeded || value === undefined) {
      return value;
    }

    try {
      const serialized = JSON.stringify(value);
      if (typeof serialized !== 'string') {
        return value;
      }
      if (Buffer.byteLength(serialized, 'utf8') > MAX_CACHE_VALUE_BYTES) {
        stats.skippedOversize += 1;
        return value;
      }
      await ensureConnected();
      await client.set(key, serialized, 'EX', ttl);
      recordSuccess();
    } catch (err) {
      recordError('SET', err);
    }

    return value;
  }

  async function invalidate(...keys) {
    if (!active || isCircuitOpen()) return 0;
    const flatKeys = keys
      .flat(Infinity)
      .filter((k) => typeof k === 'string' && k.length > 0);
    const uniqueKeys = [...new Set(flatKeys)];
    if (uniqueKeys.length === 0) return 0;

    try {
      await ensureConnected();
      const deleted = await client.del(...uniqueKeys);
      recordSuccess();
      return deleted;
    } catch (err) {
      recordError('DEL', err);
      return 0;
    }
  }

  function getCacheStats() {
    return {
      enabled: active,
      hits: stats.hits,
      misses: stats.misses,
      errors: stats.errors,
      skippedOversize: stats.skippedOversize,
      circuitOpen: isCircuitOpen(),
      consecutiveErrors,
    };
  }

  function resetCacheStats() {
    stats.hits = 0;
    stats.misses = 0;
    stats.errors = 0;
    stats.skippedOversize = 0;
    consecutiveErrors = 0;
    circuitOpenUntil = 0;
  }

  async function close() {
    if (client && typeof client.quit === 'function') {
      try {
        if (client.status !== 'end' && client.status !== 'wait') {
          await client.quit();
        } else if (typeof client.disconnect === 'function') {
          client.disconnect();
        }
      } catch {
        if (typeof client.disconnect === 'function') {
          client.disconnect();
        }
      }
    }
  }

  function setClient(newClient, options = {}) {
    client = newClient || null;
    const nextEnabled = options.enabled !== undefined ? Boolean(options.enabled) : Boolean(client);
    active = Boolean(client && nextEnabled);
    consecutiveErrors = 0;
    circuitOpenUntil = 0;
  }

  return {
    getOrSet,
    invalidate,
    getCacheStats,
    resetCacheStats,
    isCacheEnabled: () => active,
    defaultTtlSeconds,
    close,
    setClient,
    get client() {
      return client;
    },
  };
}

const defaultCache = createCacheManager();

if (process.env.NODE_ENV !== 'test') {
  console.log(
    defaultCache.isCacheEnabled()
      ? `[Cache] Redis cache enabled (ttl=${defaultCache.defaultTtlSeconds}s)`
      : '[Cache] Redis cache disabled (no-op)'
  );
}

async function invalidateProject(projectId, types) {
  if (!projectId) return 0;
  const keysToDelete = selectProjectKeys(projectId, types);
  if (keysToDelete.length === 0) return 0;
  return defaultCache.invalidate(...keysToDelete);
}

module.exports = {
  getOrSet: defaultCache.getOrSet,
  invalidate: defaultCache.invalidate,
  invalidateProject,
  projectCacheKeys,
  selectProjectKeys,
  PROJECT_KEY_TYPES,
  ALL_PROJECT_KEY_TYPES,
  getCacheStats: defaultCache.getCacheStats,
  resetCacheStats: defaultCache.resetCacheStats,
  isCacheEnabled: defaultCache.isCacheEnabled,
  closeCache: defaultCache.close,
  setCacheClientForTest: defaultCache.setClient,
  createCacheManager,
  buildRedisOptions,
  DEFAULT_TTL_SECONDS: defaultCache.defaultTtlSeconds,
  MAX_CACHE_VALUE_BYTES,
};

