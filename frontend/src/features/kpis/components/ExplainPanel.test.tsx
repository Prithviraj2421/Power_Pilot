import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ExplainPanel } from './ExplainPanel';
import { DaxFormulaCard } from './DaxFormulaCard';
import { ExplainSlideOver } from './ExplainSlideOver';
import { useExplainStore } from '../../../store/useExplainStore';
import { KpiExplainService, kpiKey } from '../../../services/kpiExplainService';
import { useAnalysisStore } from '../../../store/useAnalysisStore';
import type { ExplainCard, KPIRecommendation, MasterIntelligenceResult } from '../../../types';

vi.mock('../../../services/kpiExplainService', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../../services/kpiExplainService')>();
  return { ...original, KpiExplainService: { explain: vi.fn(), spotCheck: vi.fn(), fix: vi.fn(), rows: vi.fn() } };
});
const service = vi.mocked(KpiExplainService);

const card: ExplainCard = {
  kpi_id: 'd1:total-sales-revenue',
  name: 'Total Sales Revenue',
  lang: 'en',
  value: 2197699.91,
  value_text: '₹21,97,700',
  value_words: '21.98 lakh',
  currency: 'INR',
  titles: {
    question: 'Question it answers', how: 'How we got it', rows: 'Your own rows that went into it', why: 'Why we picked these columns',
    left_out: 'What we left out', check: 'Check it yourself', confidence: 'How sure are we?', warnings: 'Things to look at',
    usefulness: 'Is it worth watching?', technical: 'For the technical person',
  },
  question: 'How much money came in from sales?',
  how: 'Sum of amount',
  rows: { summary: '960 of your 960 rows went into this number.', note: 'Row numbers refer to your cleaned data.', used: 960, total: 960, columns: ['amount'], sample: [{ row: 0, amount: 2164.26 }, { row: 1, amount: 197.04 }], link: '/rows' },
  why_columns: [{ role: 'revenue', chosen: 'amount', set_by: 'detected', text: "For the revenue, we used 'amount' because its name has the word 'amount'.", alternatives: [{ column: 'unit_price', reason: "'unit_price': a per-item value (price, rate, score); adding it up would be meaningless" }] }],
  additivity: [],
  left_out: [{ reason: '', count: 0, example_rows: [], text: 'Nothing was left out: every row counted.' }],
  check: { question: 'Does ₹3,48,106 sound right for Item 01? That is the biggest product.', value: 348106, kind: 'biggest_category' },
  confidence: { level: 'high', text: 'High', reasons: ['the way it is added up makes sense'] },
  warnings: [],
  usefulness: { score: 1, useful: true, text: 'Usefulness score: 1.00.', reasons: [] },
  notes: [],
  technical: { dax: "SUM('shop'[amount])", lines: [{ indent: 0, code: "SUM('shop'[amount])", text: 'Add up amount' }] },
  rephrased: false,
  rephrase_note: null,
  feedback: { spot_check: null },
};

const options = [
  { column: 'qty', reason: '', refused: false },
  { column: 'unit_price', reason: "'unit_price': a per-item value (price, rate, score); adding it up would be meaningless", refused: true },
];

const fixedResult = { dataset_profile: { dataset_name: 'shop.csv', columns: [] }, detected_entities: [], kpi_report: { all_kpis: [] } } as unknown as MasterIntelligenceResult;

beforeEach(() => {
  vi.clearAllMocks();
  service.explain.mockResolvedValue(card);
  useExplainStore.setState({ kpiName: null });
  useAnalysisStore.setState({ status: 'success', datasetId: 'd1', currentDatasetName: 'shop.csv', intelligenceResult: null, datasetRecord: null, errorMessage: null });
});

