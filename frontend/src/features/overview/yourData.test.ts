import { describe, expect, it } from 'vitest';
import type { DataPreparationReport } from '../../types';
import { yourDataFacts } from './yourData';

const report: DataPreparationReport = {
  dataset_name: 'sales.csv',
  original_rows: 52,
  cleaned_rows: 50,
  rows_removed: 2,
  total_actions_count: 4,
  summary_notes: [],
  audit_trail: [
    { column_name: 'amount', action_type: 'PARSE_COMMAS_TO_NUMERIC', before_sample: '', after_sample: '', rows_affected: 40 },
    { column_name: 'amount', action_type: 'LEFT_BLANK_UNREADABLE', before_sample: '', after_sample: '', rows_affected: 3 },
    { column_name: 'amount', action_type: 'IMPUTE_MISSING_MEDIAN', before_sample: '', after_sample: '', rows_affected: 7 },
    { column_name: 'region', action_type: 'IMPUTE_MISSING_MODE', before_sample: '', after_sample: '', rows_affected: 2 },
  ],
};

describe('yourDataFacts', () => {
  it('counts what the two downloads differ by from the audit trail, not from a guess', () => {
    expect(yourDataFacts(report)).toEqual({ rowsRead: 52, rowsCleaned: 50, duplicatesKept: 2, leftBlank: 3, filledInCleaned: 9 });
  });

  it('has nothing to say without a preparation report', () => {
    expect(yourDataFacts(undefined)).toBeNull();
  });
});
