import { apiClient } from '../api/apiClient';
import { API_ENDPOINTS } from '../api/endpoints';
import type { KpiRowsPage, ExplainCard, ExplainLanguage, FixResponse, SpotCheckAnswer, SpotCheckResponse } from '../types';

/** What the server calls a KPI inside one dataset: a slug of its name (the same one its Power BI id is made from). */
export const kpiKey = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export class KpiExplainService {
  /** The explanation card, built from the KPI's recorded decision trace. */
  public static async explain(datasetId: string, kpiName: string, lang: ExplainLanguage = 'en'): Promise<ExplainCard> {
    const response = await apiClient.get<{ card: ExplainCard }>(API_ENDPOINTS.DATASETS.KPI_EXPLAIN(datasetId, kpiKey(kpiName)), {
      params: { lang },
    });
    return response.data.card;
  }

  /** A page of the owner's own rows that went into the KPI. */
  public static async rows(datasetId: string, kpiName: string, offset = 0, limit = 25): Promise<KpiRowsPage> {
    const response = await apiClient.get<KpiRowsPage>(API_ENDPOINTS.DATASETS.KPI_ROWS(datasetId, kpiKey(kpiName)), { params: { offset, limit } });
    return response.data;
  }

  /** The owner's verdict on the check-it-yourself fact. On "no" the server lists the columns each role could use instead. */
  public static async spotCheck(datasetId: string, kpiName: string, answer: SpotCheckAnswer): Promise<SpotCheckResponse> {
    const response = await apiClient.post<SpotCheckResponse>(API_ENDPOINTS.DATASETS.KPI_SPOT_CHECK(datasetId, kpiKey(kpiName)), { answer });
    return response.data;
  }

  /**
   * Rebuild a KPI with the owner's column. Applied only if it still calculates and makes sense; a choice that does not
   * make sense comes back with the reason in plain words and is applied only with `force`.
   */
  public static async fix(datasetId: string, kpiName: string, role: string, column: string, force = false): Promise<FixResponse> {
    const response = await apiClient.post<FixResponse>(API_ENDPOINTS.DATASETS.KPI_FIX(datasetId, kpiKey(kpiName)), { role, column, force });
    return response.data;
  }
}
