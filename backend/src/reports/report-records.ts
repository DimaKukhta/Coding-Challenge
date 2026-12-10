import type { Currency, PendingRateReason } from './exchange-rates';
import type { ReviewCommentEntity } from './entity/review-comment.entity';
import type { ReceiptResponseDto } from './dto/receipt-response.dto';

export interface ReportRow {
  id: string;
  destination: string | null;
  startDate: string | null;
  endDate: string | null;
  notes: string | null;
  status: 'draft' | 'returned' | 'submitted' | 'approved';
  revision: number;
}

export interface ReportListRow extends ReportRow {
  assigneeId: string | null;
  assigneeEmail: string | null;
  unresolvedCommentCount: number;
}

export interface ExpenseRow {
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

export interface ReportDetailRow extends ReportListRow {
  ownerId: string;
  expenses: ExpenseRow[];
  totalPence: string | null;
  comments: ReviewCommentEntity[];
  draftComments: ReviewCommentEntity[];
}
