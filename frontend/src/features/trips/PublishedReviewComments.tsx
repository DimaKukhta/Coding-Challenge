import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { type ReportDetails } from '../../api/reports';
import {
  respondToComment,
  type CommentResponse,
  type ReviewComment,
} from '../../api/review-comments';
import { Button } from '../../ui/Button';
import { Feedback } from '../../ui/Feedback';
import { Field } from '../../ui/Field';
import workspace from './Workspace.module.css';
import styles from './ReviewComments.module.css';

function ReplyForm({
  comment,
  reportId,
  token,
}: {
  comment: ReviewComment;
  reportId: string;
  token: string;
}) {
  const [text, setText] = useState(comment.responseText ?? '');
  const client = useQueryClient();
  const reply = useMutation({
    mutationFn: (response: CommentResponse) =>
      respondToComment(token, reportId, comment.id, response),
    onSuccess: (saved) => setText(saved.responseText ?? ''),
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['report', reportId] }),
        client.invalidateQueries({ queryKey: ['report-history', reportId] }),
        client.invalidateQueries({ queryKey: ['trips'] }),
      ]);
    },
  });
  return (
    <form
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        if (!reply.isPending && text.trim()) reply.mutate({ responseText: text });
      }}
    >
      <Field label="Response">
        <textarea
          value={text}
          disabled={reply.isPending}
          onChange={(event) => setText(event.target.value)}
        />
      </Field>
      <div className={workspace.actions}>
        <Button type="submit" variant="secondary" disabled={reply.isPending || !text.trim()}>
          Save response
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={reply.isPending || comment.resolvedAt !== null}
          onClick={() => {
            if (!reply.isPending) reply.mutate({ resolved: true });
          }}
        >
          Mark resolved
        </Button>
      </div>
      {reply.isPending && <Feedback tone="status">Updating comment…</Feedback>}
      {reply.isError && <Feedback tone="error">{reply.error.message}</Feedback>}
    </form>
  );
}

export function PublishedReviewComments({
  report,
  token,
  editable,
}: {
  report: ReportDetails;
  token: string;
  editable: boolean;
}) {
  if (!report.comments.length) return null;
  return (
    <section className={workspace.panel} aria-label="Review comments">
      <h2>Review comments</h2>
      {editable && <p>{report.unresolvedCommentCount} unaddressed</p>}
      <ul className={styles.comments} role="list">
        {report.comments.map((comment) => (
          <li key={comment.id}>
            <strong>{comment.expenseDescription ?? 'Whole report'}</strong>
            {comment.expenseId &&
              !report.expenses.some(({ id }) => id === comment.expenseId) &&
              ' · Expense removed'}
            <p className={styles.message}>{comment.body}</p>
            {comment.responseText !== null && (
              <p className={styles.message}>Response · {comment.responseText}</p>
            )}
            {comment.resolvedAt !== null && <p>Resolved</p>}
            {comment.responseText === null && comment.resolvedAt === null && (
              <p>Awaiting response</p>
            )}
            {editable && <ReplyForm comment={comment} reportId={report.id} token={token} />}
          </li>
        ))}
      </ul>
    </section>
  );
}
