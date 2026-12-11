const path = require('path');
const dotenv = require('dotenv');
const { PrismaClient } = require('@prisma/client');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

function parseDbTarget(rawUrl, label) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`[PERF-SAFETY] ${label} không phải URL hợp lệ.`);
  }
  const host = (parsed.hostname || '').toLowerCase();
  const dbName = (parsed.pathname || '').replace(/^\//, '');
  return { host, dbName };
}

function assertSafePerfEnv() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('[PERF-SAFETY] Từ chối chạy khi NODE_ENV=production.');
  }

  const perfUrl = (process.env.DATABASE_URL_PERF || '').trim();
  if (!perfUrl) {
    throw new Error('[PERF-SAFETY] Thiếu biến môi trường DATABASE_URL_PERF trong backend/.env.');
  }

  const perfTarget = parseDbTarget(perfUrl, 'DATABASE_URL_PERF');
  if (!perfTarget.host || !perfTarget.dbName) {
    throw new Error('[PERF-SAFETY] DATABASE_URL_PERF thiếu hostname hoặc tên database.');
  }

  const mainUrl = (process.env.DATABASE_URL || '').trim();
  if (mainUrl) {
    const mainTarget = parseDbTarget(mainUrl, 'DATABASE_URL');
    if (perfTarget.host === mainTarget.host && perfTarget.dbName === mainTarget.dbName) {
      throw new Error(
        `[PERF-SAFETY] DATABASE_URL_PERF trùng với DATABASE_URL (host=${perfTarget.host}, db=${perfTarget.dbName}). Tuyệt đối không chạy trên DB chính!`
      );
    }
  }

  return { perfUrl, perfTarget };
}

function createPerfPrismaClient() {
  const { perfUrl, perfTarget } = assertSafePerfEnv();
  const prisma = new PrismaClient({
    datasources: {
      db: { url: perfUrl }
    }
  });
  return { prisma, perfTarget };
}

module.exports = {
  assertSafePerfEnv,
  createPerfPrismaClient
};

