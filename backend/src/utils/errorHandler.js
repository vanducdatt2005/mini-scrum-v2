const POOL_OR_CONNECTION_ERROR_CODES = new Set(['P2024', 'P1001', 'P1002']);

function isPoolOrConnectionError(err) {
  return Boolean(err && typeof err.code === 'string' && POOL_OR_CONNECTION_ERROR_CODES.has(err.code));
}

function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  const route = `${req?.method || 'UNKNOWN'} ${req?.originalUrl || req?.url || ''}`.trim();

  if (isPoolOrConnectionError(err)) {
    console.error(`[DB Error] code=${err.code} route="${route}"`);
    res.set('Retry-After', '5');
    return res.status(503).json({
      error: 'Hệ thống đang quá tải, vui lòng thử lại sau ít giây',
    });
  }

  const status = Number.isInteger(err?.status)
    ? err.status
    : Number.isInteger(err?.statusCode)
      ? err.statusCode
      : 500;

  console.error(`[Express Error] status=${status} code=${err?.code || 'NONE'} route="${route}"`);

  return res.status(status).json({
    error: status >= 500 ? 'Lỗi máy chủ nội bộ' : (err?.message || 'Yêu cầu không hợp lệ'),
  });
}

module.exports = {
  errorHandler,
  isPoolOrConnectionError,
  POOL_OR_CONNECTION_ERROR_CODES,
};

