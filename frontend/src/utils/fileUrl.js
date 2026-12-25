/**
 * Resolve relative backend file/avatar URLs against VITE_API_URL (or local backend origin).
 * Keeps full http(s):, data:, and blob: URLs unchanged; returns '' for empty input.
 */
export const resolveFileUrl = (fileUrl, apiBaseUrl) => {
  if (!fileUrl) return '';
  if (/^(https?:|data:|blob:)/i.test(fileUrl)) {
    return fileUrl;
  }
  const envBase =
    apiBaseUrl !== undefined
      ? apiBaseUrl
      : (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL) ||
        (typeof window !== 'undefined' ? `http://${window.location.hostname}:5000` : '');
  const baseUrl = String(envBase || '').replace(/\/api\/?$/, '').replace(/\/+$/, '');
  const normalizedPath = fileUrl.startsWith('/') ? fileUrl : `/${fileUrl}`;
  return baseUrl ? `${baseUrl}${normalizedPath}` : normalizedPath;
};

export const getAvatarUrl = (avatarPath, apiBaseUrl) => {
  if (!avatarPath) return null;
  const trimmed = String(avatarPath).trim();
  if (!trimmed) return null;
  if (/^(https?:|data:|blob:)/i.test(trimmed)) {
    return trimmed;
  }
  if (/^\/?uploads\//i.test(trimmed)) {
    return null;
  }
  return resolveFileUrl(trimmed, apiBaseUrl);
};

