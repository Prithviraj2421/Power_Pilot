import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfirmPanel } from './ConfirmPanel';
import { ConfirmGate } from './ConfirmGate';
import { AnalysisStream } from '../../../services/analysisStream';
import { useAnalysisStore } from '../../../store/useAnalysisStore';
import type { ConfirmQuestion, MasterIntelligenceResult, StreamFrame } from '../../../types';

vi.mock('../../../services/analysisStream', () => ({ AnalysisStream: { upload: vi.fn(), confirm: vi.fn() } }));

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
  it('asks one question at a time, with the data to help, and says how many there are', () => {
    render(<ConfirmPanel questions={[domain, amt]} onConfirm={() => {}} onSkip={() => {}} />);

    expect(screen.getByRole('heading', { name: /Confirm 2.*things/ })).toBeInTheDocument();
    expect(screen.getByText('What kind of data is this?')).toBeInTheDocument();
    expect(screen.queryByText('Is `Amt` revenue or cost?')).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Question \d of 2/ })).toHaveLength(2);
  });

  it('is singular for one question', () => {
    render(<ConfirmPanel questions={[amt]} onConfirm={() => {}} onSkip={() => {}} />);
    expect(screen.getByRole('heading', { name: /Confirm 1.*thing$/ })).toBeInTheDocument();
    expect(screen.getByText('e.g. 1,250.5, 300')).toBeInTheDocument();
  });

  it('preselects nothing and cannot be confirmed until something is answered', () => {
    render(<ConfirmPanel questions={[amt]} onConfirm={() => {}} onSkip={() => {}} />);
    expect(screen.getAllByRole('radio').every((r) => !(r as HTMLInputElement).checked)).toBe(true);
    expect(screen.getByRole('button', { name: /^Confirm/ })).toBeDisabled();
  });

  it('moves card to card, and sends only the answers given: columns as overrides, the domain as its own field', async () => {
    const onConfirm = vi.fn();
    const user = userEvent.setup();
    render(<ConfirmPanel questions={[domain, amt]} onConfirm={onConfirm} onSkip={() => {}} />);

    await user.click(screen.getByRole('radio', { name: 'Finance' }));
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Is `Amt` revenue or cost?')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Cost' }));
    await user.click(screen.getByRole('button', { name: 'Confirm 2 answers' }));

    expect(onConfirm).toHaveBeenCalledWith({ column_overrides: { Amt: 'cost' }, domain_override: 'finance' });
  });

  it('leaves a question as guessed when the person moves past it', async () => {
    const onConfirm = vi.fn();
    const user = userEvent.setup();
    render(<ConfirmPanel questions={[domain, amt]} onConfirm={onConfirm} onSkip={() => {}} />);

    await user.click(screen.getByRole('button', { name: 'Leave as guessed' }));
    await user.click(screen.getByRole('radio', { name: 'Cost' }));
    await user.click(screen.getByRole('button', { name: 'Confirm 1 answer' }));

    expect(onConfirm).toHaveBeenCalledWith({ column_overrides: { Amt: 'cost' } });
  });

  it('can go back, and an answer can be changed before confirming', async () => {
    const onConfirm = vi.fn();
    const user = userEvent.setup();
    render(<ConfirmPanel questions={[domain, amt]} onConfirm={onConfirm} onSkip={() => {}} />);

    await user.click(screen.getByRole('radio', { name: 'Retail' }));
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('radio', { name: 'Retail' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: 'Finance' }));
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.click(screen.getByRole('radio', { name: 'Neither' }));
    await user.click(screen.getByRole('button', { name: /^Confirm/ }));

    expect(onConfirm).toHaveBeenCalledWith({ column_overrides: { Amt: 'unknown' }, domain_override: 'finance' });
  });

  it('the progress dots jump to a question and show which are answered', async () => {
    const user = userEvent.setup();
    render(<ConfirmPanel questions={[domain, amt]} onConfirm={() => {}} onSkip={() => {}} />);

    await user.click(screen.getByRole('radio', { name: 'Finance' }));
    await user.click(screen.getByRole('button', { name: /^Question 2 of 2/ }));
    expect(screen.getByText('Is `Amt` revenue or cost?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Question 1 of 2, answered' })).toBeInTheDocument();
  });

  it('can be skipped, mentions what it did not ask on the last card, and shows an error', async () => {
    const onSkip = vi.fn();
    const user = userEvent.setup();
    render(<ConfirmPanel questions={[amt]} ambiguousTotal={4} error="Nothing to confirm" onConfirm={() => {}} onSkip={onSkip} />);

    expect(screen.getByText(/more readings are less certain/)).toHaveTextContent('3 more readings');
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

/** The frames in order; with a gate, the last one waits for it, so a test can look at the view while the run is still going. */
async function* frames(list: StreamFrame[], gate?: Promise<void>): AsyncGenerator<StreamFrame> {
  for (const [i, frame] of list.entries()) {
    if (gate && i === list.length - 1) await gate;
    yield frame;
  }
}
const stage = (n: number, status: 'running' | 'done' | 'skipped'): StreamFrame =>
  ({ event: 'stage', data: { stage: n, label: `x${n}`, status, summary: n === 1 ? 'Kept from the first run: your answers do not change how the file is cleaned.' : `s${n}`, facts: [], extra: {}, duration_ms: status === 'done' ? 5 : null } }) as StreamFrame;
const done = (questions: ConfirmQuestion[]): StreamFrame =>
  ({ event: 'done', data: { status: 'success', dataset: { dataset_id: 'ds1', filename: 'x.csv' }, result: result(questions), reused: false } }) as unknown as StreamFrame;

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

  it('sends the answers, shows only the stages that re-run animating, then the workspace on the new analysis', async () => {
    load([amt]);
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    vi.mocked(AnalysisStream.confirm).mockImplementation(() => frames([stage(1, 'skipped'), stage(2, 'running'), stage(2, 'done'), done([])], gate));
    const user = userEvent.setup();
    render(<ConfirmGate><p>the workspace</p></ConfirmGate>);

    await user.click(screen.getByRole('radio', { name: 'Cost' }));
    await user.click(screen.getByRole('button', { name: /^Confirm/ }));

    const stepper = await screen.findByTestId('pipeline-stepper');
    expect(screen.getByText('Applying your answers')).toBeInTheDocument();
    expect(AnalysisStream.confirm).toHaveBeenCalledWith('ds1', { column_overrides: { Amt: 'cost' } }, expect.anything());

    release();
    await waitFor(() => expect(within(stepper).getAllByRole('listitem')[0]).toHaveAttribute('data-status', 'skipped'));
    expect(within(stepper).getAllByRole('listitem')[0]).toHaveTextContent('Kept from the first run');
    await screen.findByText('the workspace');
    expect(useAnalysisStore.getState().intelligenceResult?.confirmation_questions).toEqual([]);
  });

  it('keeps asking, and says why, when the server refuses the answers', async () => {
    load([amt]);
    vi.mocked(AnalysisStream.confirm).mockImplementation(() => frames([{ event: 'error', data: { message: "the dataset has no column 'Amt'" } }]));
    const user = userEvent.setup();
    render(<ConfirmGate><p>the workspace</p></ConfirmGate>);

    await user.click(screen.getByRole('radio', { name: 'Cost' }));
    await user.click(screen.getByRole('button', { name: /^Confirm/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent("no column 'Amt'");
    expect(screen.queryByText('the workspace')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: /^Confirm/ })).toBeEnabled());
  });

  it('skip goes to the workspace without calling the server', async () => {
    load([amt]);
    const user = userEvent.setup();
    render(<ConfirmGate><p>the workspace</p></ConfirmGate>);

    await user.click(screen.getByRole('button', { name: 'Skip for now' }));

    expect(screen.getByText('the workspace')).toBeInTheDocument();
    expect(AnalysisStream.confirm).not.toHaveBeenCalled();
  });
});
