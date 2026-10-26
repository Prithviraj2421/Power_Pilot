import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { useAnalysisStore } from '../../../store/useAnalysisStore';
import { useExplainStore } from '../../../store/useExplainStore';
import { ExplainPanel } from './ExplainPanel';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/**
 * The explanation of a KPI as a panel from the right: a scrim over the workspace, focus kept inside, Escape or a click outside to close, and focus
 * returned to what opened it. One instance for the whole workspace, driven by the explain store, so a KPI card, an overview tile or a copilot
 * citation can all open it.
 */
export const ExplainSlideOver: React.FC = () => {
  const kpiName = useExplainStore((s) => s.kpiName);
  const close = useExplainStore((s) => s.close);
  const own = useExplainStore((s) => s.datasetId);
  const allowFix = useExplainStore((s) => s.allowFix);
  const analysed = useAnalysisStore((s) => s.datasetId);
  const datasetId = own ?? analysed;
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);
  const open = kpiName !== null && datasetId !== null;

  useEffect(() => {
    if (!open) return;
    opener.current = document.activeElement;
    panel.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        close();
      } else if (event.key === 'Tab' && panel.current) {
        const items = Array.from(panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null || el === document.activeElement);
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      if (opener.current instanceof HTMLElement) opener.current.focus();
    };
  }, [open, close]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-scrim" onMouseDown={(event) => event.target === event.currentTarget && close()} data-testid="explain-slide-over">
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={`How ${kpiName} was worked out`}
        tabIndex={-1}
        className="flex h-full w-full max-w-[34rem] flex-col border-l border-border bg-card shadow-glass outline-none sm:w-[34rem]"
      >
        <header className="flex items-center justify-between border-b border-border px-5 py-3">
          <h3 className="text-sm font-bold text-fg">How was this worked out?</h3>
          <button type="button" onClick={close} aria-label="Close the explanation" className="cursor-pointer rounded-lg p-1.5 text-fg-muted hover:bg-fg/5 hover:text-fg">
            <X className="h-4 w-4" />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto p-5">
          <ExplainPanel key={`${datasetId}:${kpiName}`} datasetId={datasetId} kpiName={kpiName} allowFix={allowFix} />
        </div>
      </div>
    </div>
  );
};
