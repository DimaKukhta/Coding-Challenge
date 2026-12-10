// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { ReportHistory } from './ReportHistory';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('shows ordered audit actors, before and after values, and approved totals', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json([
        {
          id: 'event-1',
          eventType: 'approved',
          recordedAt: '2026-12-10T10:00:00.000Z',
          actorEmail: 'accountant@example.test',
          beforeValues: { status: 'submitted' },
          afterValues: { status: 'approved' },
          approvedTotalPence: '10000',
        },
        {
          id: 'event-2',
          eventType: 'expense_changed',
          recordedAt: '2026-12-10T11:00:00.000Z',
          actorEmail: 'employee@example.test',
          beforeValues: { amount: '100.00' },
          afterValues: { amount: '80.00' },
          approvedTotalPence: null,
        },
        {
          id: 'event-3',
          eventType: 'approved',
          recordedAt: '2026-12-10T12:00:00.000Z',
          actorEmail: 'accountant@example.test',
          beforeValues: { status: 'submitted' },
          afterValues: { status: 'approved' },
          approvedTotalPence: '8000',
        },
      ]),
    ),
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ReportHistory id="report-id" token="session-token" />
    </QueryClientProvider>,
  );

  await screen.findByRole('region', { name: 'Report history' });
  expect(screen.getAllByText(/approved · accountant@example.test/)).toHaveLength(2);
  expect(screen.getByText('Approved total: £100.00')).toBeDefined();
  expect(screen.getByText('Approved total: £80.00')).toBeDefined();
  expect(screen.getByText(/"amount": "100.00"/)).toBeDefined();
  expect(screen.getByText(/"amount": "80.00"/)).toBeDefined();
  expect(screen.getByText(/expense changed · employee@example.test/)).toBeDefined();
  const entries = screen.getAllByRole('listitem');
  expect(entries[0].textContent).toContain('Approved total: £100.00');
  expect(entries[2].textContent).toContain('Approved total: £80.00');
});
