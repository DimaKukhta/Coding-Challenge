import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { removeExpense, retryRates, type ReportDetails } from '../../api/reports';
import { Button } from '../../ui/Button';
import { Feedback } from '../../ui/Feedback';
import { ExpenseForm } from './ExpenseForm';
import { ExpenseReceipts } from './ExpenseReceipts';
import { pounds, tripDate } from './report-display';
import styles from './Expenses.module.css';
import workspace from './Workspace.module.css';

export function Expenses({
  report,
  token,
  editable,
}: {
  report: ReportDetails;
  token: string;
  editable: boolean;
}) {
  const client = useQueryClient();
  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ['report', report.id] }),
      client.invalidateQueries({ queryKey: ['report-history', report.id] }),
    ]);
  const remove = useMutation({
    mutationFn: (expenseId: string) => removeExpense(token, report.id, expenseId),
    onSuccess: refresh,
  });
  const retry = useMutation({
    mutationFn: () => retryRates(token, report.id),
    onSuccess: refresh,
  });
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <section className={workspace.panel} aria-labelledby="expenses">
      <h2 id="expenses">Expenses</h2>
      {report.expenses.length === 0 && <p className={workspace.muted}>No expenses.</p>}
      {report.expenses.length > 0 && (
        <ul className={styles.list} role="list">
          {report.expenses.map((expense) => (
            <li className={styles.expense} key={expense.id}>
              <div className={styles.expenseHeader}>
                <div>
                  <h3>{expense.description}</h3>
                  <p className={workspace.muted}>{tripDate(expense.paidOn)}</p>
                </div>
                <div className={styles.amount}>
                  <strong>
                    {expense.amount} {expense.currency}
                  </strong>
                  {expense.rate !== null && expense.pence !== null && (
                    <p className={workspace.muted}>
                      × {expense.rate} = {pounds(expense.pence)}
                    </p>
                  )}
                </div>
              </div>
              {expense.outsideTrip && (
                <p className={styles.note}>Payment date is outside the trip dates.</p>
              )}
              {expense.pence === null && (
                <p className={styles.note}>
                  {expense.pendingReason === 'missing'
                    ? 'No exchange rate is available for this date.'
                    : 'Exchange rate service is temporarily unavailable.'}
                </p>
              )}
              <ExpenseReceipts
                expense={expense}
                reportId={report.id}
                token={token}
                editable={editable}
              />
              {editable && (
                <div className={workspace.actions}>
                  <Button
                    variant="secondary"
                    onClick={() => setEditing(editing === expense.id ? null : expense.id)}
                  >
                    {editing === expense.id ? 'Cancel edit' : 'Edit'}
                  </Button>
                  <Button
                    variant="destructive"
                    pending={remove.isPending && remove.variables === expense.id}
                    disabled={remove.isPending}
                    onClick={() => {
                      if (
                        !remove.isPending &&
                        window.confirm(`Remove expense “${expense.description}”?`)
                      )
                        remove.mutate(expense.id);
                    }}
                  >
                    {remove.isPending && remove.variables === expense.id ? 'Removing…' : 'Remove'}
                  </Button>
                </div>
              )}
              {remove.isError && remove.variables === expense.id && (
                <Feedback tone="error">{remove.error.message}</Feedback>
              )}
              {editable && editing === expense.id && (
                <ExpenseForm
                  token={token}
                  id={report.id}
                  expense={expense}
                  onSaved={() => setEditing(null)}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      <p className={styles.total}>
        <strong>Total {report.totalPence === null ? 'pending' : pounds(report.totalPence)}</strong>
      </p>
      {editable && report.totalPence === null && (
        <div className={workspace.actions}>
          <Button
            variant="secondary"
            pending={retry.isPending}
            onClick={() => {
              if (!retry.isPending) retry.mutate();
            }}
          >
            {retry.isPending ? 'Retrying exchange rates…' : 'Retry exchange rates'}
          </Button>
        </div>
      )}
      {retry.isError && <Feedback tone="error">{retry.error.message}</Feedback>}
      {editable && (
        <div className={styles.add}>
          <ExpenseForm token={token} id={report.id} />
        </div>
      )}
    </section>
  );
}
