import { api } from './client';

export interface ReviewComment {
  id: string;
  expenseId: string | null;
  expenseDescription: string | null;
  body: string;
  publishedAt: string | null;
  responseText: string | null;
  resolvedAt: string | null;
}

interface ArchivedDraftComment extends ReviewComment {
  reportId: string;
}

export type CommentResponse = { responseText: string } | { resolved: true };

export function listArchivedDraftComments(token: string) {
  return api<ArchivedDraftComment[]>('/reports/archived-draft-comments', {}, token);
}

export function saveDraftComment(
  token: string,
  reportId: string,
  input: { revision: number; body: string; expenseId?: string },
  commentId?: string,
) {
  const collection = `/reports/${reportId}/draft-comments`;
  return api<ReviewComment>(
    commentId ? `${collection}/${commentId}` : collection,
    {
      method: commentId ? 'PUT' : 'POST',
      body: JSON.stringify(input),
    },
    token,
  );
}

export function removeDraftComment(
  token: string,
  reportId: string,
  commentId: string,
  revision: number,
) {
  return api<{ id: string }>(
    `/reports/${reportId}/draft-comments/${commentId}`,
    {
      method: 'DELETE',
      body: JSON.stringify({ revision }),
    },
    token,
  );
}

export function respondToComment(
  token: string,
  reportId: string,
  commentId: string,
  response: CommentResponse,
) {
  return api<ReviewComment>(
    `/reports/${reportId}/comments/${commentId}/response`,
    {
      method: 'PUT',
      body: JSON.stringify(response),
    },
    token,
  );
}
