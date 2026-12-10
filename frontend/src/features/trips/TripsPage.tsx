import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import type { Account } from '../../api/auth';
import { listReports } from '../../api/reports';
import { Button, ButtonLink } from '../../ui/Button';
import { Feedback } from '../../ui/Feedback';
import { Field } from '../../ui/Field';
import { ArchivedDraftComments } from './ArchivedDraftComments';
import { ReportStatus } from './ReportStatus';
import { tripDate } from './report-display';
import styles from './TripsPage.module.css';
import workspace from './Workspace.module.css';

export function TripsPage({ token, account }: { token: string; account: Account }) {
  const reports = useQuery({ queryKey: ['trips'], queryFn: () => listReports(token) });
  const [search, setSearch] = useSearchParams();
  const filter = search.get('assignment');
  const assignment = filter === 'mine' || filter === 'unassigned' ? filter : 'all';
  const review = account.role === 'accountant';
  const visible = reports.data?.filter((report) => {
    if (!review) return true;
    if (assignment === 'mine') return report.assigneeId === account.id;
    if (assignment === 'unassigned') return !report.assigneeId;
    return true;
  });
  const heading = review ? 'Review queue' : 'Your trips';
  return (
    <div className={workspace.stack}>
      <div className={styles.pageHeader}>
        <h1>{heading}</h1>
        {!review && <ButtonLink to="/trips/new">New trip</ButtonLink>}
      </div>
      <div className={styles.collection}>
        {review && (
          <div className={styles.toolbar}>
            <Field label="Assignment">
              <select
                value={assignment}
                onChange={(event) => {
                  const next = new URLSearchParams(search);
                  if (event.target.value === 'all') next.delete('assignment');
                  else next.set('assignment', event.target.value);
                  setSearch(next);
                }}
              >
                <option value="all">All reports</option>
                <option value="mine">Assigned to me</option>
                <option value="unassigned">Unassigned</option>
              </select>
            </Field>
          </div>
        )}
        {reports.isPending && (
          <div className={styles.empty}>
            <Feedback tone="status">Loading reports…</Feedback>
          </div>
        )}
        {reports.isError && (
          <div className={styles.empty}>
            <Feedback tone="error">{reports.error.message}</Feedback>
            <Button
              variant="secondary"
              pending={reports.isFetching}
              onClick={() => void reports.refetch()}
            >
              Try again
            </Button>
          </div>
        )}
        {visible?.length === 0 && !reports.isError && (
          <div className={styles.empty}>
            <h2>
              {review && assignment !== 'all'
                ? 'No reports match this assignment filter.'
                : 'No reports to show.'}
            </h2>
            <p className={workspace.muted}>
              {review
                ? assignment === 'all'
                  ? 'Submitted reports will appear here.'
                  : 'Choose another assignment to see more reports.'
                : 'Create a trip to start an expense report.'}
            </p>
          </div>
        )}
        {!!visible?.length && (
          <>
            <div className={styles.columnHeaders} aria-hidden="true">
              <span>Destination</span>
              <span>Trip dates</span>
              <span>Status</span>
              <span>{review ? 'Assigned accountant' : 'Review comments'}</span>
            </div>
            <ul className={styles.rows} role="list" aria-label={heading}>
              {visible.map((report) => (
                <li className={styles.row} key={report.id}>
                  <Link className={styles.destination} to={`/reports/${report.id}`}>
                    {report.destination || 'Untitled trip'} <span aria-hidden="true">↗</span>
                  </Link>
                  <span className={styles.cell}>
                    <span className={styles.mobileLabel}>Trip dates</span>
                    <span>
                      {tripDate(report.startDate)} – {tripDate(report.endDate)}
                    </span>
                  </span>
                  <span className={styles.cell}>
                    <span className={styles.mobileLabel}>Status</span>
                    <ReportStatus status={report.status} />
                  </span>
                  {(review || report.status === 'returned') && (
                    <span className={styles.cell}>
                      <span className={styles.mobileLabel}>
                        {review ? 'Assigned accountant' : 'Review comments'}
                      </span>
                      <span>
                        {review
                          ? (report.assigneeEmail ?? 'Unassigned')
                          : `${report.unresolvedCommentCount} unaddressed`}
                      </span>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      {review && <ArchivedDraftComments token={token} />}
    </div>
  );
}
