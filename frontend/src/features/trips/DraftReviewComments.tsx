import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { type ReportDetails } from '../../api/reports';
import { removeDraftComment, saveDraftComment } from '../../api/review-comments';
import { Button } from '../../ui/Button';
import { Feedback } from '../../ui/Feedback';
import { Field } from '../../ui/Field';
import workspace from './Workspace.module.css';
import styles from './ReviewComments.module.css';

type DraftChange = { remove: string } | { body: string; commentId?: string; expenseId?: string };

export function DraftReviewComments({
  report,
  token,
  reviewPending,
  returning,
  returnError,
  onReturn,
}: {
  report: ReportDetails;
  token: string;
  reviewPending: boolean;
  returning: boolean;
  returnError?: string;
  onReturn: () => void;
}) {
  const [editing, setEditing] = useState<string>();
  const [body, setBody] = useState('');
  const [expenseId, setExpenseId] = useState('');
  const client = useQueryClient();
  const draft = useMutation({
    mutationFn: (change: DraftChange) => {
      if ('remove' in change)
        return removeDraftComment(token, report.id, change.remove, report.revision);
      const { body, expenseId, commentId } = change;
      return saveDraftComment(
        token,
        report.id,
        { revision: report.revision, body, expenseId },
        commentId,
      );
    },
    onSuccess: (_, change) => {
      if (!('remove' in change) || change.remove === editing) {
        setEditing(undefined);
        setBody('');
        setExpenseId('');
      }
    },
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['report', report.id] }),
        client.invalidateQueries({ queryKey: ['trips'] }),
        client.invalidateQueries({ queryKey: ['archived-draft-comments'] }),
      ]);
    },
  });
  const pending = draft.isPending || reviewPending;
  return (
    <section className={workspace.panel} aria-label="Draft review comments">
      <h2>Draft review comments</h2>
      {report.draftComments.length > 0 && (
        <ul className={styles.comments} role="list">
          {report.draftComments.map((comment) => (
            <li key={comment.id}>
              <strong>{comment.expenseDescription ?? 'Whole report'}</strong>
              <p className={styles.message}>{comment.body}</p>
              <div className={workspace.actions}>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={pending}
                  onClick={() => {
                    setEditing(comment.id);
                    setBody(comment.body);
                  }}
                >
                  Edit draft comment
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={pending}
                  onClick={() => {
                    if (!pending) draft.mutate({ remove: comment.id });
                  }}
                >
                  Delete draft comment
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          if (!pending && body.trim())
            draft.mutate(
              editing ? { body, commentId: editing } : { body, expenseId: expenseId || undefined },
            );
        }}
      >
        {!editing && report.expenses.length > 0 && (
          <Field label="Comment on">
            <select
              value={expenseId}
              disabled={pending}
              onChange={(event) => setExpenseId(event.target.value)}
            >
              <option value="">Whole report</option>
              {report.expenses.map((expense) => (
                <option key={expense.id} value={expense.id}>
                  {expense.description} · {expense.paidOn} · {expense.amount} {expense.currency}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label={editing ? 'Edit comment' : 'New comment'}>
          <textarea
            required
            value={body}
            disabled={pending}
            onChange={(event) => setBody(event.target.value)}
          />
        </Field>
        <div className={workspace.actions}>
          <Button type="submit" variant="secondary" disabled={pending || !body.trim()}>
            {editing ? 'Save changes' : 'Save draft comment'}
          </Button>
          {editing && (
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={() => {
                setEditing(undefined);
                setBody('');
              }}
            >
              Cancel edit
            </Button>
          )}
        </div>
      </form>
      {draft.isPending && <Feedback tone="status">Updating draft comments…</Feedback>}
      {draft.isError && <Feedback tone="error">{draft.error.message}</Feedback>}
      <div className={workspace.actions}>
        <Button
          type="button"
          variant="destructive"
          pending={returning}
          disabled={pending || !!body.trim()}
          onClick={onReturn}
        >
          {returning
            ? 'Returning report…'
            : `Return report${
                report.draftComments.length > 0
                  ? ` and publish ${report.draftComments.length} ${report.draftComments.length === 1 ? 'comment' : 'comments'}`
                  : ''
              }`}
        </Button>
      </div>
      {returnError && <Feedback tone="error">{returnError}</Feedback>}
    </section>
  );
}
