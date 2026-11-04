'use client';

import React from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'destructive' | 'ghost' | 'icon';
export type ButtonSize = 'xs' | 'sm' | 'md';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  /** Required when variant="icon" (accessible name + native tooltip). */
  label?: string;
  icon?: React.ReactNode;
}

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary: 'btn-primary',
  secondary: 'btn-secondary',
  outline: 'btn-outline',
  destructive: 'btn-danger',
  ghost: 'btn-ghost',
  icon: 'btn-icon',
};

const SIZE_CLASS: Record<ButtonSize, string> = {
  xs: 'btn-xs',
  sm: 'btn-sm',
  md: 'btn-md',
};

/**
 * The one sanctioned button. One primary per group; secondary for
 * supporting actions; outline for cancel/back; destructive for
 * irreversible actions; icon-only always carries an aria-label.
 */
export function Button({
  variant = 'secondary',
  size = 'md',
  loading = false,
  label,
  icon,
  disabled,
  className = '',
  children,
  title,
  ...rest
}: ButtonProps) {
  const isIconOnly = variant === 'icon' && !children;
  return (
    <button
      className={`${VARIANT_CLASS[variant]} ${SIZE_CLASS[size]}${loading ? ' btn-loading' : ''} ${className}`.trim()}
      disabled={disabled || loading}
      aria-label={isIconOnly ? label : rest['aria-label']}
      title={title ?? (isIconOnly ? label : undefined)}
      {...rest}
    >
      {loading && <span className="btn-spinner" aria-hidden="true" />}
      {icon}
      {children}
    </button>
  );
}

export default Button;
