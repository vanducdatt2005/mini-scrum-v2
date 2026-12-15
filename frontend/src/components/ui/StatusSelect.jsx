import React, { useState, useRef, useEffect } from 'react';

const DEFAULT_STATUS_OPTIONS = [
  { value: 'TODO', label: 'To Do', dot: 'bg-slate-400', pill: 'bg-surface-container-high text-on-surface-variant border-outline-variant/30' },
  { value: 'IN_PROGRESS', label: 'In Progress', dot: 'bg-primary', pill: 'bg-primary/10 text-primary border-primary/25' },
  { value: 'DONE', label: 'Done', dot: 'bg-emerald-500', pill: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25' },
  { value: 'REJECTED', label: 'Rejected', dot: 'bg-error', pill: 'bg-error/10 text-error border-error/25' },
];

/**
 * StatusSelect - Đổi trạng thái 1 chạm thân thiện Mobile & Desktop (thay thế Drag & Drop trên màn nhỏ)
 */
export default function StatusSelect({
  value,
  options = DEFAULT_STATUS_OPTIONS,
  onChange,
  disabled = false,
  size = 'sm', // 'sm' | 'md'
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [open]);

  const current = options.find((o) => o.value === value) || options[0];

  return (
    <div
      ref={containerRef}
      className="relative inline-block"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className={`inline-flex items-center gap-1.5 rounded-md border font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
          size === 'md' ? 'min-h-[40px] px-3 py-1.5 text-xs' : 'min-h-[32px] px-2.5 py-1 text-[11px]'
        } ${current.pill}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        title="Chạm để đổi trạng thái"
      >
        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${current.dot}`} />
        <span className="whitespace-nowrap">{current.label}</span>
        <span className="material-symbols-outlined text-[14px] leading-none opacity-75">expand_more</span>
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute left-0 sm:left-auto sm:right-0 mt-1.5 w-44 rounded-lg bg-surface-container-lowest dark:bg-[#161b24] border border-outline-variant/60 dark:border-[#2d3748] shadow-lg py-1 z-[120]"
        >
          {options.map((opt) => {
            const active = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={active}
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(false);
                  if (opt.value !== value) {
                    onChange?.(opt.value);
                  }
                }}
                className={`w-full px-3 py-2.5 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  active
                    ? 'bg-primary/10 text-primary font-semibold'
                    : 'text-on-surface hover:bg-surface-container'
                }`}
              >
                <span className="flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${opt.dot}`} />
                  <span>{opt.label}</span>
                </span>
                {active && <span className="material-symbols-outlined text-[15px]">check</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
