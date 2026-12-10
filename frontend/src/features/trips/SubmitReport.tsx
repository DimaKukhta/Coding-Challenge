import { useMutation, useQueryClient } from '@tanstack/react-query';
import { submitReport } from '../../api/reports';
import { Button } from '../../ui/Button';
import { Feedback } from '../../ui/Feedback';
import styles from './ReportForm.module.css';
import workspace from './Workspace.module.css';

export function SubmitReport({ token, id }: { token: string; id: string }) {
  const client = useQueryClient();
  const submit = useMutation({
    mutationFn: () => submitReport(token, id),
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['report', id] }),
        client.invalidateQueries({ queryKey: ['report-history', id] }),
        client.invalidateQueries({ queryKey: ['trips'] }),
      ]);
    },
  });
  return (
    <section className={`${workspace.panel} ${styles.submit}`} aria-labelledby="submission">
      <h2 id="submission">Submission</h2>
      <p className={workspace.muted}>Send your report to accounting for review.</p>
      <div className={workspace.actions}>
        <Button
          pending={submit.isPending}
          onClick={() => {
            if (!submit.isPending) submit.mutate();
          }}
        >
          {submit.isPending ? 'Submitting report…' : 'Submit report'}
        </Button>
      </div>
      {submit.isError && <Feedback tone="error">{submit.error.message}</Feedback>}
    </section>
  );
}
