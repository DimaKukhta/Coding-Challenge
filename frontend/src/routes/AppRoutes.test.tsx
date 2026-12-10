// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import type { Account } from '../api/auth';
import type { ReportDetails } from '../api/reports';
import { AppRoutes } from './AppRoutes';

const owner: Account = {
  id: 'owner',
  email: 'owner@example.test',
  role: 'employee',
  office: 'Europe/Minsk',
};
const guest: Account = {
  id: 'guest',
  email: 'guest@example.test',
  role: 'employee',
  office: 'Europe/London',
};
const accountant: Account = {
  id: 'accountant',
  email: 'accountant@example.test',
  role: 'accountant',
  office: 'Europe/London',
};
const report: ReportDetails = {
  id: 'report-id',
  ownerId: owner.id,
  destination: 'Private trip',
  status: 'draft',
  startDate: null,
  endDate: null,
  notes: null,
  revision: 1,
  assigneeId: null,
  assigneeEmail: null,
  unresolvedCommentCount: 0,
  comments: [],
  draftComments: [],
  totalPence: '0',
  expenses: [],
};

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

function openRoute(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return client;
}

test('rechecks the same direct link after signing in as another employee', async () => {
  const requestedAs: (string | null)[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, options: RequestInit) => {
      const token = new Headers(options.headers).get('Authorization');
      switch (path) {
        case '/api/auth/sign-in': {
          if (typeof options.body !== 'string') throw new Error('Expected a JSON request body.');
          const { email } = JSON.parse(options.body);
          const account = email === owner.email ? owner : guest;
          return Response.json({ token: account.id, account });
        }
        case '/api/auth/me':
          return Response.json(token === 'Bearer owner' ? owner : guest);
        case '/api/auth/sign-out':
          return new Response(null, { status: 204 });
        case '/api/reports/report-id':
          requestedAs.push(token);
          return token === 'Bearer owner'
            ? Response.json(report)
            : new Response(null, { status: 404 });
        case '/api/reports/options':
          return Response.json({ currencies: ['GBP'], today: '2026-03-05' });
        default:
          throw new Error(`Unexpected request to ${path}`);
      }
    }),
  );

  const user = userEvent.setup();
  async function signIn(email: string) {
    await user.type(screen.getByLabelText('Email'), email);
    await user.type(screen.getByLabelText('Password'), 'fixture-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
  }
  openRoute('/reports/report-id');

  await signIn(owner.email);
  await screen.findByRole('heading', { name: 'Private trip' });
  expect(screen.getByRole('button', { name: 'Save draft' })).toBeDefined();
  await user.click(screen.getByRole('button', { name: 'Sign out' }));
  await screen.findByRole('heading', { name: 'Sign in' });
  expect(screen.queryByRole('heading', { name: 'Private trip' })).toBeNull();

  await signIn(guest.email);
  expect((await screen.findByRole('alert')).textContent).toBe('This report could not be opened.');
  expect(screen.queryByRole('heading', { name: 'Private trip' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Save draft' })).toBeNull();
  expect(requestedAs).toEqual(['Bearer owner', 'Bearer guest']);
});

test.each([204, 401])('retries sign-out and clears the session after HTTP %i', async (status) => {
  const tokenKey = 'travel-expenses-session';
  sessionStorage.setItem(tokenKey, accountant.id);
  const revoke = vi
    .fn<() => Promise<Response>>()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(new Response(null, { status }));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, options: RequestInit) => {
      if (path === '/api/auth/me') return Response.json(accountant);
      if (path === '/api/auth/sign-out') {
        expect(options.method).toBe('POST');
        expect(options.body).toBeUndefined();
        expect(new Headers(options.headers).get('Authorization')).toBe('Bearer accountant');
        return revoke();
      }
      throw new Error(`Unexpected request to ${path}`);
    }),
  );
  const client = openRoute('/trips/new');
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Sign out' }));
  expect((await screen.findByRole('alert')).textContent).toBe('Unable to sign out. Try again.');
  expect(sessionStorage.getItem(tokenKey)).toBe(accountant.id);
  expect(client.getQueryData(['account'])).toEqual(accountant);

  await user.click(screen.getByRole('button', { name: 'Sign out' }));
  await screen.findByRole('heading', { name: 'Sign in' });
  expect(revoke).toHaveBeenCalledTimes(2);
  expect(sessionStorage.getItem(tokenKey)).toBeNull();
  expect(client.getQueryData(['account'])).toBeUndefined();
});

test('does not open the new-trip form through a direct link for an accountant', async () => {
  sessionStorage.setItem('travel-expenses-session', accountant.id);
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(accountant)),
  );
  openRoute('/trips/new');

  await screen.findByRole('button', { name: 'Sign out' });
  expect(screen.queryByRole('button', { name: 'Save draft' })).toBeNull();
  expect(screen.getByText('Page not found.')).toBeDefined();
});
