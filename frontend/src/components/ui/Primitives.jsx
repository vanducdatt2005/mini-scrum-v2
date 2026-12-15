import React from 'react';

const BUTTON_VARIANTS = {
  primary:
    'bg-primary text-on-primary border border-transparent hover:bg-primary/90 shadow-2xs',
  secondary:
    'bg-surface-container-lowest dark:bg-[#1e2532] text-on-surface border border-outline-variant/60 dark:border-[#2d3748] hover:bg-surface-container-low dark:hover:bg-[#252e3f]',
  outline:
    'bg-transparent text-primary border border-primary/40 hover:bg-primary/10',
  ghost:
    'bg-transparent text-on-surface-variant border border-transparent hover:bg-surface-container-low dark:hover:bg-[#1e2532] hover:text-on-surface',
  danger:
    'bg-error/10 text-error border border-error/25 hover:bg-error hover:text-on-error',
  success:
    'bg-emerald-600/10 text-emerald-700 dark:text-emerald-300 border border-emerald-600/25 hover:bg-emerald-600 hover:text-white',
};

const BUTTON_SIZES = {
  xs: 'min-h-[32px] px-2.5 py-1 text-xs rounded-md gap-1.5',
  sm: 'min-h-[36px] px-3 py-1.5 text-xs rounded-md gap-1.5',
  md: 'min-h-[40px] px-4 py-2 text-sm rounded-md gap-2',
  lg: 'min-h-[44px] px-5 py-2.5 text-sm md:text-base rounded-md gap-2',
};

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  type = 'button',
  loading = false,
  isLoading = false,
  disabled = false,
  icon = null,
  className = '',
  ...props
}) {
  const activeLoading = Boolean(loading || isLoading);
  const isDisabled = disabled || activeLoading;
  return (
    <button
      type={type}
      disabled={isDisabled}
      className={`inline-flex items-center justify-center font-semibold transition-colors cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${BUTTON_VARIANTS[variant] || BUTTON_VARIANTS.primary} ${BUTTON_SIZES[size] || BUTTON_SIZES.md} ${className}`}
      {...props}
    >
      {activeLoading ? (
        <span className="w-4 h-4 border-2 border-current/25 border-t-current rounded-full animate-spin shrink-0" />
      ) : icon ? (
        typeof icon === 'string' ? (
          <span className="material-symbols-outlined text-[18px] leading-none shrink-0">{icon}</span>
        ) : (
          icon
        )
      ) : null}
      {children}
    </button>
  );
}

const CONTROL_BASE =
  'w-full min-h-[44px] px-3.5 py-2 rounded-md bg-surface-container-low/70 dark:bg-[#1e2532] border border-outline-variant/60 dark:border-[#2d3748] text-base md:text-sm text-on-surface placeholder:text-on-surface-variant/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/35 focus:border-primary transition-colors disabled:opacity-60';

export function Input({
  label = '',
  error = '',
  hint = '',
  icon = null,
  rightElement = null,
  className = '',
  wrapperClassName = '',
  id,
  ...props
}) {
  return (
    <div className={`space-y-1.5 ${wrapperClassName}`}>
      {label && (
        <label htmlFor={id} className="block text-xs md:text-sm font-semibold text-on-surface-variant">
          {label}
        </label>
      )}
      <div className="relative">
        {icon && (
          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[18px] pointer-events-none">
            {icon}
          </span>
        )}
        <input
          id={id}
          className={`${CONTROL_BASE} ${icon ? 'pl-10' : ''} ${rightElement ? 'pr-11' : ''} ${error ? 'border-error focus:border-error focus-visible:ring-error/25' : ''} ${className}`}
          {...props}
        />
        {rightElement && (
          <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center">
            {rightElement}
          </div>
        )}
      </div>
      {error ? (
        <p className="text-xs text-error font-medium">{error}</p>
      ) : hint ? (
        <p className="text-xs text-on-surface-variant">{hint}</p>
      ) : null}
    </div>
  );
}

export function Select({
  label = '',
  error = '',
  children,
  className = '',
  wrapperClassName = '',
  id,
  ...props
}) {
  return (
    <div className={`space-y-1.5 ${wrapperClassName}`}>
      {label && (
        <label htmlFor={id} className="block text-xs md:text-sm font-semibold text-on-surface-variant">
          {label}
        </label>
      )}
      <select
        id={id}
        className={`${CONTROL_BASE} cursor-pointer ${error ? 'border-error focus:border-error focus-visible:ring-error/25' : ''} ${className}`}
        {...props}
      >
        {children}
      </select>
      {error && <p className="text-xs text-error font-medium">{error}</p>}
    </div>
  );
}

export function Textarea({
  label = '',
  error = '',
  hint = '',
  className = '',
  wrapperClassName = '',
  id,
  ...props
}) {
  return (
    <div className={`space-y-1.5 ${wrapperClassName}`}>
      {label && (
        <label htmlFor={id} className="block text-xs md:text-sm font-semibold text-on-surface-variant">
          {label}
        </label>
      )}
      <textarea
        id={id}
        className={`${CONTROL_BASE} min-h-[96px] py-2.5 resize-y ${error ? 'border-error focus:border-error focus-visible:ring-error/25' : ''} ${className}`}
        {...props}
      />
      {error ? (
        <p className="text-xs text-error font-medium">{error}</p>
      ) : hint ? (
        <p className="text-xs text-on-surface-variant">{hint}</p>
      ) : null}
    </div>
  );
}

export function Card({ children, className = '', padding = 'p-4 md:p-5', ...props }) {
  return (
    <div
      className={`rounded-xl bg-surface-container-lowest border border-outline-variant/60 dark:border-[#2d3748] shadow-2xs ${padding} ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({ children, className = '', ...props }) {
  return (
    <div
      className={`px-5 py-4 border-b border-outline-variant/50 dark:border-[#2d3748] ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardContent({ children, className = '', ...props }) {
  return (
    <div className={`p-5 ${className}`} {...props}>
      {children}
    </div>
  );
}

export function CardFooter({ children, className = '', ...props }) {
  return (
    <div
      className={`px-5 py-3.5 border-t border-outline-variant/50 dark:border-[#2d3748] bg-surface-container-low/50 dark:bg-[#11161f] ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

export function Badge({ children, variant = 'neutral', className = '' }) {
  const styles = {
    neutral: 'bg-surface-container-low dark:bg-[#1e2532] text-on-surface-variant border-outline-variant/50 dark:border-[#2d3748]',
    primary: 'bg-primary/10 text-primary border-primary/20',
    info: 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/20',
    success: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20',
    warning: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20',
    danger: 'bg-error/10 text-error border-error/20',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-xs font-semibold ${styles[variant] || styles.neutral} ${className}`}
    >
      {children}
    </span>
  );
}

export function EmptyState({ icon = 'inbox', title, description, action, className = '' }) {
  return (
    <div
      className={`rounded-xl border border-dashed border-outline-variant/60 dark:border-[#2d3748] bg-surface-container-low/40 dark:bg-[#161b24] p-8 md:p-10 text-center flex flex-col items-center justify-center ${className}`}
    >
      <div className="w-12 h-12 rounded-lg bg-surface-container-high dark:bg-[#1e2532] text-on-surface-variant flex items-center justify-center mb-3">
        <span className="material-symbols-outlined text-2xl">{icon}</span>
      </div>
      {title && <h3 className="text-base font-bold text-on-surface mb-1">{title}</h3>}
      {description && (
        <p className="text-sm text-on-surface-variant max-w-md leading-relaxed">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
