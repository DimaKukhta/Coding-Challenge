// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { TripForm } from './TripForm';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('rejects end dates before the start date before sending a request', async () => {
  const request = vi.fn();
  vi.stubGlobal('fetch', request);
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TripForm token="test-token" />
    </QueryClientProvider>,
  );
  await user.type(screen.getByLabelText('Start date'), '2026-03-05');
  await user.type(screen.getByLabelText('End date'), '2026-03-01');
  await user.click(screen.getByRole('button', { name: 'Save draft' }));
  expect((await screen.findByRole('alert')).textContent).toBe(
    'End date must be on or after the start date.',
  );
  expect(request).not.toHaveBeenCalled();
});
