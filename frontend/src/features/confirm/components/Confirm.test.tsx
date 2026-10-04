import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfirmPanel } from './ConfirmPanel';
import { ConfirmGate } from './ConfirmGate';
import { AnalysisService } from '../../../services/analysisService';
import { useAnalysisStore } from '../../../store/useAnalysisStore';
import type { ConfirmQuestion, MasterIntelligenceResult } from '../../../types';

vi.mock('../../../services/analysisService');
const service = vi.mocked(AnalysisService);

const amt: ConfirmQuestion = {
  kind: 'column', column: 'Amt', prompt: 'Is `Amt` revenue or cost?', current: 'revenue', examples: ['1,250.5', '300'],
  options: [
    { value: 'revenue', label: 'Revenue', score: 0.55 },
    { value: 'cost', label: 'Cost', score: 0.5 },
    { value: 'unknown', label: 'Neither', score: null },
  ],
};
const domain: ConfirmQuestion = {
  kind: 'domain', column: null, prompt: 'What kind of data is this?', current: 'unknown', examples: [],
  options: [
    { value: 'retail', label: 'Retail', score: 0.5 },
    { value: 'finance', label: 'Finance', score: 0.4 },
    { value: 'unknown', label: 'None of these', score: null },
  ],
};

describe('ConfirmPanel', () => {
  it('asks the questions, with the data to help, and says how many', () => {
    render(<ConfirmPanel questions={[domain, amt]} onConfirm={() => {}} onSkip={() => {}} />);

    expect(screen.getByRole('heading', { name: 'Confirm 2 things' })).toBeInTheDocument();
    expect(screen.getByText('Is `Amt` revenue or cost?')).toBeInTheDocument();
    expect(screen.getByText('e.g. 1,250.5, 300')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Neither' })).toBeInTheDocument();
  });

  it('is singular for one question', () => {
    render(<ConfirmPanel questions={[amt]} onConfirm={() => {}} onSkip={() => {}} />);
    expect(screen.getByRole('heading', { name: 'Confirm 1 thing' })).toBeInTheDocument();
  });

  it('preselects nothing and cannot be confirmed until something is answered', () => {
    render(<ConfirmPanel questions={[amt]} onConfirm={() => {}} onSkip={() => {}} />);
    expect(screen.getAllByRole('radio').every((r) => !(r as HTMLInputElement).checked)).toBe(true);
    expect(screen.getByRole('button', { name: /Confirm/ })).toBeDisabled();
  });

  it('sends only the answers given: columns as overrides, the domain as its own field', async () => {
    const onConfirm = vi.fn();
    const user = userEvent.setup();
    render(<ConfirmPanel questions={[domain, amt]} onConfirm={onConfirm} onSkip={() => {}} />);

    await user.click(screen.getByRole('radio', { name: 'Cost' }));
    await user.click(screen.getByRole('button', { name: 'Confirm 1 answer' }));
    expect(onConfirm).toHaveBeenLastCalledWith({ column_overrides: { Amt: 'cost' } });

    await user.click(screen.getByRole('radio', { name: 'Finance' }));
    await user.click(screen.getByRole('button', { name: 'Confirm 2 answers' }));
    expect(onConfirm).toHaveBeenLastCalledWith({ column_overrides: { Amt: 'cost' }, domain_override: 'finance' });
  });

  it('lets an answer be changed before confirming', async () => {
    const onConfirm = vi.fn();
    const user = userEvent.setup();
    render(<ConfirmPanel questions={[amt]} onConfirm={onConfirm} onSkip={() => {}} />);

    await user.click(screen.getByRole('radio', { name: 'Cost' }));
    await user.click(screen.getByRole('radio', { name: 'Neither' }));
    await user.click(screen.getByRole('button', { name: /Confirm/ }));

    expect(onConfirm).toHaveBeenCalledWith({ column_overrides: { Amt: 'unknown' } });
  });

  it('can be skipped, mentions what it did not ask, and shows an error', async () => {
    const onSkip = vi.fn();
    const user = userEvent.setup();
    render(<ConfirmPanel questions={[amt]} ambiguousTotal={4} error="Nothing to confirm" onConfirm={() => {}} onSkip={onSkip} />);

    expect(screen.getByText(/3 more readings are less certain/)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Nothing to confirm');
    await user.click(screen.getByRole('button', { name: 'Skip for now' }));
    expect(onSkip).toHaveBeenCalledOnce();
  });

  it('disables everything while the answers are being applied', () => {
    render(<ConfirmPanel questions={[amt]} busy onConfirm={() => {}} onSkip={() => {}} />);
    expect(screen.getByRole('button', { name: 'Skip for now' })).toBeDisabled();
  });
});

const result = (questions: ConfirmQuestion[]) =>
  ({ dataset_profile: { dataset_name: 'x.csv', columns: [] }, detected_entities: [], confirmation_questions: questions, ambiguous_total: questions.length } as unknown as MasterIntelligenceResult);

const load = (questions: ConfirmQuestion[]) =>
  useAnalysisStore.setState({ status: 'success', datasetId: 'ds1', currentDatasetName: 'x.csv', intelligenceResult: result(questions), datasetRecord: null, errorMessage: null });

describe('ConfirmGate', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows the workspace straight away when nothing is unsure', () => {
    load([]);
    render(<ConfirmGate><p>the workspace</p></ConfirmGate>);
    expect(screen.getByText('the workspace')).toBeInTheDocument();
    expect(screen.queryByTestId('confirm-panel')).not.toBeInTheDocument();
  });

  it('asks first when something is unsure, and the workspace is not shown yet', () => {
    load([amt]);
    render(<ConfirmGate><p>the workspace</p></ConfirmGate>);
    expect(screen.getByTestId('confirm-panel')).toBeInTheDocument();
    expect(screen.queryByText('the workspace')).not.toBeInTheDocument();
  });

  it('sends the answers, then shows the workspace on the re-run analysis', async () => {
    load([amt]);
    service.confirm.mockResolvedValue({ status: 'success', dataset: { dataset_id: 'ds1', filename: 'x.csv' } as never, result: result([]) });
    const user = userEvent.setup();
    render(<ConfirmGate><p>the workspace</p></ConfirmGate>);

    await user.click(screen.getByRole('radio', { name: 'Cost' }));
    await user.click(screen.getByRole('button', { name: /Confirm/ }));

    await screen.findByText('the workspace');
    expect(service.confirm).toHaveBeenCalledWith('ds1', { column_overrides: { Amt: 'cost' } });
    expect(useAnalysisStore.getState().intelligenceResult?.confirmation_questions).toEqual([]);
  });

  it('keeps asking, and says why, when the server refuses the answers', async () => {
    load([amt]);
    service.confirm.mockRejectedValue(new Error("the dataset has no column 'Amt'"));
    const user = userEvent.setup();
    render(<ConfirmGate><p>the workspace</p></ConfirmGate>);

    await user.click(screen.getByRole('radio', { name: 'Cost' }));
    await user.click(screen.getByRole('button', { name: /Confirm/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent("no column 'Amt'");
    expect(screen.queryByText('the workspace')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: /Confirm/ })).toBeEnabled());
  });

  it('skip goes to the workspace without calling the server', async () => {
    load([amt]);
    const user = userEvent.setup();
    render(<ConfirmGate><p>the workspace</p></ConfirmGate>);

    await user.click(screen.getByRole('button', { name: 'Skip for now' }));

    expect(screen.getByText('the workspace')).toBeInTheDocument();
    expect(service.confirm).not.toHaveBeenCalled();
  });
});
