const fs = require('fs');
const path = require('path');
const { sanitizeFileName } = require('../services/attachmentService');

const uploadDir = path.resolve(__dirname, '../../uploads');

function ensureUploadDir() {
  if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
  }
}

/**
 * Chuẩn hóa key hoặc fileUrl (/uploads/<key>) thành đường dẫn an toàn trong uploadDir.
 * Chống path traversal (.., /, \, null byte).
 */
function resolveSafeFile(keyOrUrl) {
  if (!keyOrUrl || typeof keyOrUrl !== 'string') return null;

  let raw = keyOrUrl.replace(/\0/g, '').trim();
  if (!raw) return null;

  if (raw.startsWith('/uploads/')) {
    raw = raw.slice('/uploads/'.length);
  }

  // Không cho phép đường dẫn lồng nhau hoặc ký tự traversal
  if (raw.includes('/') || raw.includes('\\') || raw.includes('..')) {
    raw = path.basename(raw.replace(/[\\/]+/g, '/'));
  }

  if (!raw || raw === '.' || raw === '..') return null;

  const resolved = path.resolve(uploadDir, raw);
  if (!resolved.startsWith(uploadDir + path.sep)) {
    return null;
  }

  return { key: raw, filePath: resolved };
}

function getUrl(key) {
  const resolved = resolveSafeFile(key);
  if (!resolved) {
    throw new Error('Storage key không hợp lệ');
  }
  return `/uploads/${resolved.key}`;
}

async function save(file) {
  if (!file || (!file.buffer && !file.path)) {
    throw new Error('Dữ liệu tệp tải lên không hợp lệ');
  }

  ensureUploadDir();

  const rand = Math.random().toString(36).slice(2, 8);
  const safeName = sanitizeFileName(file.originalname);
  const key = `${Date.now()}-${rand}-${safeName}`;
  const resolved = resolveSafeFile(key);

  if (!resolved) {
    throw new Error('Không thể tạo key lưu trữ an toàn');
  }

  if (file.buffer) {
    await fs.promises.writeFile(resolved.filePath, file.buffer);
  } else {
    await fs.promises.copyFile(file.path, resolved.filePath);
    try {
      await fs.promises.unlink(file.path);
    } catch {
      // Bỏ qua nếu file tạm đã bị xóa
    }
  }

  return {
    key: resolved.key,
    url: getUrl(resolved.key)
  };
}

async function remove(keyOrUrl) {
  if (!keyOrUrl) return false;
  try {
    const resolved = resolveSafeFile(keyOrUrl);
    if (!resolved) return false;
    if (fs.existsSync(resolved.filePath)) {
      await fs.promises.unlink(resolved.filePath);
      return true;
    }
    return false;
  } catch (err) {
    console.warn('[Storage:local] Không thể xóa file:', err.message);
    return false;
  }
}

async function getFilePath(keyOrUrl) {
  const resolved = resolveSafeFile(keyOrUrl);
  if (!resolved) return null;
  try {
    await fs.promises.access(resolved.filePath, fs.constants.R_OK);
    return resolved.filePath;
  } catch {
    return null;
  }
}

module.exports = {
  name: 'local',
  save,
  getUrl,
  remove,
  getFilePath
};

