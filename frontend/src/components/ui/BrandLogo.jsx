import React from 'react';

const ICON_SIZES = {
  sm: 28,
  md: 34,
  lg: 42,
};

const TEXT_SIZES = {
  sm: 'text-sm',
  md: 'text-base',
  lg: 'text-xl',
};

/**
 * BrandMark - Biểu tượng vector Mini Scrum (3 cột Kanban tiến dần + mũi tên tốc độ Sprint)
 */
export function BrandMark({ size = 32, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      <rect width="36" height="36" rx="9" fill="#2563EB" />
      <rect x="0.5" y="0.5" width="35" height="35" rx="8.5" stroke="white" strokeOpacity="0.16" />
      {/* 3 Kanban Velocity Columns stepping forward */}
      <rect x="7" y="10" width="5" height="16" rx="2" fill="white" fillOpacity="0.55" />
      <rect x="15.5" y="10" width="5" height="11" rx="2" fill="white" fillOpacity="0.82" />
      <rect x="24" y="10" width="5" height="16" rx="2" fill="white" />
      {/* Sprint forward pulse bar */}
      <path
        d="M15.5 24.5H20.5"
        stroke="#93C5FD"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * BrandLogo - Logo thương hiệu chuẩn hóa cho Sidebar, Header, Login/Register
 * @param {"full"|"icon"} variant
 * @param {"sm"|"md"|"lg"} size
 */
export default function BrandLogo({
  variant = 'full',
  size = 'md',
  subtitle = '',
  className = '',
}) {
  const iconPx = ICON_SIZES[size] || ICON_SIZES.md;

  if (variant === 'icon') {
    return <BrandMark size={iconPx} className={className} />;
  }

  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <BrandMark size={iconPx} />
      <div className="min-w-0 leading-tight">
        <span
          className={`block font-['Manrope'] font-extrabold text-on-surface tracking-tight ${TEXT_SIZES[size] || TEXT_SIZES.md}`}
        >
          Mini Scrum
        </span>
        {subtitle && (
          <span className="block text-[11px] font-medium text-on-surface-variant">
            {subtitle}
          </span>
        )}
      </div>
    </div>
  );
}
