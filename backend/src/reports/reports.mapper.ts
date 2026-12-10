import type { ArchivedDraftCommentDto, ReviewCommentDto } from './dto/review-comment-response.dto';
import type { ReviewCommentEntity } from './entity/review-comment.entity';
import type {
  ExpenseResponseDto,
  ReportDetailDto,
  ReportHistoryEventDto,
  ReportListItemDto,
  ReportResponseDto,
} from './dto/report-response.dto';
import type { ExpenseRow, ReportDetailRow, ReportListRow, ReportRow } from './report-records';
import type { ReceiptResponseDto } from './dto/receipt-response.dto';
import type { ReportEventEntity } from './entity/report-event.entity';

export function reportResponse(row: ReportRow): ReportResponseDto {
  const { id, destination, startDate, endDate, notes, status, revision } = row;
  return { id, destination, startDate, endDate, notes, status, revision };
}

export function reportListItem(row: ReportListRow): ReportListItemDto {
  return {
    ...reportResponse(row),
    assigneeId: row.assigneeId,
    assigneeEmail: row.assigneeEmail,
    unresolvedCommentCount: row.unresolvedCommentCount,
  };
}

function expenseResponse(row: ExpenseRow): ExpenseResponseDto {
  const {
    id,
    paidOn,
    description,
    amount,
    currency,
    rate,
    rateDate,
    requestedDate,
    pendingReason,
    pence,
    outsideTrip,
  } = row;
  return {
    id,
    paidOn,
    description,
    amount,
    currency,
    rate,
    rateDate,
    requestedDate,
    pendingReason,
    pence,
    outsideTrip,
    receipts: row.receipts.map(receiptResponse),
  };
}

export function receiptResponse({
  id,
  originalName,
  mediaType,
  sizeBytes,
}: ReceiptResponseDto): ReceiptResponseDto {
  return { id, originalName, mediaType, sizeBytes };
}

export function reviewComment({
  id,
  expenseId,
  expenseDescription,
  body,
  publishedAt,
  responseText,
  resolvedAt,
}: ReviewCommentEntity): ReviewCommentDto {
  return {
    id,
    expenseId,
    expenseDescription,
    body,
    responseText,
    publishedAt: publishedAt?.toISOString() ?? null,
    resolvedAt: resolvedAt?.toISOString() ?? null,
  };
}

export function archivedDraftComment(row: ReviewCommentEntity): ArchivedDraftCommentDto {
  return { ...reviewComment(row), reportId: row.reportId };
}

export function reportDetail(row: ReportDetailRow): ReportDetailDto {
  return {
    ...reportListItem(row),
    ownerId: row.ownerId,
    expenses: row.expenses.map(expenseResponse),
    totalPence: row.totalPence,
    comments: row.comments.map(reviewComment),
    draftComments: row.draftComments.map(reviewComment),
  };
}

export function reportHistoryEvent(
  event: ReportEventEntity & { actorEmail: string },
): ReportHistoryEventDto {
  return {
    id: event.id,
    eventType: event.eventType,
    recordedAt: event.recordedAt.toISOString(),
    actorEmail: event.actorEmail,
    beforeValues: event.beforeValues,
    afterValues: event.afterValues,
    approvedTotalPence: event.approvedTotalPence,
  };
}
