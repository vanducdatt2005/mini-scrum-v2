const { sanitizeFileName } = require('../services/attachmentService');

const DEFAULT_URL_TTL_SECONDS = 300; // 5 phút

function inferResourceType(mimetype, originalname) {
  const mime = String(mimetype || '').toLowerCase();
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/') || mime.startsWith('audio/')) return 'video';
  const ext = String(originalname || '').toLowerCase();
  if (/\.(jpg|jpeg|png|gif|webp)$/.test(ext)) return 'image';
  if (/\.(mp4|webm|mov|mp3|wav|ogg|m4a)$/.test(ext)) return 'video';
  return 'raw';
}

function normalizeTarget(keyOrMeta) {
  if (!keyOrMeta) return null;
  if (typeof keyOrMeta === 'string') {
    const publicId = keyOrMeta.trim();
    return publicId ? { publicId, resourceType: 'raw' } : null;
  }
  if (typeof keyOrMeta === 'object' && keyOrMeta.publicId) {
    return {
      publicId: String(keyOrMeta.publicId).trim(),
      resourceType: keyOrMeta.resourceType || 'raw',
      expiresInSeconds: keyOrMeta.expiresInSeconds
    };
  }
  return null;
}

function getDefaultSdk() {
  if (!process.env.CLOUDINARY_URL) {
    throw new Error('Thiếu biến môi trường CLOUDINARY_URL khi sử dụng STORAGE_DRIVER=cloudinary');
  }
  const cloudinary = require('cloudinary').v2;
  cloudinary.config({ secure: true });
  return cloudinary;
}

function createCloudinaryDriver({ sdk, ttlSeconds } = {}) {
  const resolveSdk = () => sdk || getDefaultSdk();
  const defaultTtl = Number(ttlSeconds || process.env.CLOUDINARY_URL_TTL_SECONDS) || DEFAULT_URL_TTL_SECONDS;

  async function save(file) {
    if (!file || (!file.buffer && !file.path)) {
      throw new Error('Dữ liệu tệp tải lên không hợp lệ');
    }

    const cloudinary = resolveSdk();
    const resourceType = inferResourceType(file.mimetype, file.originalname);
    const rand = Math.random().toString(36).slice(2, 8);
    const safeName = sanitizeFileName(file.originalname);
    const publicId = `mini-scrum/attachments/${Date.now()}-${rand}-${safeName}`;

    const uploadOptions = {
      public_id: publicId,
      resource_type: resourceType,
      type: 'authenticated',
      overwrite: false
    };

    let result;
    if (file.buffer) {
      result = await new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(uploadOptions, (err, res) => {
          if (err) return reject(err);
          resolve(res);
        });
        stream.end(file.buffer);
      });
    } else {
      result = await cloudinary.uploader.upload(file.path, uploadOptions);
    }

    const finalPublicId = result?.public_id || publicId;
    const finalResourceType = result?.resource_type || resourceType;

    return {
      key: finalPublicId,
      publicId: finalPublicId,
      resourceType: finalResourceType,
      url: null
    };
  }

  function getUrl(keyOrMeta) {
    const target = normalizeTarget(keyOrMeta);
    if (!target) {
      throw new Error('publicId không hợp lệ');
    }

    const cloudinary = resolveSdk();
    const ttl = Number(target.expiresInSeconds) || defaultTtl;
    const expiresAt = Math.floor(Date.now() / 1000) + ttl;

    return cloudinary.url(target.publicId, {
      resource_type: target.resourceType,
      type: 'authenticated',
      sign_url: true,
      secure: true,
      expires_at: expiresAt
    });
  }

  async function remove(keyOrMeta) {
    const target = normalizeTarget(keyOrMeta);
    if (!target) return false;

    try {
      const cloudinary = resolveSdk();
      const res = await cloudinary.uploader.destroy(target.publicId, {
        resource_type: target.resourceType,
        type: 'authenticated',
        invalidate: true
      });
      return res?.result === 'ok' || res?.result === 'not found';
    } catch (err) {
      console.warn('[Storage:cloudinary] Không thể xóa file:', err.message);
      return false;
    }
  }

  async function getFilePath() {
    return null;
  }

  return {
    name: 'cloudinary',
    save,
    getUrl,
    remove,
    getFilePath
  };
}

const defaultDriver = createCloudinaryDriver();

module.exports = {
  ...defaultDriver,
  createCloudinaryDriver
};

