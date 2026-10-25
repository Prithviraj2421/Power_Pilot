import React from 'react';
import { ScenarioOption } from '../../../types';
import { Card } from '../../../components/ui/Card';
import { VerifiedNumber } from '../../../components/ui/VerifiedNumber';
import { GitBranch, CheckCircle2 } from 'lucide-react';

export interface ScenarioOptionCardProps {
  scenario: ScenarioOption;
}

export const ScenarioOptionCard: React.FC<ScenarioOptionCardProps> = ({ scenario }) => {
  const hasOdds = scenario.probability_of_success !== null && scenario.probability_of_success !== undefined;
  const probability = hasOdds ? (scenario.probability_of_success as number) : null;

  return (
    <Card className="p-5 border-border">
      <div className="flex items-center justify-between gap-3 mb-2">
        <div className="flex items-center gap-2">
          <GitBranch className="w-5 h-5 text-primary" />
          <h4 className="text-base font-bold text-fg">{scenario.scenario_name}</h4>
        </div>
        {hasOdds && (
          <span className="text-xs font-bold text-primary bg-primary/15 px-2.5 py-1 rounded-full border border-primary/30">
            <VerifiedNumber value={probability} unit="fraction" decimals={0} size="sm" animate={false} label="Probability" /> Probability
          </span>
        )}
      </div>

      <p className="text-xs text-fg-2 mb-4">{scenario.description}</p>

      {hasOdds && (
        <div className="mb-4">
          <div className="flex justify-between text-xs text-fg-muted mb-1">
            <span>Probability of Success</span>
            <VerifiedNumber value={probability} unit="fraction" decimals={0} size="sm" animate={false} label="Probability of success" />
          </div>
          <div className="w-full bg-surface rounded-full h-2 overflow-hidden">
            <div className="bg-primary h-full rounded-full transition-all duration-500" style={{ width: `${Math.round((probability ?? 0) * 100)}%` }} />
          </div>
        </div>
      )}

      <div className="p-3 bg-surface rounded-lg border border-border text-xs mb-3">
        <span className="font-semibold text-fg-muted uppercase tracking-wider block mb-1">
          Assumptions:
        </span>
        <ul className="space-y-1 text-fg-2">
          {scenario.assumptions.map((asm, idx) => (
            <li key={idx} className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-success flex-shrink-0" />
              <span>{asm}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="p-3 bg-success-muted/10 border border-success/20 rounded-lg text-xs flex justify-between items-center">
        <span className="text-fg-2 font-medium">Projected Impact:</span>
        <span className="font-bold text-success">{scenario.projected_impact}</span>
      </div>
    </Card>
  );
};
