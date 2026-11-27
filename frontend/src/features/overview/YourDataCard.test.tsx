import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DataPreparationReport } from '../../types';
import { ExportService } from '../../services/exportService';
import { YourDataCard } from './YourDataCard';

const report: DataPreparationReport = {
  dataset_name: 'sales.csv',
  original_rows: 52,
  cleaned_rows: 50,
  rows_removed: 2,
  total_actions_count: 2,
  summary_notes: [],
  audit_trail: [{ column_name: 'amount', action_type: 'IMPUTE_MISSING_MEDIAN', before_sample: '', after_sample: '', rows_affected: 7 }],
};

describe('YourDataCard', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('offers the analysed table for Power BI first, and says how the cleaned one differs, with counts', () => {
    render(<YourDataCard datasetId="abc" datasetName="sales.csv" report={report} />);

    expect(screen.getByRole('button', { name: /download analysed csv/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /download cleaned csv/i })).toBeInTheDocument();
    expect(screen.getByText(/the one to load into power bi/i)).toBeInTheDocument();
    expect(screen.getByTestId('your-data-differences')).toHaveTextContent('2 duplicate rows');
    expect(screen.getByTestId('your-data-differences')).toHaveTextContent('7 blank cells');
  });

  it('downloads the analysed table through the export service', async () => {
    const analysed = vi.spyOn(ExportService, 'exportAnalysedData').mockResolvedValue();
    render(<YourDataCard datasetId="abc" datasetName="sales.csv" report={report} />);

    await userEvent.click(screen.getByRole('button', { name: /download analysed csv/i }));

    expect(analysed).toHaveBeenCalledWith('abc', 'sales.csv');
  });

  it('downloads the cleaned table as csv', async () => {
    const cleaned = vi.spyOn(ExportService, 'exportCleanedData').mockResolvedValue();
    render(<YourDataCard datasetId="abc" datasetName="sales.csv" report={report} />);

    await userEvent.click(screen.getByRole('button', { name: /download cleaned csv/i }));

    expect(cleaned).toHaveBeenCalledWith('abc', 'sales.csv', 'csv');
  });

  it('says so, in words, when a download fails', async () => {
    vi.spyOn(ExportService, 'exportAnalysedData').mockRejectedValue(new Error('The server is busy'));
    render(<YourDataCard datasetId="abc" datasetName="sales.csv" report={report} />);

    await userEvent.click(screen.getByRole('button', { name: /download analysed csv/i }));

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('The server is busy'));
  });

  it('is not shown for an analysis that has no dataset id (nothing to download)', () => {
    const { container } = render(<YourDataCard datasetId={null} datasetName={null} report={report} />);

    expect(container).toBeEmptyDOMElement();
  });
});
