const path = require('path');

const MAX_ATTACHMENT_SIZE_MB = 10;
const MAX_ATTACHMENT_SIZE_BYTES = MAX_ATTACHMENT_SIZE_MB * 1024 * 1024;

const ALLOWED_EXTENSIONS_BY_KIND = {
  image: ['.jpg', '.jpeg', '.png', '.gif', '.webp'],
  video: ['.mp4', '.webm', '.mov'],
  audio: ['.mp3', '.wav', '.ogg', '.m4a'],
  pdf: ['.pdf'],
  document: ['.docx', '.xlsx', '.txt'],
  archive: ['.zip']
};

const ALLOWED_MEDIA_EXTENSIONS = new Set(
  Object.values(ALLOWED_EXTENSIONS_BY_KIND).flat()
);

const ALLOWED_MEDIA_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/pjpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/ogg',
  'audio/mp4',
  'audio/x-m4a',
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/zip',
  'application/x-zip-compressed',
  'multipart/x-zip',
  'text/plain'
]);

/**
 * Khôi phục tên file UTF-8 nếu multer đọc nhầm theo latin1.
 * Chỉ chuyển đổi nếu mọi ký tự nằm trong dải latin1 và kết quả UTF-8 không chứa U+FFFD.
 */
function normalizeFileName(name) {
  const raw = String(name || '').replace(/\0/g, '');
  if (!raw) return 'file';
  for (let i = 0; i < raw.length; i += 1) {
    if (raw.charCodeAt(i) > 0xff) {
      return raw;
    }
  }
  const decoded = Buffer.from(raw, 'latin1').toString('utf8');
  return decoded.includes('\uFFFD') ? raw : decoded;
}

/**
 * Chuẩn hóa tên file gốc để tránh ký tự đặc biệt / path traversal khi lưu trữ.
 */
function sanitizeFileName(originalName) {
  const normalizedName = normalizeFileName(originalName || 'media');
  const normalizedSlashes = normalizedName
    .replace(/\0/g, '')
    .replace(/[\\/]+/g, '/');
  const base = path.basename(normalizedSlashes).trim();
  const rawExt = path.extname(base);
  const ext = rawExt.toLowerCase();
  const nameWithoutExt = path.basename(base, rawExt);
  const safeStem = nameWithoutExt
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-_.]+|[-_.]+$/g, '')
    .slice(0, 80) || 'file';

  const safeExt = ext.replace(/[^a-z0-9.]/g, '');
  return `${safeStem}${safeExt}`;
}

/**
 * Phân loại media để hiển thị xem trước trực tiếp (image / video / audio / pdf / other).
 */
function classifyMediaKind(fileType, fileName) {
  const mime = String(fileType || '').toLowerCase();
  const ext = path.extname(String(fileName || '')).toLowerCase();

  if (mime.startsWith('image/') || ALLOWED_EXTENSIONS_BY_KIND.image.includes(ext)) {
    return 'image';
  }
  if (mime.startsWith('video/') || ALLOWED_EXTENSIONS_BY_KIND.video.includes(ext)) {
    return 'video';
  }
  if (mime.startsWith('audio/') || ALLOWED_EXTENSIONS_BY_KIND.audio.includes(ext)) {
    return 'audio';
  }
  if (mime === 'application/pdf' || ext === '.pdf') {
    return 'pdf';
  }
  return 'other';
}

/**
 * Kiểm tra tệp tải lên có hợp lệ về định dạng và dung lượng hay không (AC2).
 */
function validateAttachmentFile({ originalname, mimetype, size } = {}) {
  const ext = path.extname(String(originalname || '')).toLowerCase();
  const normalizedMime = String(mimetype || '').toLowerCase().split(';')[0].trim();

  if (!ext || !ALLOWED_MEDIA_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      status: 400,
      code: 'INVALID_FILE_TYPE',
      error: 'Định dạng tệp không được hỗ trợ. Vui lòng chọn ảnh, video, audio, PDF, DOCX, XLSX, ZIP hoặc TXT.'
    };
  }

  // Nếu trình duyệt/client gửi kèm MIME type cụ thể (khác octet-stream), xác minh MIME không mâu thuẫn
  if (normalizedMime && normalizedMime !== 'application/octet-stream' && !ALLOWED_MEDIA_MIME_TYPES.has(normalizedMime)) {
    return {
      valid: false,
      status: 400,
      code: 'INVALID_FILE_TYPE',
      error: `Loại tệp (${normalizedMime}) không nằm trong danh sách media được phép tải lên.`
    };
  }

  if (typeof size === 'number') {
    if (size <= 0) {
      return {
        valid: false,
        status: 400,
        code: 'EMPTY_FILE',
        error: 'Tệp tải lên đang bị rỗng (0 bytes). Vui lòng chọn tệp hợp lệ.'
      };
    }

    if (size > MAX_ATTACHMENT_SIZE_BYTES) {
      return {
        valid: false,
        status: 400,
        code: 'FILE_TOO_LARGE',
        error: `Dung lượng tệp vượt quá giới hạn cho phép (tối đa ${MAX_ATTACHMENT_SIZE_MB} MB).`
      };
    }
  }

  return {
    valid: true,
    mediaKind: classifyMediaKind(normalizedMime, originalname)
  };
}

function enrichAttachment(attachment) {
  if (!attachment) return attachment;
  let fileUrl = attachment.fileUrl;
  if (!fileUrl && attachment.publicId) {
    try {
      const storage = require('../storage');
      fileUrl = storage.getUrl({
        publicId: attachment.publicId,
        resourceType: attachment.resourceType,
        storageType: attachment.storageType,
        version: attachment.resourceVersion,
        format: attachment.fileFormat
      });
    } catch {
      fileUrl = null;
    }
  }
  return {
    ...attachment,
    fileUrl,
    mediaKind: classifyMediaKind(attachment.fileType, attachment.fileName)
  };
}

module.exports = {
  MAX_ATTACHMENT_SIZE_MB,
  MAX_ATTACHMENT_SIZE_BYTES,
  ALLOWED_EXTENSIONS_BY_KIND,
  ALLOWED_MEDIA_EXTENSIONS,
  ALLOWED_MEDIA_MIME_TYPES,
  normalizeFileName,
  sanitizeFileName,
  classifyMediaKind,
  validateAttachmentFile,
  enrichAttachment
};
