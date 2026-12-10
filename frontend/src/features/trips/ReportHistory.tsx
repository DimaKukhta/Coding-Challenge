import { useQuery } from '@tanstack/react-query';
import { getReportHistory } from '../../api/reports';
import { Feedback } from '../../ui/Feedback';
import { pounds } from './report-display';
import workspace from './Workspace.module.css';
import styles from './ReportHistory.module.css';

function values(value: Record<string, unknown> | null) {
  return value === null ? '—' : JSON.stringify(value, null, 2);
}

export function ReportHistory({ id, token }: { id: string; token: string }) {
  const history = useQuery({
    queryKey: ['report-history', id],
    queryFn: () => getReportHistory(token, id),
  });

  if (history.isPending) return <Feedback tone="status">Loading report history…</Feedback>;
  if (history.isError) return <Feedback tone="error">Report history could not be loaded.</Feedback>;
  if (history.data.length === 0) return null;

  return (
    <section aria-label="Report history" className={`${workspace.panel} ${styles.history}`}>
      <h2>History</h2>
      <ol>
        {history.data.map((event) => (
          <li key={event.id}>
            <p>
              <time dateTime={event.recordedAt}>
                {new Date(event.recordedAt).toLocaleString('en-GB')}
              </time>
              {' · '}
              {event.eventType.replaceAll('_', ' ')} · {event.actorEmail}
            </p>
            {event.approvedTotalPence !== null && (
              <p>Approved total: {pounds(event.approvedTotalPence)}</p>
            )}
            <dl>
              <dt>Before</dt>
              <dd>
                <pre>{values(event.beforeValues)}</pre>
              </dd>
              <dt>After</dt>
              <dd>
                <pre>{values(event.afterValues)}</pre>
              </dd>
            </dl>
          </li>
        ))}
      </ol>
    </section>
  );
}
