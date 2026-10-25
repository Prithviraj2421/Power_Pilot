import React from 'react';
import { Card } from './Card';
import { Badge } from './Badge';
import { cn } from '../../utils/cn';

export interface MetricCardProps {
  title: string;
  value: React.ReactNode;
  subtitle?: string;
  trend?: {
    value: string;
    direction: 'up' | 'down' | 'neutral';
  };
  icon?: React.ReactNode;
  badge?: string;
  className?: string;
}

export const MetricCard: React.FC<MetricCardProps> = ({
  title,
  value,
  subtitle,
  trend,
  icon,
  badge,
  className,
}) => {
  return (
    <Card className={cn('relative overflow-hidden', className)}>
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-medium text-fg-muted uppercase tracking-wider">{title}</p>
          <div className="text-2xl font-bold text-fg mt-1">{value}</div>
        </div>
        {icon && <div className="p-2.5 bg-surface border border-border rounded-lg text-primary">{icon}</div>}
      </div>

      <div className="mt-4 flex flex-col items-start gap-2 text-xs">
        {trend && (
          <span
            className={cn(
              'font-medium inline-flex items-center gap-1',
              trend.direction === 'up' && 'text-success',
              trend.direction === 'down' && 'text-danger',
              trend.direction === 'neutral' && 'text-fg-muted'
            )}
          >
            {trend.value}
          </span>
        )}
        {subtitle && <p className="text-fg-muted leading-snug">{subtitle}</p>}
        {badge && <Badge variant="primary">{badge}</Badge>}
      </div>
    </Card>
  );
};