describe('ExplainPanel', () => {
  it('shows every section of the card, in the card\'s own words', async () => {
    render(<ExplainPanel datasetId="d1" kpiName="Total Sales Revenue" />);

    expect(await screen.findByTestId('explain-value')).toHaveTextContent('₹21,97,700');
    expect(screen.getByText('21.98 lakh')).toBeInTheDocument();
    expect(screen.getByText('How much money came in from sales?')).toBeInTheDocument();
    expect(screen.getByText('Sum of amount')).toBeInTheDocument();
    expect(screen.getByText('960 of your 960 rows went into this number.')).toBeInTheDocument();
    expect(within(screen.getByTestId('explain-rows')).getByText('2164.26')).toBeInTheDocument();
    expect(within(screen.getByTestId('explain-why')).getByText(/adding it up would be meaningless/)).toBeInTheDocument();
    expect(screen.getByText('Nothing was left out: every row counted.')).toBeInTheDocument();
    expect(screen.getByText(/Does ₹3,48,106 sound right/)).toBeInTheDocument();
    expect(screen.getByText('High')).toBeInTheDocument();
    expect(screen.getByTestId('explain-technical')).toHaveTextContent("SUM('shop'[amount])");
    expect(service.explain).toHaveBeenCalledWith('d1', 'Total Sales Revenue', 'en');
  });

  it('asks for the card again in the language picked', async () => {
    const user = userEvent.setup();
    render(<ExplainPanel datasetId="d1" kpiName="Total Sales Revenue" />);
    await screen.findByTestId('explain-value');

    await user.selectOptions(screen.getByLabelText('Language'), 'hi');

    await waitFor(() => expect(service.explain).toHaveBeenLastCalledWith('d1', 'Total Sales Revenue', 'hi'));
  });

  it('says why when the card cannot be loaded', async () => {
    service.explain.mockRejectedValue(new Error('No KPI here'));
    render(<ExplainPanel datasetId="d1" kpiName="Total Sales Revenue" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('No KPI here');
  });

  it('records yes and don\'t know without offering a fix', async () => {
    service.spotCheck.mockResolvedValue({ status: 'success', kpi_id: 'k', answer: 'yes' });
    const user = userEvent.setup();
    render(<ExplainPanel datasetId="d1" kpiName="Total Sales Revenue" />);
    await screen.findByTestId('explain-value');

    await user.click(screen.getByRole('button', { name: 'Yes' }));

    expect(service.spotCheck).toHaveBeenCalledWith('d1', 'Total Sales Revenue', 'yes');
    expect(await screen.findByText('Thanks, noted.')).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });

  it('on "No" offers the other columns, saying which ones would be refused', async () => {
    service.spotCheck.mockResolvedValue({ status: 'success', kpi_id: 'k', answer: 'no', alternatives: [{ role: 'revenue', chosen: 'amount', options }] });
    const user = userEvent.setup();
    render(<ExplainPanel datasetId="d1" kpiName="Total Sales Revenue" />);
    await screen.findByTestId('explain-value');

    await user.click(screen.getByRole('button', { name: 'No' }));

    expect(await screen.findByRole('radio', { name: 'qty' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /unit_price/ })).toBeInTheDocument();
    expect(screen.getByText(/per-item value/, { selector: 'span span' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Use this column' })).toBeDisabled();
  });

  it('applies a fixed column, replaces the analysis and says so', async () => {
    service.spotCheck.mockResolvedValue({ status: 'success', kpi_id: 'k', answer: 'no', alternatives: [{ role: 'revenue', chosen: 'amount', options }] });
    service.fix.mockResolvedValue({ status: 'success', applied: true, dataset: { dataset_id: 'd1', filename: 'shop.csv' } as never, result: fixedResult });
    const user = userEvent.setup();
    render(<ExplainPanel datasetId="d1" kpiName="Total Sales Revenue" />);
    await screen.findByTestId('explain-value');
    await user.click(screen.getByRole('button', { name: 'No' }));

    await user.click(await screen.findByRole('radio', { name: 'qty' }));
    await user.click(screen.getByRole('button', { name: 'Use this column' }));

    expect(service.fix).toHaveBeenCalledWith('d1', 'Total Sales Revenue', 'revenue', 'qty', false);
    expect(await screen.findByRole('status')).toHaveTextContent("Total Sales Revenue now uses 'qty' for the revenue.");
    expect(useAnalysisStore.getState().intelligenceResult).toBe(fixedResult);
    expect(service.explain).toHaveBeenCalledTimes(2); // the card is read again after the fix
  });

  it('shows the plain-words refusal and applies the choice only after "Use it anyway"', async () => {
    service.spotCheck.mockResolvedValue({ status: 'success', kpi_id: 'k', answer: 'no', alternatives: [{ role: 'revenue', chosen: 'amount', options }] });
    service.fix
      .mockResolvedValueOnce({ status: 'success', applied: false, can_force: true, reason: "'unit_price' is a per-item value; adding it up would count the same thing again and again." })
      .mockResolvedValueOnce({ status: 'success', applied: true, dataset: { dataset_id: 'd1', filename: 'shop.csv' } as never, result: fixedResult });
    const user = userEvent.setup();
    render(<ExplainPanel datasetId="d1" kpiName="Total Sales Revenue" />);
    await screen.findByTestId('explain-value');
    await user.click(screen.getByRole('button', { name: 'No' }));

    await user.click(await screen.findByRole('radio', { name: /unit_price/ }));
    await user.click(screen.getByRole('button', { name: 'Use this column' }));
    expect(await screen.findByText(/count the same thing again and again/)).toBeInTheDocument();
    expect(service.fix).toHaveBeenLastCalledWith('d1', 'Total Sales Revenue', 'revenue', 'unit_price', false);

    await user.click(screen.getByRole('button', { name: 'Use it anyway' }));

    expect(service.fix).toHaveBeenLastCalledWith('d1', 'Total Sales Revenue', 'revenue', 'unit_price', true);
    expect(await screen.findByRole('status')).toBeInTheDocument();
  });

  it('a column that cannot be calculated at all is explained and cannot be forced', async () => {
    service.spotCheck.mockResolvedValue({ status: 'success', kpi_id: 'k', answer: 'no', alternatives: [{ role: 'revenue', chosen: 'amount', options }] });
    service.fix.mockResolvedValue({ status: 'success', applied: false, can_force: false, reason: "'qty' cannot be used here: only 3% of values are numbers." });
    const user = userEvent.setup();
    render(<ExplainPanel datasetId="d1" kpiName="Total Sales Revenue" />);
    await screen.findByTestId('explain-value');
    await user.click(screen.getByRole('button', { name: 'No' }));
    await user.click(await screen.findByRole('radio', { name: 'qty' }));
    await user.click(screen.getByRole('button', { name: 'Use this column' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('cannot be used here');
    expect(screen.queryByRole('button', { name: 'Use it anyway' })).not.toBeInTheDocument();
  });

  it('shows the warnings the card carries', async () => {
    service.explain.mockResolvedValue({ ...card, warnings: ['the total of amount is negative'], confidence: { ...card.confidence, level: 'medium', text: 'Medium' } });
    render(<ExplainPanel datasetId="d1" kpiName="Total Sales Revenue" />);
    expect(await screen.findByTestId('explain-warnings')).toHaveTextContent('the total of amount is negative');
    expect(screen.getByText('Medium')).toBeInTheDocument();
  });
});

describe('the Explain button on the KPI card', () => {
  const kpi: KPIRecommendation = {
    name: 'Total Sales Revenue', priority: 'CRITICAL' as KPIRecommendation['priority'], confidence: 0.9, reason: 'r',
    formula: "SUM('shop'[amount])", computed_value: 10, verified: true, verification_note: 'ok',
  };

  it('opens the explanation for a verified KPI of the open dataset', async () => {
    const user = userEvent.setup();
    render(
      <>
        <DaxFormulaCard kpi={kpi} />
        <ExplainSlideOver />
      </>
    );

    await user.click(screen.getByRole('button', { name: 'Explain' }));
    expect(await screen.findByTestId('explain-panel')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'How Total Sales Revenue was worked out' })).toBeInTheDocument();
    expect(service.explain).toHaveBeenCalledWith('d1', 'Total Sales Revenue', 'en');
  });

  it('is not offered without an open dataset or for a KPI that is not verified', () => {
    useAnalysisStore.setState({ datasetId: null });
    const { rerender } = render(<DaxFormulaCard kpi={kpi} />);
    expect(screen.queryByRole('button', { name: 'Explain' })).not.toBeInTheDocument();

    useAnalysisStore.setState({ datasetId: 'd1' });
    rerender(<DaxFormulaCard kpi={{ ...kpi, verified: false }} />);
    expect(screen.queryByRole('button', { name: 'Explain' })).not.toBeInTheDocument();
  });
});

describe('kpiKey', () => {
  it('is the same slug the server and Power BI ids use', () => {
    expect(kpiKey('Average Order Value (AOV)')).toBe('average-order-value-aov');
    expect(kpiKey('Click-Through Rate (CTR %)')).toBe('click-through-rate-ctr');
  });
});

describe('KpiStudioView', () => {
  it('keeps an open explanation with its own KPI when the list is re-ranked after a fix', async () => {
    const { KpiStudioView } = await import('./KpiStudioView');
    const make = (name: string): KPIRecommendation => ({
      name, priority: 'HIGH' as KPIRecommendation['priority'], confidence: 0.9, reason: 'r', formula: `SUM('t'[${name}])`, computed_value: 1, verified: true,
    });
    const report = (names: string[]) => ({
      primary_kpis: names.map(make), secondary_kpis: [], all_kpis: names.map(make), rejected_kpis: [], domain: 'retail', total_kpis_recommended: names.length,
    }) as never;
    const user = userEvent.setup();
    const view = (names: string[]) => (
      <>
        <KpiStudioView report={report(names)} />
        <ExplainSlideOver />
      </>
    );
    const { rerender } = render(view(['Alpha', 'Beta']));

    await user.click(screen.getAllByRole('button', { name: 'Explain' })[0]); // Alpha's
    await screen.findByTestId('explain-panel');
    expect(service.explain).toHaveBeenLastCalledWith('d1', 'Alpha', 'en');

    rerender(view(['Beta', 'Alpha']));

    expect(screen.getByTestId('explain-panel')).toHaveAttribute('aria-label', 'Explanation of Alpha');
    expect(service.explain).not.toHaveBeenCalledWith('d1', 'Beta', 'en');
  });
});

describe('the explanation as a first-class screen', () => {
  const open = async () => {
    useExplainStore.setState({ kpiName: 'Total Sales Revenue' });
    render(<ExplainSlideOver />);
    await screen.findByTestId('explain-value');
  };

  it('shows the confidence as a traffic light with its one-line reason, and the server notes when the formula was changed', async () => {
    service.explain.mockResolvedValue({ ...card, confidence: { level: 'medium', text: 'Medium', reasons: ['only 60% of rows had a date', 'second reason'] }, notes: ["We changed 'Sum of unit_price' to 'Average of unit_price': a price cannot be added up."] });
    await open();

    const light = screen.getByTestId('explain-confidence');
    expect(light).toHaveAttribute('data-level', 'medium');
    expect(light).toHaveTextContent('Medium');
    expect(light).toHaveTextContent('only 60% of rows had a date');
    expect(screen.getByTestId('explain-notes')).toHaveTextContent(/We changed how this is worked out/);
    expect(screen.getByTestId('explain-notes')).toHaveTextContent(/Average of unit_price/);
  });

  it('has no "we changed" badge when nothing was rewritten', async () => {
    await open();
    expect(screen.queryByTestId('explain-notes')).not.toBeInTheDocument();
  });

  it('shows what was considered next to what was chosen, each loser with its reason', async () => {
    await open();
    const why = screen.getByTestId('explain-why');
    expect(why).toHaveTextContent('We used amount');
    expect(why).toHaveTextContent('We also considered');
    expect(why).toHaveTextContent('unit_price');
    expect(why).toHaveTextContent(/adding it up would be meaningless/);
  });

  it('shows what was left out with its count', async () => {
    service.explain.mockResolvedValue({ ...card, left_out: [{ reason: 'blank', count: 7, example_rows: [3], text: '7 rows had no amount, so they were left out.' }] });
    await open();
    expect(screen.getByText('7 rows had no amount, so they were left out.').parentElement).toHaveTextContent(/^\s*7\s*7 rows/);
  });

  it('pages through every row that went into the number', async () => {
    service.explain.mockResolvedValue({ ...card, rows: { ...card.rows, used: 60, total: 60 } });
    service.rows.mockResolvedValueOnce({ columns: ['amount'], total: 60, offset: 0, limit: 25, rows: [{ row: 0, amount: 11 }] }).mockResolvedValueOnce({ columns: ['amount'], total: 60, offset: 25, limit: 25, rows: [{ row: 25, amount: 99 }] });
    const user = userEvent.setup();
    await open();

    await user.click(screen.getByRole('button', { name: 'See all 60 rows' }));
    expect(service.rows).toHaveBeenLastCalledWith('d1', 'Total Sales Revenue', 0, 25);
    expect(await within(screen.getByTestId('explain-rows')).findByText('11')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(service.rows).toHaveBeenLastCalledWith('d1', 'Total Sales Revenue', 25, 25);
    expect(await within(screen.getByTestId('explain-rows')).findByText('99')).toBeInTheDocument();
    expect(screen.getByTestId('explain-rows')).toHaveTextContent(/Rows\s*26\s*to\s*50\s*of\s*60/);
  });

  it('answers the check with big Yes, No and Not sure buttons', async () => {
    service.spotCheck.mockResolvedValue({ status: 'success', kpi_id: 'k', answer: 'dont_know' });
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Not sure' }));
    expect(service.spotCheck).toHaveBeenCalledWith('d1', 'Total Sales Revenue', 'dont_know');
    expect(screen.getByRole('button', { name: 'Not sure' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('after a fix, shows the rebuilt KPI going through its two checks one after the other', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      service.spotCheck.mockResolvedValue({ status: 'success', kpi_id: 'k', answer: 'no', alternatives: [{ role: 'revenue', chosen: 'amount', options }] });
      const rebuilt = {
        ...fixedResult,
        kpi_report: {
          all_kpis: [{ name: 'Total Sales Revenue', trace: { gates: [
            { name: 'correct', passed: true, reasons: [{ text: 'the formula and the data agree' }] },
            { name: 'sensible', passed: true, reasons: [{ text: 'it makes sense for these columns' }] },
            { name: 'useful', passed: true, reasons: [{ text: 'it varies' }] },
          ] } }],
        },
      } as unknown as MasterIntelligenceResult;
      service.fix.mockResolvedValue({ status: 'success', applied: true, dataset: { dataset_id: 'd1', filename: 'shop.csv' } as never, result: rebuilt });
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      await open();
      await user.click(screen.getByRole('button', { name: 'No' }));
      await user.click(await screen.findByRole('radio', { name: 'qty' }));
      await user.click(screen.getByRole('button', { name: 'Use this column' }));

      const recheck = await screen.findByTestId('explain-recheck');
      const items = within(recheck).getAllByRole('listitem');
      expect(items).toHaveLength(2); // the two checks, not the usefulness score
      expect(items[0]).toHaveAttribute('data-state', 'checking');
      expect(items[1]).toHaveAttribute('data-state', 'waiting');

      await act(async () => {
        vi.advanceTimersByTime(700);
      });
      expect(items[0]).toHaveAttribute('data-state', 'passed');
      expect(items[0]).toHaveTextContent('the formula and the data agree');
      expect(items[1]).toHaveAttribute('data-state', 'checking');

      await act(async () => {
        vi.advanceTimersByTime(700);
      });
      expect(items[1]).toHaveAttribute('data-state', 'passed');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('ExplainSlideOver', () => {
  it('is closed until a KPI is chosen, and needs an open dataset', () => {
    const { container } = render(<ExplainSlideOver />);
    expect(container).toBeEmptyDOMElement();
    useExplainStore.setState({ kpiName: 'Total Sales Revenue' });
    useAnalysisStore.setState({ datasetId: null });
    const second = render(<ExplainSlideOver />);
    expect(second.container).toBeEmptyDOMElement();
  });

  it('closes with Escape, with the close button and by clicking outside, and gives focus back', async () => {
    const user = userEvent.setup();
    render(
      <>
        <button type="button" onClick={() => useExplainStore.getState().open('Total Sales Revenue')}>
          opener
        </button>
        <ExplainSlideOver />
      </>
    );
    const opener = screen.getByRole('button', { name: 'opener' });

    await user.click(opener);
    await screen.findByTestId('explain-value');
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('explain-slide-over')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();

    await user.click(opener);
    await user.click(await screen.findByRole('button', { name: 'Close the explanation' }));
    expect(screen.queryByTestId('explain-slide-over')).not.toBeInTheDocument();

    await user.click(opener);
    await user.click(await screen.findByTestId('explain-slide-over'));
    expect(screen.queryByTestId('explain-slide-over')).not.toBeInTheDocument();
  });

  it('keeps Tab inside the panel', async () => {
    const user = userEvent.setup();
    useExplainStore.setState({ kpiName: 'Total Sales Revenue' });
    render(<ExplainSlideOver />);
    await screen.findByTestId('explain-value');
    const dialog = screen.getByRole('dialog');
    for (let i = 0; i < 40; i++) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
  });
});
