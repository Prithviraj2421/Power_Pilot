import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { LandingPage } from './LandingPage';
import { SITE_STATS } from '../data/siteStats';
import { PIPELINE_STAGES, GATE_STAGE_INDEX } from '../data/pipelineStages';
import { AnalysisStream } from '../services/analysisStream';
import type { StreamFrame } from '../types';
import { useAnalysisStore } from '../store/useAnalysisStore';

vi.mock('../services/analysisStream', () => ({ AnalysisStream: { upload: vi.fn(), confirm: vi.fn() } }));

async function* frames(list: StreamFrame[], gate?: Promise<void>): AsyncGenerator<StreamFrame> {
  for (const frame of list) {
    if (gate) await gate;
    yield frame;
  }
}

const stage = (n: number, status: 'running' | 'done', extra: Record<string, unknown> = {}): StreamFrame =>
  ({ event: 'stage', data: { stage: n, label: `x${n}`, status, summary: `summary ${n}`, facts: [], extra: {}, duration_ms: status === 'done' ? 120 : null, ...extra } }) as StreamFrame;

const renderLanding = () =>
  render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/workspace" element={<p>workspace page</p>} />
      </Routes>
    </MemoryRouter>
  );

describe('landing page', () => {
  beforeEach(() => {
    useAnalysisStore.setState({ status: 'idle', intelligenceResult: null });
  });

  it('says the promise in the headline and the sub-line', () => {
    renderLanding();
    expect(screen.getByRole('heading', { level: 1, name: 'Every number, proven.' })).toBeInTheDocument();
    expect(screen.getByText('Anything we cannot prove is left out.')).toBeInTheDocument();
  });

  it('shows the static diagram, not a canvas, where WebGL is missing (jsdom)', () => {
    const { container } = renderLanding();
    expect(container.querySelector('[data-tier]')).toHaveAttribute('data-tier', 'static');
    expect(screen.getByTestId('static-engine-diagram')).toBeInTheDocument();
    expect(container.querySelector('canvas')).toBeNull();
    expect(screen.queryByTestId('engine-legend')).not.toBeInTheDocument();
  });

  it('labels the diagram as an illustration', () => {
    renderLanding();
    expect(screen.getByTestId('static-engine-diagram')).toHaveTextContent(/Illustration, not your data/);
  });

  it('lists the pipeline stages by their real names, in order, and marks the gate', () => {
    renderLanding();
    const items = within(screen.getByTestId('stage-list')).getAllByRole('listitem');
    expect(items).toHaveLength(PIPELINE_STAGES.length);
    PIPELINE_STAGES.forEach((stage, i) => expect(items[i]).toHaveTextContent(stage.label));
    expect(items[GATE_STAGE_INDEX]).toHaveTextContent('the gate');
    expect(PIPELINE_STAGES[GATE_STAGE_INDEX].label).toBe('KPI Engine');
  });

  it('shows every benchmark number from the generated file, each with its scope', () => {
    renderLanding();
    const strip = screen.getByTestId('stats-strip');
    for (const stat of SITE_STATS.stats) {
      expect(strip).toHaveTextContent(stat.label);
      expect(strip).toHaveTextContent(stat.scope);
      expect(within(strip).getAllByText(`${stat.value}%`.replace(/\.0%$/, '%')).length).toBeGreaterThan(0);
    }
  });

  it('shows the weak numbers and the caveats as plainly as the strong ones', () => {
    renderLanding();
    const limits = screen.getByTestId('known-limits');
    expect(limits).toHaveTextContent('domain accuracy');
    expect(limits).toHaveTextContent('36%');
    for (const caveat of SITE_STATS.caveats) expect(limits).toHaveTextContent(caveat);
  });

  it('explains how to open PowerPilot in Power BI, since there is no URL', async () => {
    renderLanding();
    const [button] = screen.getAllByRole('button', { name: /Open in Power BI/ });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByText(/External Tools ribbon/).length).toBeGreaterThan(0);
  });

  it('has no purple and no invented figures left from the old landing page', () => {
    const { container } = renderLanding();
    const html = container.innerHTML;
    expect(html).not.toMatch(/purple|violet/);
    for (const invented of ['98.5%', 'GRADE A+', '98% CONFIDENCE', '12 DAX Measures']) expect(html).not.toContain(invented);
  });

  describe('uploading a file', () => {
    const doneFrame = { event: 'done', data: { status: 'success', dataset: { dataset_id: 'abc', filename: 'shop.csv' }, result: { dataset_profile: { dataset_name: 'shop.csv' } }, reused: false } } as unknown as StreamFrame;

    it('shows the stages as the server reports them, stores the result and goes to the workspace', async () => {
      let release: () => void = () => {};
      const gate = new Promise<void>((resolve) => (release = resolve));
      vi.mocked(AnalysisStream.upload).mockImplementation(() =>
        frames(
          [
            stage(1, 'running'),
            stage(1, 'done', { summary: 'Quality grade A: 0 issues found, 0 rows removed.', facts: [{ label: 'Issues found', value: 4, unit: 'count' }] }),
            doneFrame,
          ],
          gate
        )
      );
      renderLanding();
      const file = new File(['a,b\n1,2'], 'shop.csv', { type: 'text/csv' });
      fireEvent.change(screen.getByLabelText(/Upload a dataset/), { target: { files: [file] } });

      expect(await screen.findByText(/Running the PowerPilot pipeline/)).toBeInTheDocument();
      expect(AnalysisStream.upload).toHaveBeenCalledWith(file, expect.anything());
      // nothing has been reported yet: every stage is waiting, none is shown as done
      const stepper = screen.getByTestId('pipeline-stepper');
      expect(within(stepper).getAllByRole('listitem').every((li) => li.getAttribute('data-status') === 'pending')).toBe(true);

      release();
      await waitFor(() => expect(within(stepper).getAllByRole('listitem')[0]).toHaveAttribute('data-status', 'done'));
      expect(within(stepper).getAllByRole('listitem')[0]).toHaveTextContent(/issues found/i);
      expect(within(stepper).getAllByRole('listitem')[1]).toHaveAttribute('data-status', 'pending');
      await waitFor(() => expect(screen.getByText('workspace page')).toBeInTheDocument(), { timeout: 4000 });
      expect(useAnalysisStore.getState().datasetId).toBe('abc');
    });

    it('says so when the file was analysed before and no stage ran', async () => {
      vi.mocked(AnalysisStream.upload).mockImplementation(() => frames([{ ...doneFrame, data: { ...(doneFrame as { data: object }).data, reused: true } } as StreamFrame]));
      renderLanding();
      fireEvent.change(screen.getByLabelText(/Upload a dataset/), { target: { files: [new File(['a'], 'shop.csv')] } });
      expect(await screen.findByText(/analysed before/)).toBeInTheDocument();
    });

    it('shows the error and stays on the page when the analysis fails', async () => {
      vi.mocked(AnalysisStream.upload).mockImplementation(() => frames([{ event: 'error', data: { message: 'The file is empty' } }]));
      renderLanding();
      fireEvent.change(screen.getByLabelText(/Upload a dataset/), { target: { files: [new File([''], 'x.csv')] } });
      expect(await screen.findByRole('alert')).toHaveTextContent('The file is empty');
      expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    });
  });
});
