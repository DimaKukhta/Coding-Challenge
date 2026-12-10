import type { ReviewCommentDto } from './review-comment-response.dto';
import type { Currency, PendingRateReason } from '../exchange-rates';
import type { ReceiptResponseDto } from './receipt-response.dto';

export interface ReportResponseDto {
  id: string;
  destination: string | null;
  startDate: string | null;
  endDate: string | null;
  notes: string | null;
  status: 'draft' | 'returned' | 'submitted' | 'approved';
  revision: number;
}

export interface ReportListItemDto extends ReportResponseDto {
  assigneeId: string | null;
  assigneeEmail: string | null;
  unresolvedCommentCount: number;
}

export interface ExpenseResponseDto {
  id: string;
  paidOn: string;
  description: string;
  amount: string;
  currency: Currency;
  rate: string | null;
  rateDate: string | null;
  requestedDate: string | null;
  pendingReason: PendingRateReason | null;
  pence: string | null;
  outsideTrip: boolean | null;
  receipts: ReceiptResponseDto[];
}

export interface ReportDetailDto extends ReportListItemDto {
  ownerId: string;
  expenses: ExpenseResponseDto[];
  totalPence: string | null;
  comments: ReviewCommentDto[];
  draftComments: ReviewCommentDto[];
}

export interface ReportHistoryEventDto {
  id: string;
  eventType: string;
  recordedAt: string;
  actorEmail: string;
  beforeValues: Record<string, unknown> | null;
  afterValues: Record<string, unknown> | null;
  approvedTotalPence: string | null;
}
