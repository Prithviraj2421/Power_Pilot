import type { DataPreparationReport } from '../../types';

export interface YourDataFacts {
  /** Rows in the analysed table: the file as read, nothing dropped. */
  rowsRead: number;
  /** Rows in the cleaned table: duplicates removed. */
  rowsCleaned: number;
  /** Duplicate rows the analysed table keeps (and the cleaned one drops). */
  duplicatesKept: number;
  /** Cells that could not be read as numbers and are left blank in the analysed table. */
  leftBlank: number;
  /** Blank cells the cleaned table fills in (the analysed table leaves them blank). */
  filledInCleaned: number;
}

/** What differs between the two downloads, counted from the preparation report's own audit trail. */
export function yourDataFacts(report: DataPreparationReport | undefined): YourDataFacts | null {
  if (!report) return null;
  const sum = (match: (action: string) => boolean) => report.audit_trail.filter((e) => match(e.action_type)).reduce((total, e) => total + e.rows_affected, 0);
  return {
    rowsRead: report.original_rows,
    rowsCleaned: report.cleaned_rows,
    duplicatesKept: report.rows_removed,
    leftBlank: sum((a) => a === 'LEFT_BLANK_UNREADABLE'),
    filledInCleaned: sum((a) => a.startsWith('IMPUTE_MISSING')),
  };
}
