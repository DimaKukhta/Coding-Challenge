import { useQuery } from '@tanstack/react-query';
import { listArchivedDraftComments } from '../../api/review-comments';
import { Feedback } from '../../ui/Feedback';
import workspace from './Workspace.module.css';
import styles from './ReviewComments.module.css';

export function ArchivedDraftComments({ token }: { token: string }) {
  const drafts = useQuery({
    queryKey: ['archived-draft-comments'],
    queryFn: () => listArchivedDraftComments(token),
  });
  if (drafts.isError) return <Feedback tone="error">{drafts.error.message}</Feedback>;
  if (!drafts.data?.length) return null;
  return (
    <details className={`${workspace.panel} ${styles.archive}`}>
      <summary>Draft comments from closed reviews</summary>
      <ul className={styles.comments} role="list">
        {drafts.data.map((comment) => (
          <li key={comment.id}>
            <strong>{comment.expenseDescription ?? 'Whole report'}</strong>
            <p className={styles.message}>{comment.body}</p>
            <small>Report {comment.reportId}</small>
          </li>
        ))}
      </ul>
    </details>
  );
}
