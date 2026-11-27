import React, { useState } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { ExportService } from '../../services/exportService';
import type { DataPreparationReport } from '../../types';
import { yourDataFacts } from './yourData';

const plural = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/**
 * The two tables behind the analysis, ready to take away. The analysed one is what every number in the app was computed on (load it into Power BI and the
 * DAX gives the same numbers); the cleaned one fills blanks and drops duplicates and is only used for statistics. The counts come from the audit trail.
 */
export const YourDataCard: React.FC<{ datasetId: string | null; datasetName: string | null; report: DataPreparationReport | undefined }> = ({ datasetId, datasetName, report }) => {
  const [busy, setBusy] = useState<'analysed' | 'cleaned' | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!datasetId) return null;
  const name = datasetName ?? 'dataset.csv';
  const facts = yourDataFacts(report);

  const run = async (which: 'analysed' | 'cleaned', download: () => Promise<void>) => {
    setBusy(which);
    setError(null);
    try {
      await download();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The download did not work.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-3" data-testid="your-data">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-2 rounded-xl border border-primary/30 bg-primary-muted/40 p-3">
          <p className="flex items-center gap-2 text-sm font-semibold text-fg">
            <FileSpreadsheet className="h-4 w-4 text-primary" aria-hidden="true" /> Analysed CSV
          </p>
          <p className="text-xs text-fg-muted">Your data as read: nothing filled in, no row dropped. The one to load into Power BI, so its numbers equal the ones here.</p>
          <Button isLoading={busy === 'analysed'} onClick={() => run('analysed', () => ExportService.exportAnalysedData(datasetId, name))} leftIcon={<Download className="h-4 w-4" />} aria-label="Download analysed CSV">
            Download
          </Button>
        </div>
        <div className="space-y-2 rounded-xl border border-border p-3">
          <p className="flex items-center gap-2 text-sm font-semibold text-fg">
            <FileSpreadsheet className="h-4 w-4 text-fg-muted" aria-hidden="true" /> Cleaned CSV
          </p>
          <p className="text-xs text-fg-muted">Blanks filled and duplicate rows removed. Used for statistics (trends, correlations), not for totals.</p>
          <Button variant="secondary" isLoading={busy === 'cleaned'} onClick={() => run('cleaned', () => ExportService.exportCleanedData(datasetId, name, 'csv'))} leftIcon={<Download className="h-4 w-4" />} aria-label="Download cleaned CSV">
            Download
          </Button>
        </div>
      </div>
      {facts && (
        <p className="text-[11px] text-fg-muted" data-testid="your-data-differences">
          {plural(facts.rowsRead, 'row', 'rows')} as read, {plural(facts.rowsCleaned, 'row', 'rows')} cleaned: the cleaned one drops {plural(facts.duplicatesKept, 'duplicate row', 'duplicate rows')}
          {facts.filledInCleaned > 0 ? ` and fills ${plural(facts.filledInCleaned, 'blank cell', 'blank cells')}` : ''}
          {facts.leftBlank > 0 ? `. ${plural(facts.leftBlank, 'cell', 'cells')} could not be read as numbers and stay blank in both` : ''}.
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
};
