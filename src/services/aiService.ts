import type { IssueCategoryId } from '../types';

export interface CategorySuggestionResult {
  suggestedCategory: IssueCategoryId;
  confidence: 'low' | 'medium' | 'high';
  rationaleEn: string;
  rationaleAr: string;
  advisoryOnly: true;
}

export interface IssueSummaryResult {
  summaryEn: string;
  summaryAr: string;
  advisoryOnly: true;
}

export interface DistrictTrendsResult {
  notesEn: string;
  notesAr: string;
  advisoryOnly: true;
}

async function postJson<T>(url: string, body: Record<string, unknown>): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const payload = (await response.json().catch(() => ({}))) as { error?: string } & T;
  if (!response.ok) {
    throw new Error(payload.error || `AI advisory request failed (${response.status})`);
  }
  return payload;
}

/** Advisory-only category suggestion via server proxy (never overrides user selection). */
export async function requestCategorySuggestion(input: {
  title: string;
  description: string;
}): Promise<CategorySuggestionResult> {
  return postJson<CategorySuggestionResult>('/api/ai/suggest-category', input);
}

/** Advisory-only concise AR/EN summary for a multi-report linked issue via server proxy. */
export async function requestIssueSummary(input: {
  issueCode: string;
  category: IssueCategoryId;
  district: string;
  reportCount: number;
  reports: Array<{ title: string; description: string }>;
}): Promise<IssueSummaryResult> {
  return postJson<IssueSummaryResult>('/api/ai/summarize-issue', input);
}

/** Advisory-only district trend notes from aggregated non-PII analytics via server proxy. */
export async function requestDistrictTrendNotes(input: {
  districtStats: Array<{ district: string; reports: number; issues: number }>;
  topCategories: Array<{ category: string; reports: number; avgHours: number }>;
  isDemoData: boolean;
}): Promise<DistrictTrendsResult> {
  return postJson<DistrictTrendsResult>('/api/ai/district-trends', input);
}
