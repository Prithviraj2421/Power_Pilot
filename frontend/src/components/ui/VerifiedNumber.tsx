import React, { useEffect, useId, useState } from 'react';
import { CheckCircle2, Sigma, TriangleAlert, XCircle, CircleSlash } from 'lucide-react';
import { cn } from '../../utils/cn';
import { formatNumber, defaultDecimals, NOT_COMPUTED, type NumberUnit } from '../../utils/formatNumber';
import { useCountUp } from '../../hooks/useCountUp';

/** What kind of claim the number is. The colour and the glyph carry the same meaning everywhere in the product. */
export type NumberStatus = 'verified' | 'derived' | 'ambiguous' | 'failed' | 'unavailable';

export interface Provenance {
  /** The plain-words question the number answers. */
  question?: string | null;
  formula?: string | null;
  columns?: string[];
  rowsUsed?: number;
  rowsTotal?: number;
  /** Anything the engine recorded: how it was checked, what was left out. */
  notes?: string[];
}

export interface VerifiedNumberProps {
  value: number | null | undefined;
  unit?: NumberUnit;
  /** ISO code from the data. Unknown: no symbol. */
  currency?: string | null;
  decimals?: number;
  trim?: boolean;
  /** Already formatted by the server (the explanation card's value, which carries its own unit and lakh grouping). Shown as given, no count-up. */
  text?: string | null;
  status?: NumberStatus;
  /** What the number is, for screen readers ("Total Sales Revenue"). */
  label?: string;
  provenance?: Provenance;
  /** Count up on first view. Off for numbers that update live. Never animates under reduced motion. */
  animate?: boolean;
  size?: 'inline' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const STATUS = {
  verified: { word: 'Verified', meaning: 'PowerPilot recomputed this on your data and it matched.', icon: CheckCircle2, tone: 'text-success' },
  derived: { word: 'Derived', meaning: 'Computed from other numbers; not checked independently.', icon: Sigma, tone: 'text-derived' },
  ambiguous: { word: 'Check this', meaning: 'Computed, but PowerPilot is not sure it is the right thing to calculate.', icon: TriangleAlert, tone: 'text-warning' },
  failed: { word: 'Failed', meaning: 'It could not be reproduced, so it is not used.', icon: XCircle, tone: 'text-danger' },
  unavailable: { word: 'Not computed', meaning: 'There is no value for this.', icon: CircleSlash, tone: 'text-derived' },
} as const;

const SIZES = { inline: 'text-[0.95em]', sm: 'text-sm', md: 'text-base', lg: 'text-2xl font-bold', xl: 'text-4xl font-bold' } as const;
const GLYPH = { inline: 'w-3 h-3', sm: 'w-3 h-3', md: 'w-3.5 h-3.5', lg: 'w-4 h-4', xl: 'w-5 h-5' } as const;

/**
 * A number with its claim attached: a status glyph (never colour alone), the exact value for assistive tech from the first paint, and,
 * when `provenance` is given, a card on hover or focus saying where it came from. Non-finite values read "not computed".
 */
export const VerifiedNumber: React.FC<VerifiedNumberProps> = ({
  value,
  unit = 'number',
  currency,
  decimals,
  trim,
  text: given,
  status = 'derived',
  label,
  provenance,
  animate = true,
  size = 'md',
  className,
}) => {
  const final = given ?? formatNumber(value, { unit, currency, decimals, trim });
  const effective: NumberStatus = final === null ? 'unavailable' : status;
  const meta = STATUS[effective];
  const Glyph = meta.icon;

  const shown = typeof value === 'number' ? (unit === 'fraction' ? value * 100 : value) : null;
  const fixed = decimals ?? (shown === null ? 0 : defaultDecimals(shown, unit));
  const counted = useCountUp<HTMLSpanElement>(value, { enabled: animate && final !== null && given == null });
  const visual = given != null ? given : counted.value === null ? null : formatNumber(counted.value, { unit, currency, decimals: fixed, trim });

  const [open, setOpen] = useState(false);
  const cardId = useId();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const hasCard = !!provenance && final !== null;
  const text = final ?? NOT_COMPUTED;
  // While counting up, the moving digits are hidden from assistive tech and the final value is read instead. Once settled there is one text node.
  const counting = final !== null && visual !== null && visual !== final;

  return (
    <span
      className={cn('relative inline-flex items-baseline gap-1.5 align-baseline', className)}
      data-status={effective}
      onMouseEnter={hasCard ? () => setOpen(true) : undefined}
      onMouseLeave={hasCard ? () => setOpen(false) : undefined}
    >
      <span
        ref={counted.ref}
        tabIndex={hasCard ? 0 : undefined}
        aria-label={hasCard ? `${label ? `${label}: ` : ''}${text}, ${meta.word.toLowerCase()}` : undefined}
        aria-describedby={hasCard && open ? cardId : undefined}
        onFocus={hasCard ? () => setOpen(true) : undefined}
        onBlur={hasCard ? () => setOpen(false) : undefined}
        className={cn(
          'font-mono tabular-nums text-fg rounded-sm',
          SIZES[size],
          final === null && 'text-fg-muted font-normal text-sm',
          hasCard && 'cursor-help underline decoration-dotted decoration-fg-subtle underline-offset-4'
        )}
      >
        {counting ? (
          <>
            <span aria-hidden="true">{visual}</span>
            <span className="sr-only">{text}</span>
          </>
        ) : (
          text
        )}
      </span>
      <Glyph role="img" aria-label={meta.word} className={cn('shrink-0 self-center', GLYPH[size], meta.tone)} />

      {hasCard && open && (
        <span
          id={cardId}
          role="tooltip"
          className="absolute left-0 top-full z-40 mt-2 w-80 max-w-[90vw] rounded-xl border border-border bg-card p-3 text-left text-xs font-sans font-normal leading-relaxed shadow-glass"
        >
          <span className={cn('flex items-center gap-1.5 font-semibold', meta.tone)}>
            <Glyph aria-hidden="true" className="w-3.5 h-3.5" />
            {meta.word}
          </span>
          <span className="block text-fg-2 mt-0.5">{meta.meaning}</span>
          {provenance?.question && (
            <span className="block mt-2">
              <span className="text-fg-subtle">Answers: </span>
              <span className="text-fg">{provenance.question}</span>
            </span>
          )}
          {provenance?.formula && (
            <span className="block mt-2">
              <span className="text-fg-subtle block">Formula</span>
              <code className="block font-mono text-[11px] text-primary break-all">{provenance.formula}</code>
            </span>
          )}
          {provenance?.columns && provenance.columns.length > 0 && (
            <span className="block mt-2">
              <span className="text-fg-subtle">Columns: </span>
              <span className="font-mono text-fg">{provenance.columns.join(', ')}</span>
            </span>
          )}
          {provenance?.rowsTotal !== undefined && provenance.rowsUsed !== undefined && (
            <span className="block mt-2">
              <span className="text-fg-subtle">Rows used: </span>
              <span className="font-mono text-fg">
                {formatNumber(provenance.rowsUsed, { unit: 'count' })} of {formatNumber(provenance.rowsTotal, { unit: 'count' })}
              </span>
            </span>
          )}
          {provenance?.notes?.map((note) => (
            <span key={note} className="block mt-2 text-fg-2">
              {note}
            </span>
          ))}
        </span>
      )}
    </span>
  );
};
