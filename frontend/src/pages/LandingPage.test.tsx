import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { LandingPage } from './LandingPage';
import { SITE_STATS } from '../data/siteStats';
import { PIPELINE_STAGES, GATE_STAGE_INDEX } from '../data/pipelineStages';
import { AnalysisService } from '../services/analysisService';
import { useAnalysisStore } from '../store/useAnalysisStore';

vi.mock('../services/analysisService', () => ({ AnalysisService: { analyzeCsv: vi.fn() } }));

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
    it('analyses it once, stores the result and goes to the workspace', async () => {
      vi.mocked(AnalysisService.analyzeCsv).mockResolvedValue({
        dataset_id: 'abc',
        dataset: { filename: 'shop.csv' },
        result: { dataset_profile: { dataset_name: 'shop.csv' } },
      } as never);
      renderLanding();
      const file = new File(['a,b\n1,2'], 'shop.csv', { type: 'text/csv' });
      fireEvent.change(screen.getByLabelText(/Upload a dataset/), { target: { files: [file] } });

      await waitFor(() => expect(AnalysisService.analyzeCsv).toHaveBeenCalledTimes(1));
      expect(AnalysisService.analyzeCsv).toHaveBeenCalledWith(file);
      expect(await screen.findByText(/Running the PowerPilot pipeline/)).toBeInTheDocument();
      expect(screen.getByText(/timer, not on live progress/)).toBeInTheDocument();
      await waitFor(() => expect(screen.getByText('workspace page')).toBeInTheDocument(), { timeout: 3000 });
      expect(useAnalysisStore.getState().datasetId).toBe('abc');
    });

    it('shows the error and stays on the page when the analysis fails', async () => {
      vi.mocked(AnalysisService.analyzeCsv).mockRejectedValue(new Error('The file is empty'));
      renderLanding();
      fireEvent.change(screen.getByLabelText(/Upload a dataset/), { target: { files: [new File([''], 'x.csv')] } });
      expect(await screen.findByRole('alert')).toHaveTextContent('The file is empty');
      expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    });
  });
});
