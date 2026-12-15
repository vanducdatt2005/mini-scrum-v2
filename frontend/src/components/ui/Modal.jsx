import React, { useEffect } from 'react';

const MODAL_SIZES = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-xl',
  xl: 'max-w-3xl',
};

/**
 * Modal - Hộp thoại chuẩn hóa dùng chung (Light/Dark Mode, Esc close, Backdrop blur)
 */
export default function Modal({
  isOpen,
  onClose,
  title = '',
  subtitle = '',
  icon = null,
  iconTone = 'primary', // 'primary' | 'danger' | 'neutral'
  size = 'md',
  footer = null,
  preventClose = false,
  children,
  className = '',
  zIndexClass = 'z-[250]',
}) {
  useEffect(() => {
    if (!isOpen || preventClose) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, preventClose, onClose]);

  if (!isOpen) return null;

  const iconToneClass =
    iconTone === 'danger'
      ? 'bg-error/10 text-error'
      : iconTone === 'neutral'
      ? 'bg-surface-container-low dark:bg-[#1e2532] text-on-surface-variant'
      : 'bg-primary/10 text-primary';

  return (
    <div
      className={`fixed inset-0 ${zIndexClass} flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150`}
      role="dialog"
      aria-modal="true"
      onClick={() => !preventClose && onClose?.()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${MODAL_SIZES[size] || MODAL_SIZES.md} max-h-[92dvh] flex flex-col rounded-2xl bg-surface-container-lowest dark:bg-[#161b24] border border-outline-variant/60 dark:border-[#2d3748] shadow-lg overflow-hidden animate-in zoom-in-95 duration-150 ${className}`}
      >
        {(title || icon) && (
          <div className="px-5 py-4 border-b border-outline-variant/50 dark:border-[#2d3748] flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              {icon && (
                <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${iconToneClass}`}>
                  {typeof icon === 'string' ? (
                    <span className="material-symbols-outlined text-[20px]">{icon}</span>
                  ) : (
                    icon
                  )}
                </div>
              )}
              <div className="min-w-0">
                {title && (
                  <h3 className="text-base font-semibold text-on-surface tracking-tight truncate">
                    {title}
                  </h3>
                )}
                {subtitle && (
                  <p className="text-xs text-on-surface-variant truncate mt-0.5">{subtitle}</p>
                )}
              </div>
            </div>

            {onClose && (
              <button
                type="button"
                disabled={preventClose}
                onClick={onClose}
                aria-label="Đóng"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low dark:hover:bg-[#1e2532] transition-colors shrink-0 cursor-pointer disabled:opacity-40"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            )}
          </div>
        )}

        <div className="p-5 overflow-y-auto custom-scrollbar">{children}</div>

        {footer && (
          <div className="px-5 py-3.5 bg-surface-container-low/60 dark:bg-[#11161f] border-t border-outline-variant/50 dark:border-[#2d3748] flex items-center justify-end gap-2.5 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
