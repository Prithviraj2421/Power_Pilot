import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DecisionView } from './DecisionView';
import type { DecisionReport } from '../../../types';

const report = (overrides: Partial<DecisionReport> = {}): DecisionReport => ({
  executive_decision_summary: '1 action(s), each worked out from your own data.',
  domain: 'retail' as DecisionReport['domain'],
  primary_decisions: [
    {
      action_title: 'Total Sales Revenue fell 32.1%: find out why',
      description: 'Total Sales Revenue was 61,200 in the latest period against 90,100 before it (-32.1%).',
      target_entity: 'Shop owner / merchandising',
      urgency: 'IMMEDIATE',
      expected_roi: '',
      risk_level: 'HIGH',
      confidence: null,
      reasoning: 'Computed on your data. Rule: a change of 25% or more is HIGH.',
      supporting_evidence: ['Latest month 2024-06 vs 2024-05: 61,200 vs 90,100 (-32.1%)'],
    },
  ],
  scenario_options: [
    { scenario_name: 'You lose P0 altogether', description: 'd', assumptions: ['An arithmetic what-if on your own numbers, not a forecast'], projected_impact: 'Total Sales Revenue falls 38.8% (41,000)', probability_of_success: null },
  ],
  risk_matrix_summary: 'Risk by the size of each number: 1 high.',
  all_decisions: [],
  ...overrides,
});

describe('DecisionView', () => {
  it('shows the numbers and the rule behind a decision, and invents no return, confidence or probability', () => {
    render(<DecisionView report={report()} />);

    expect(screen.getByText('Total Sales Revenue fell 32.1%: find out why')).toBeInTheDocument();
    expect(screen.getByText(/Rule: a change of 25% or more is HIGH/)).toBeInTheDocument();
    expect(screen.getByText(/61,200 vs 90,100/)).toBeInTheDocument();
    expect(screen.queryByText('Expected ROI')).not.toBeInTheDocument();
    expect(screen.queryByText(/Confidence Score/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Probability/)).not.toBeInTheDocument();
    expect(screen.getAllByText(/not a forecast/).length).toBeGreaterThan(0);
  });

  it('still shows a confidence or a probability when one is given', () => {
    const base = report();
    render(
      <DecisionView
        report={report({
          primary_decisions: [{ ...base.primary_decisions[0], confidence: 0.9, expected_roi: '+3%' }],
          scenario_options: [{ ...base.scenario_options[0], probability_of_success: 0.4 }],
        })}
      />,
    );
    expect(screen.getByText('Expected ROI')).toBeInTheDocument();
    expect(screen.getByText('90%')).toBeInTheDocument();
    expect(screen.getAllByText(/40%/).length).toBeGreaterThan(0);
  });

  it('says so when there is nothing to decide, instead of showing filler', () => {
    render(<DecisionView report={report({ primary_decisions: [], scenario_options: [], executive_decision_summary: 'Nothing in this data moved enough.' })} />);
    expect(screen.getByTestId('no-decisions')).toHaveTextContent('Nothing in this data calls for a decision yet');
    expect(screen.queryByText(/What-if/)).not.toBeInTheDocument();
  });
});
