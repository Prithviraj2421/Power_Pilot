import React, { useId, useState } from 'react';
import { ExternalLink, ChevronDown } from 'lucide-react';
import { Button } from '../../components/ui/Button';

/** "Open in Power BI": there is no URL to open, PowerPilot is launched from inside Power BI Desktop, so the button says how. */
export const PowerBIPanel: React.FC = () => {
  const [open, setOpen] = useState(false);
  const stepsId = useId();
  return (
    <div>
      <Button variant="outline" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls={stepsId} rightIcon={<ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />} leftIcon={<ExternalLink className="w-4 h-4" />}>
        Open in Power BI
      </Button>
      {open && (
        <div id={stepsId} className="mt-4 rounded-2xl border border-border bg-card p-4 text-sm text-fg-2 space-y-2" data-testid="power-bi-steps">
          <p className="font-semibold text-fg">PowerPilot runs from inside Power BI Desktop.</p>
          <ol className="list-decimal pl-5 space-y-1">
            <li>Open your report in Power BI Desktop.</li>
            <li>On the External Tools ribbon, choose PowerPilot.</li>
            <li>Pick the tables and the KPIs to add. Each one is recomputed against Power BI&apos;s own engine first.</li>
          </ol>
          <p className="text-xs text-fg-muted">Writes only add measures, never change or delete anything, need a token, and are made from KPI ids, never from formulas sent by the browser.</p>
        </div>
      )}
    </div>
  );
};
