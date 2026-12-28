import { apiFetch } from '../client';
import type { CreditOut, Page, PaymentOut, UsageRecordOut, UsageSummaryTyped } from '../types';

export const usageApi = {
  me(days = 30) {
    return apiFetch<UsageSummaryTyped>('/usage/me', { query: { days } });
  },
  credit() {
    return apiFetch<CreditOut>('/usage/credit', { timeoutMs: 5_000, suppressGlobalError: true });
  },
  /** A server from before this list existed answers 404. */
  payments() {
    return apiFetch<PaymentOut[]>('/billing/payments', { suppressGlobalError: true });
  },
  history(params?: {
    since?: string;
    until?: string;
    sessionId?: string;
    limit?: number;
    offset?: number;
  }) {
    return apiFetch<Page<UsageRecordOut>>('/usage/history', {
      query: {
        since: params?.since,
        until: params?.until,
        session_id: params?.sessionId,
        limit: params?.limit ?? 50,
        offset: params?.offset ?? 0,
      },
    });
  },
};
