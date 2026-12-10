import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import type { Account } from '../../api/auth';
import { getReport, type ReviewAction } from '../../api/reports';
import { Button } from '../../ui/Button';
import { Feedback } from '../../ui/Feedback';
import { Field } from '../../ui/Field';
import { DraftReviewComments } from './DraftReviewComments';
import { PublishedReviewComments } from './PublishedReviewComments';
import { Expenses } from './Expenses';
import { useReviewReport } from './useReviewReport';
import { SubmitReport } from './SubmitReport';
import { TripForm } from './TripForm';
import { ReportHistory } from './ReportHistory';
import { ReportStatus } from './ReportStatus';
import { pounds, tripDate } from './report-display';
import styles from './ReportForm.module.css';
import workspace from './Workspace.module.css';

export function ReportPage({
  id,
  token,
  account,
  onReturned,
}: {
  id: string;
  token: string;
  account: Account;
  onReturned: () => void;
}) {
  const report = useQuery({ queryKey: ['report', id], queryFn: () => getReport(token, id) });
  const review = useReviewReport(token, id);
  const [returnReason, setReturnReason] = useState('');
  if (report.isPending) return <Feedback tone="status">Loading report…</Feedback>;
  if (report.isError)
    return (
      <Feedback tone="error">
        {review.error?.message ?? 'This report could not be opened.'}
      </Feedback>
    );
  const data = report.data;
  const owner = account.role === 'employee' && account.id === data.ownerId;
  const editable = owner && (data.status === 'draft' || data.status === 'returned');
  const submitted = data.status === 'submitted';
  const approved = data.status === 'approved';
  const accountant = account.role === 'accountant';

  function decide(action: ReviewAction, reason?: string) {
    if (!review.isPending)
      review.mutate(
        { action, revision: data.revision, reason },
        action === 'return' ? { onSuccess: onReturned } : undefined,
      );
  }

  return (
    <article className={workspace.stack}>
      <Link className={styles.back} to="/">
        ‹ {accountant ? 'Review queue' : 'Your trips'}
      </Link>
      <section aria-label="Report summary" className={`${workspace.panel} ${styles.summary}`}>
        <div className={styles.title}>
          <h1>{data.destination || 'Trip report'}</h1>
          <ReportStatus status={data.status} />
        </div>
        <dl className={styles.facts}>
          <div>
            <dt>Start date</dt>
            <dd>{tripDate(data.startDate)}</dd>
          </div>
          <div>
            <dt>End date</dt>
            <dd>{tripDate(data.endDate)}</dd>
          </div>
          {accountant && (
            <div>
              <dt>Assigned accountant</dt>
              <dd>{data.assigneeEmail ?? 'Unassigned'}</dd>
            </div>
          )}
        </dl>
        <div className={styles.total}>
          <span>Total in GBP</span>
          <strong>{data.totalPence === null ? 'Pending' : pounds(data.totalPence)}</strong>
        </div>
      </section>
      {((submitted && (accountant || owner)) || (approved && accountant)) && (
        <section className={workspace.panel} aria-labelledby="report-actions">
          <h2 id="report-actions">{accountant ? 'Review actions' : 'Submission'}</h2>
          {submitted && accountant && (
            <div className={workspace.actions}>
              <Button disabled={review.isPending} onClick={() => decide('approve')}>
                Approve report
              </Button>
              {!data.assigneeId && (
                <Button
                  variant="secondary"
                  disabled={review.isPending}
                  onClick={() => decide('claim')}
                >
                  Claim report
                </Button>
              )}
              {data.assigneeId === account.id && (
                <Button
                  variant="secondary"
                  disabled={review.isPending}
                  onClick={() => decide('release')}
                >
                  Release report
                </Button>
              )}
            </div>
          )}
          {submitted && owner && (
            <div className={workspace.actions}>
              <Button
                variant="secondary"
                disabled={review.isPending}
                onClick={() => decide('withdraw')}
              >
                Withdraw report
              </Button>
            </div>
          )}
          {approved && accountant && (
            <form
              className={styles.fields}
              onSubmit={(event) => {
                event.preventDefault();
                const reason = returnReason.trim();
                if (reason) decide('return', reason);
              }}
            >
              <Field label="Reason for returning this approved report">
                <textarea
                  required
                  value={returnReason}
                  disabled={review.isPending}
                  onChange={(event) => setReturnReason(event.target.value)}
                />
              </Field>
              <Button
                type="submit"
                variant="destructive"
                disabled={review.isPending || !returnReason.trim()}
              >
                Return approved report
              </Button>
            </form>
          )}
          {review.isPending && review.variables.action !== 'return' && (
            <Feedback tone="status">Updating report…</Feedback>
          )}
          {review.isPending && approved && <Feedback tone="status">Returning report…</Feedback>}
          {review.isError && (approved || review.variables?.action !== 'return') && (
            <Feedback tone="error">{review.error.message}</Feedback>
          )}
        </section>
      )}
      <section className={workspace.panel} aria-labelledby="trip-details">
        <h2 id="trip-details">Trip details</h2>
        {editable ? (
          <TripForm key={data.id} token={token} report={data} />
        ) : (
          <div>
            <h3>Notes</h3>
            <p className={styles.notes}>{data.notes || 'No trip notes.'}</p>
          </div>
        )}
      </section>
      <Expenses report={data} token={token} editable={editable} />
      <PublishedReviewComments report={data} token={token} editable={editable} />
      {submitted && accountant && (
        <DraftReviewComments
          report={data}
          token={token}
          reviewPending={review.isPending}
          returning={review.isPending && review.variables.action === 'return'}
          returnError={review.variables?.action === 'return' ? review.error?.message : undefined}
          onReturn={() => decide('return')}
        />
      )}
      {editable && <SubmitReport token={token} id={data.id} />}
      <ReportHistory id={id} token={token} />
    </article>
  );
}
