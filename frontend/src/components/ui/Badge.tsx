import React from 'react';
import { cn } from '../../utils/cn';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'primary' | 'success' | 'warning' | 'danger' | 'info' | 'derived';
  size?: 'sm' | 'md';
  showDot?: boolean;
  /** Pulses the dot. Only for something happening now (verifying, connected). */
  live?: boolean;
}

export const Badge: React.FC<BadgeProps> = ({
  children,
  className,
  variant = 'primary',
  size = 'sm',
  showDot = true,
  live = false,
  ...props
}) => {
  const variants = {
    primary: 'bg-primary/10 text-primary border-primary/30',
    success: 'bg-success/10 text-success border-success/30',
    warning: 'bg-warning/10 text-warning border-warning/30',
    danger: 'bg-danger/10 text-danger border-danger/30',
    info: 'bg-primary/10 text-primary border-primary/30',
    derived: 'bg-derived/10 text-derived border-derived/30',
  };

  const dotColors = {
    primary: 'bg-primary',
    success: 'bg-success',
    warning: 'bg-warning',
    danger: 'bg-danger',
    info: 'bg-primary',
    derived: 'bg-derived',
  };

  const sizes = {
    sm: 'px-2.5 py-0.5 text-xs gap-1.5',
    md: 'px-3 py-1 text-sm gap-2',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center whitespace-nowrap font-semibold border rounded-full uppercase tracking-wider',
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    >
      {showDot && (
        <span aria-hidden="true" className={cn('w-1.5 h-1.5 rounded-full', live && 'animate-pulse', dotColors[variant])} />
      )}
      {children}
    </span>
  );
};
