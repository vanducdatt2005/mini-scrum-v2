import React from 'react';

/**
 * Pagination - Component phân trang dùng chung (Page Switcher & Load More)
 * Nhận `meta` chuẩn từ Backend: { page, limit, totalItems, totalPages, hasNextPage, hasPreviousPage }
 */
export default function Pagination({
  meta,
  onPageChange,
  onLoadMore,
  mode = 'pages', // 'pages' | 'loadMore'
  loading = false,
  className = ''
}) {
  if (!meta || meta.totalItems === 0) return null;

  const { page = 1, totalItems = 0, totalPages = 1, hasNextPage = false, hasPreviousPage = false } = meta;

  if (mode === 'loadMore') {
    if (!hasNextPage) return null;
    return (
      <div className={`flex justify-center pt-4 ${className}`}>
        <button
          type="button"
          disabled={loading}
          onClick={() => onLoadMore && onLoadMore(page + 1)}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface font-bold text-xs border border-outline-variant/15 transition-all cursor-pointer disabled:opacity-50"
        >
          {loading ? (
            <>
              <span className="w-4 h-4 border-2 border-primary/30 border-t-primary rounded-full animate-spin" />
              <span>Đang tải thêm...</span>
            </>
          ) : (
            <>
              <span className="material-symbols-outlined text-base">expand_more</span>
              <span>Xem thêm (Trang {page + 1}/{totalPages})</span>
            </>
          )}
        </button>
      </div>
    );
  }

  if (totalPages <= 1) return null;

  // Tạo danh sách số trang hiển thị gọn (tối đa 5 nút quanh trang hiện tại)
  const getPageNumbers = () => {
    const pages = [];
    const delta = 1;
    const left = Math.max(2, page - delta);
    const right = Math.min(totalPages - 1, page + delta);

    pages.push(1);
    if (left > 2) pages.push('...');
    for (let i = left; i <= right; i++) {
      pages.push(i);
    }
    if (right < totalPages - 1) pages.push('...');
    if (totalPages > 1) pages.push(totalPages);

    return pages;
  };

  return (
    <div className={`flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 ${className}`}>
      <p className="text-xs font-medium text-on-surface-variant">
        Trang <strong className="text-on-surface">{page}</strong> / {totalPages} • Tổng{' '}
        <strong className="text-on-surface">{totalItems}</strong> mục
      </p>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={!hasPreviousPage || loading}
          onClick={() => onPageChange && onPageChange(page - 1)}
          className="px-3 py-1.5 rounded-xl text-xs font-bold bg-surface-container-high text-on-surface-variant hover:bg-surface-container-highest disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
        >
          Trước
        </button>

        {getPageNumbers().map((p, idx) =>
          p === '...' ? (
            <span key={`ellipsis-${idx}`} className="px-2 text-xs text-on-surface-variant/60">
              ...
            </span>
          ) : (
            <button
              key={p}
              type="button"
              disabled={loading}
              onClick={() => onPageChange && onPageChange(p)}
              className={`w-8 h-8 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                p === page
                  ? 'bg-primary text-on-primary shadow-sm'
                  : 'bg-surface-container-high text-on-surface-variant hover:bg-surface-container-highest'
              }`}
            >
              {p}
            </button>
          )
        )}

        <button
          type="button"
          disabled={!hasNextPage || loading}
          onClick={() => onPageChange && onPageChange(page + 1)}
          className="px-3 py-1.5 rounded-xl text-xs font-bold bg-surface-container-high text-on-surface-variant hover:bg-surface-container-highest disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
        >
          Sau
        </button>
      </div>
    </div>
  );
}
