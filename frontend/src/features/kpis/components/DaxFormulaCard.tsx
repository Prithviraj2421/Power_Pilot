import React, { useState } from 'react';
import { KPIRecommendation } from '../../../types';
import { Card } from '../../../components/ui/Card';
import { Badge } from '../../../components/ui/Badge';
import { Copy, Check, Code, ShieldCheck, MessageCircleQuestion } from 'lucide-react';
import { KpiValue } from './KpiValue';
import { useAnalysisStore } from '../../../store/useAnalysisStore';
import { ExplainPanel } from './ExplainPanel';

export interface DaxFormulaCardProps {
  kpi: KPIRecommendation;
}

export const DaxFormulaCard: React.FC<DaxFormulaCardProps> = ({ kpi }) => {
  const [copied, setCopied] = useState(false);
  const [explaining, setExplaining] = useState(false);
  const datasetId = useAnalysisStore((state) => state.datasetId);
  const hasValue = typeof kpi.computed_value === 'number' && Number.isFinite(kpi.computed_value);

  const handleCopy = () => {
    if (kpi.formula) {
      navigator.clipboard.writeText(kpi.formula);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <Card className="p-5 flex flex-col justify-between">
      <div>
        <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
          <div className="flex items-center gap-2">
            <Code className="w-5 h-5 text-primary" />
            <h4 className="text-base font-semibold text-fg">{kpi.name}</h4>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {kpi.verified && (
              <span title={kpi.verification_note || 'Verified against the dataset'}>
                <Badge variant="success">
                  <ShieldCheck className="w-3 h-3 mr-1 inline" />
                  Verified
                </Badge>
              </span>
            )}
            {kpi.generic && (
              <span title="Added because only a few KPIs were found for this kind of data: one generic KPI for a numeric column.">
                <Badge variant="info">Generic</Badge>
              </span>
            )}
            <Badge variant="primary">{kpi.priority}</Badge>
          </div>
        </div>

        {hasValue && (
          <div className="mb-3" data-testid="kpi-value">
            <KpiValue kpi={kpi} size="lg" />
            <div className="text-[11px] text-fg-subtle">Computed on your cleaned dataset</div>
          </div>
        )}

        <p className="text-xs text-fg-muted mb-3">{kpi.reason}</p>

        {kpi.formula && (
          <div className="relative group bg-background border border-border rounded-lg p-3 font-mono text-xs text-primary overflow-x-auto mb-3">
            <code>{kpi.formula}</code>
            <button
              onClick={handleCopy}
              className="absolute top-2 right-2 p-1.5 bg-card hover:bg-surface text-fg-muted hover:text-fg rounded border border-border transition-colors"
              title="Copy DAX Formula"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
        )}
      </div>

      <div className="pt-2 flex items-start justify-between gap-3 text-xs border-t border-border">
        <span className="text-fg-muted shrink-0">Baseline:</span>
        <span className="font-semibold text-fg-2 text-right">{kpi.target_threshold || 'N/A'}</span>
      </div>

      {datasetId && kpi.verified && (
        <div className="pt-3 space-y-3">
          <button
            type="button"
            onClick={() => setExplaining((open) => !open)}
            aria-expanded={explaining}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
          >
            <MessageCircleQuestion className="w-3.5 h-3.5" aria-hidden />
            {explaining ? 'Hide explanation' : 'Explain'}
          </button>
          {explaining && <ExplainPanel datasetId={datasetId} kpiName={kpi.name} />}
        </div>
      )}
    </Card>
  );
};
