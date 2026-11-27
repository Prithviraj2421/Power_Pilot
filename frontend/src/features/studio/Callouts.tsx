import React from 'react';
import { Sparkles } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { formatKind } from './studioFormat';
import type { Callout } from './types';

/** Short findings about the rows on screen. Each sentence is assembled from numbers computed on those rows; the numbers are formatted here like every other. */
export const Callouts: React.FC<{ callouts: Callout[]; currency: string | null }> = ({ callouts, currency }) => {
  if (callouts.length === 0) return null;
  return (
    <Card className="space-y-3 p-5" data-testid="studio-callouts">
      <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-fg-muted">
        <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
        What stands out
      </h3>
      <ul className="grid grid-cols-1 gap-x-6 gap-y-3 md:grid-cols-2 xl:grid-cols-3">
        {callouts.map((callout) => (
          <li key={callout.id} className="text-sm" data-testid="callout">
            <span className="block text-[11px] font-semibold uppercase tracking-wider text-primary">{callout.title}</span>
            <span className="text-fg-2">
              {callout.parts.map((part, i) =>
                'text' in part ? (
                  <React.Fragment key={i}>{part.text}</React.Fragment>
                ) : (
                  <strong key={i} className="font-semibold text-fg">
                    {formatKind(part.value, part.kind, currency)}
                  </strong>
                )
              )}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
};
