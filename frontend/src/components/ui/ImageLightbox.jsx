import React, { useState, useEffect } from 'react';

/**
 * ImageLightbox - Trình xem ảnh toàn màn hình thân thiện Mobile (Zoom + Nút đóng >= 44x44px)
 */
export default function ImageLightbox({ src, alt = 'Xem ảnh đính kèm', isOpen, onClose }) {
  if (!isOpen || !src) return null;
  return <ImageLightboxContent key={src} src={src} alt={alt} onClose={onClose} />;
}

function ImageLightboxContent({ src, alt, onClose }) {
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[400] bg-black/90 flex flex-col justify-between p-3 sm:p-5 select-none"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      {/* Top Toolbar */}
      <div
        className="flex items-center justify-between gap-3 text-white z-10"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-1.5 bg-white/10 rounded-lg p-1 backdrop-blur-sm">
          <button
            type="button"
            onClick={() => setScale((s) => Math.max(0.5, Number((s - 0.25).toFixed(2))))}
            className="w-11 h-11 rounded-md flex items-center justify-center hover:bg-white/15 active:bg-white/25 cursor-pointer"
            title="Thu nhỏ"
          >
            <span className="material-symbols-outlined">zoom_out</span>
          </button>
          <span className="px-2 text-xs font-semibold tabular-nums min-w-[48px] text-center">
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(3, Number((s + 0.25).toFixed(2))))}
            className="w-11 h-11 rounded-md flex items-center justify-center hover:bg-white/15 active:bg-white/25 cursor-pointer"
            title="Phóng to"
          >
            <span className="material-symbols-outlined">zoom_in</span>
          </button>
          {scale !== 1 && (
            <button
              type="button"
              onClick={() => setScale(1)}
              className="px-2.5 h-11 rounded-md text-xs font-semibold hover:bg-white/15 cursor-pointer"
            >
              1:1
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng xem ảnh"
          className="w-11 h-11 rounded-lg bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <span className="material-symbols-outlined text-2xl">close</span>
        </button>
      </div>

      {/* Centered Image Canvas */}
      <div className="flex-1 flex items-center justify-center overflow-auto py-3">
        <img
          src={src}
          alt={alt}
          onClick={(e) => {
            e.stopPropagation();
            setScale((s) => (s === 1 ? 1.75 : 1));
          }}
          style={{ transform: `scale(${scale})`, transformOrigin: 'center center' }}
          className="max-w-full max-h-[82dvh] object-contain rounded-lg transition-transform duration-200 cursor-zoom-in"
        />
      </div>

      {alt && (
        <p className="text-center text-xs text-white/75 truncate px-4">{alt}</p>
      )}
    </div>
  );
}
