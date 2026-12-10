// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import type { Expense, ReportDetails } from '../../api/reports';
import { Expenses } from './Expenses';

const train: Expense = {
  id: 'outbound',
  description: 'Outbound train',
  paidOn: '2026-03-05',
  amount: '40.50',
  currency: 'BYN',
  rate: '0.25',
  pence: '1013',
  requestedDate: '2026-03-05',
  rateDate: '2026-03-05',
  outsideTrip: false,
  pendingReason: null,
  receipts: [],
};
const returnTrain: Expense = { ...train, id: 'return', description: 'Return train' };

afterEach(cleanup);

test('displays the GBP amounts for rounded lines, a partial refund, and an empty report', () => {
  const report: ReportDetails = {
    id: 'report-id',
    ownerId: 'owner',
    assigneeId: null,
    assigneeEmail: null,
    unresolvedCommentCount: 0,
    comments: [],
    draftComments: [],
    destination: 'London',
    startDate: '2026-03-05',
    endDate: '2026-03-05',
    notes: null,
    status: 'draft',
    revision: 0,
    expenses: [train, returnTrain],
    totalPence: '2026',
  };
  const client = new QueryClient();
  const view = (details: ReportDetails) => (
    <QueryClientProvider client={client}>
      <Expenses report={details} token="fixture-token" editable />
    </QueryClientProvider>
  );
  const { rerender } = render(view(report));
  const [outbound, returning] = screen.getAllByRole('listitem');

  for (const line of [outbound, returning]) {
    expect(line.textContent).toContain('40.50 BYN');
    expect(within(line).getByText('× 0.25 = £10.13')).toBeDefined();
  }
  expect(screen.getByText('Total £20.26')).toBeDefined();

  rerender(
    view({
      ...report,
      expenses: [{ ...train, amount: '20.50', pence: '513' }, returnTrain],
      totalPence: '1526',
    }),
  );
  expect(outbound.textContent).toContain('20.50 BYN');
  expect(within(outbound).getByText('× 0.25 = £5.13')).toBeDefined();
  expect(within(returning).getByText('× 0.25 = £10.13')).toBeDefined();
  expect(screen.getByText('Total £15.26')).toBeDefined();

  rerender(view({ ...report, expenses: [], totalPence: '0' }));
  expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  expect(screen.getByText('Total £0.00')).toBeDefined();
});
