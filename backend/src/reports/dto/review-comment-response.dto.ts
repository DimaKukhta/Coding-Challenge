export interface ReviewCommentDto {
  id: string;
  expenseId: string | null;
  expenseDescription: string | null;
  body: string;
  publishedAt: string | null;
  responseText: string | null;
  resolvedAt: string | null;
}

export interface ArchivedDraftCommentDto extends ReviewCommentDto {
  reportId: string;
}
