import { api, apiBlob } from './client';
import type { ReviewComment } from './review-comments';

export const currencies = ['GBP', 'BYN', 'EUR', 'USD'] as const;
type Currency = (typeof currencies)[number];

export interface TripInput {
  destination: string;
  startDate: string;
  endDate: string;
  notes: string;
}

export interface ExpenseInput {
  paidOn: string;
  description: string;
  amount: string;
  currency: Currency;
}

export interface Report {
  id: string;
  destination: string | null;
  startDate: string | null;
  endDate: string | null;
  notes: string | null;
  status: 'draft' | 'submitted' | 'returned' | 'approved';
  revision: number;
}

interface ReportListItem extends Report {
  assigneeId: string | null;
  assigneeEmail: string | null;
  unresolvedCommentCount: number;
}

export interface ReportDetails extends ReportListItem {
  ownerId: string;
  totalPence: string | null;
  expenses: Expense[];
  comments: ReviewComment[];
  draftComments: ReviewComment[];
}

export interface ReportHistoryEvent {
  id: string;
  eventType: string;
  recordedAt: string;
  actorEmail: string;
  beforeValues: Record<string, unknown> | null;
  afterValues: Record<string, unknown> | null;
  approvedTotalPence: string | null;
}

export interface Expense extends ExpenseInput {
  id: string;
  outsideTrip: boolean | null;
  rate: string | null;
  requestedDate: string | null;
  rateDate: string | null;
  pendingReason: 'unavailable' | 'missing' | null;
  pence: string | null;
  receipts: Receipt[];
}

export interface Receipt {
  id: string;
  originalName: string;
  mediaType: 'image/jpeg' | 'image/png' | 'application/pdf';
  sizeBytes: number;
}

interface ReportOptions {
  currencies: Currency[];
  today: string;
}

export function listReports(token: string) {
  return api<ReportListItem[]>('/reports', {}, token);
}

export function getReport(token: string, id: string) {
  return api<ReportDetails>(`/reports/${id}`, {}, token);
}

export function getReportHistory(token: string, id: string) {
  return api<ReportHistoryEvent[]>(`/reports/${id}/history`, {}, token);
}

export function getReportOptions(token: string) {
  return api<ReportOptions>('/reports/options', {}, token);
}

export function createReport(token: string, input: TripInput) {
  return api<Report>('/reports', { method: 'POST', body: JSON.stringify(input) }, token);
}

export function updateReport(token: string, id: string, input: TripInput) {
  return api<Report>(`/reports/${id}`, { method: 'PUT', body: JSON.stringify(input) }, token);
}

export function addExpense(token: string, reportId: string, input: ExpenseInput) {
  return api<{ id: string }>(
    `/reports/${reportId}/expenses`,
    { method: 'POST', body: JSON.stringify(input) },
    token,
  );
}

export function updateExpense(
  token: string,
  reportId: string,
  expenseId: string,
  input: ExpenseInput,
) {
  return api<{ id: string }>(
    `/reports/${reportId}/expenses/${expenseId}`,
    { method: 'PUT', body: JSON.stringify(input) },
    token,
  );
}

export function removeExpense(token: string, reportId: string, expenseId: string) {
  return api<{ id: string }>(
    `/reports/${reportId}/expenses/${expenseId}`,
    { method: 'DELETE' },
    token,
  );
}

function receiptPath(reportId: string, expenseId: string, receiptId?: string) {
  const collection = `/reports/${reportId}/expenses/${expenseId}/receipts`;
  return receiptId ? `${collection}/${receiptId}` : collection;
}

export function uploadReceipt(
  token: string,
  reportId: string,
  expenseId: string,
  file: Blob,
  originalName: string,
  receiptId?: string,
) {
  const body = new FormData();
  body.append('file', file, originalName);
  return api<Receipt>(
    receiptPath(reportId, expenseId, receiptId),
    { method: receiptId ? 'PUT' : 'POST', body },
    token,
  );
}

export function downloadReceipt(
  token: string,
  reportId: string,
  expenseId: string,
  receiptId: string,
) {
  return apiBlob(receiptPath(reportId, expenseId, receiptId), token);
}

export function removeReceipt(
  token: string,
  reportId: string,
  expenseId: string,
  receiptId: string,
) {
  return api<{ id: string }>(
    receiptPath(reportId, expenseId, receiptId),
    { method: 'DELETE' },
    token,
  );
}

export function retryRates(token: string, id: string) {
  return api<{ pending: boolean }>(`/reports/${id}/retry-rates`, { method: 'POST' }, token);
}

export function submitReport(token: string, id: string) {
  return api<Report>(`/reports/${id}/submit`, { method: 'POST' }, token);
}

export type ReviewAction = 'claim' | 'release' | 'withdraw' | 'approve' | 'return';

export function reviewReport(
  token: string,
  id: string,
  action: ReviewAction,
  revision: number,
  reason?: string,
) {
  return api<Report>(
    `/reports/${id}/${action}`,
    {
      method: 'POST',
      body: JSON.stringify({ revision, ...(reason === undefined ? {} : { reason }) }),
    },
    token,
  );
}
