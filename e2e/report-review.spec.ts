import { expect, test as base, type Page } from '@playwright/test';
import { startE2eApi } from '../dist/test/e2e-server.js';
import type { ReportDetails } from '../frontend/src/api/reports';
import { productionWeb, useProductionWeb } from './production-web';

const employeeEmail = 'employee@example.test';
const londonEmail = 'accounting-london@example.test';
const minskEmail = 'accounting-minsk@example.test';
const password = 'browser-test-password';
const destination = 'Edinburgh';
const tripDate = '2024-05-17';
const receiptName = `Train-receipt-${'bookingreference'.repeat(7)}.pdf`;
const tripNotes = `Rail travel for the Edinburgh office. Booking reference ${'AB12CD34'.repeat(24)}`;
const receiptBytes = Buffer.from('%PDF-1.4\n%%EOF\n');
const withdrawnDraft = 'Verify the booking reference privately.';
const publishedComment = 'Adjust the fare to match the receipt.';

const test = base.extend<{ appUrl: string }>({
  // Playwright requires a destructured fixture argument, even without fixture dependencies.
  // oxlint-disable-next-line eslint/no-empty-pattern
  appUrl: async ({}, use) => {
    const api = await startE2eApi(
      [
        { email: employeeEmail, role: 'employee', office: 'Europe/London' },
        { email: londonEmail, role: 'accountant', office: 'Europe/London' },
        { email: minskEmail, role: 'accountant', office: 'Europe/Minsk' },
      ],
      password,
    );
    try {
      if (productionWeb) {
        await useProductionWeb(api.url, use);
        return;
      }
      const { createServer } = await import('vite');
      const web = await createServer({
        root: 'frontend',
        configFile: 'frontend/vite.config.mts',
        server: { port: 0, proxy: { '/api': api.url } },
      });
      try {
        await web.listen();
        await use(web.resolvedUrls!.local[0]);
      } finally {
        await web.close();
      }
    } finally {
      await api.close();
    }
  },
});

test.use({ ignoreHTTPSErrors: productionWeb });

async function expectContentPolicy(page: Page) {
  const response = await page.reload();
  expect(new URL(page.url()).protocol).toBe('https:');
  expect(response?.headers()['strict-transport-security']).toBe('max-age=31536000');
  expect(response?.headers()['content-security-policy']).toContain("script-src 'self'");
  await page.evaluate(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      if (event.blockedURI === 'inline') {
        document.documentElement.dataset.blockedDirective = event.effectiveDirective;
      }
    });
    const script = document.createElement('script');
    script.textContent = "document.documentElement.dataset.inlineScriptRan = 'yes';";
    document.head.append(script);
  });
  await expect(page.locator('html')).toHaveAttribute('data-blocked-directive', 'script-src-elem');
  expect(await page.locator('html').getAttribute('data-inline-script-ran')).toBeNull();
}

async function signIn(page: Page, appUrl: string, email: string) {
  await page.goto(appUrl);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  const signedIn = page.waitForResponse('**/api/auth/sign-in');
  await page.getByRole('button', { name: 'Sign in' }).click();
  const response = await signedIn;
  expect(response.status()).toBe(200);
  const { token } = (await response.json()) as { token: string };
  await expect(
    page.getByRole('heading', { name: email === employeeEmail ? 'Your trips' : 'Review queue' }),
  ).toBeVisible();
  return {
    page,
    get: (path: string) =>
      page.request.get(new URL(path, appUrl).href, {
        headers: { Authorization: `Bearer ${token}` },
      }),
    post: (path: string, data: object) =>
      page.request.post(new URL(path, appUrl).href, {
        data,
        headers: { Authorization: `Bearer ${token}` },
      }),
  };
}

async function checkWorkspace(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
  const contrastFailures = await page.evaluate(() => {
    function luminance(color: string) {
      const [red, green, blue] = Array.from(
        color.matchAll(/[\d.]+/g),
        (match) => Number(match[0]) / 255,
      ).map((channel) =>
        channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
      );
      return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    }

    function background(element: Element): string {
      const color = getComputedStyle(element).backgroundColor;
      return color === 'rgba(0, 0, 0, 0)' && element.parentElement
        ? background(element.parentElement)
        : color;
    }

    function contrast(first: string, second: string) {
      const values = [luminance(first), luminance(second)].sort((a, b) => b - a);
      return (values[0] + 0.05) / (values[1] + 0.05);
    }

    const failures: string[] = [];
    for (const element of document.querySelectorAll('body *')) {
      if (!element.getClientRects().length || element.closest(':disabled')) continue;
      const style = getComputedStyle(element);
      if (style.visibility !== 'visible') continue;
      const control = element.matches('input, textarea, select');
      const text = [...element.childNodes]
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent)
        .join('')
        .trim();
      const fontSize = parseFloat(style.fontSize);
      const large = fontSize >= 24 || (fontSize >= 18.67 && Number(style.fontWeight) >= 700);
      if ((text || control) && contrast(style.color, background(element)) < (large ? 3 : 4.5)) {
        failures.push(`Text: ${text.slice(0, 60) || element.tagName}`);
      }
      if (control && contrast(style.borderTopColor, background(element)) < 3) {
        failures.push(`Control border: ${element.tagName}`);
      }
      if (
        element.matches(':focus-visible') &&
        (parseFloat(style.outlineWidth) < 2 ||
          contrast(style.outlineColor, background(element.parentElement ?? element)) < 3)
      ) {
        failures.push(`Focus outline: ${element.tagName}`);
      }
    }
    return failures;
  });
  expect(contrastFailures).toEqual([]);
}

async function checkFocus(page: Page, target: ReturnType<Page['locator']>) {
  await page.keyboard.press('Tab');
  await expect(target).toBeFocused();
  await expect(target).toHaveCSS('outline-style', 'solid');
}

async function saveDraft(page: Page, body: string) {
  await page.getByLabel('New comment').fill(body);
  await page.getByRole('button', { name: 'Save draft comment' }).click();
  await expect(
    page.getByRole('region', { name: 'Draft review comments' }).getByText(body),
  ).toBeVisible();
}

test('supports keyboard sign-in and empty workspace states at mobile and desktop widths', async ({
  appUrl,
  browser,
}, testInfo) => {
  for (const width of [320, 1440]) {
    const page = await browser.newPage({
      ignoreHTTPSErrors: productionWeb,
      viewport: { width, height: 900 },
    });
    try {
      await page.goto(appUrl);
      const email = page.getByLabel('Email');
      const passwordField = page.getByLabel('Password');
      await expect(email).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath(`sign-in-${width}.png`) });
      await checkFocus(page, email);
      await email.fill(londonEmail);
      await checkFocus(page, passwordField);
      await passwordField.fill('invalid-password');
      await checkFocus(page, page.getByRole('button', { name: 'Sign in' }));
      await checkWorkspace(page);
      await page.keyboard.press('Enter');
      await expect(page.getByRole('alert')).toHaveText('Check your email and password.');
      await checkWorkspace(page);

      await passwordField.fill(password);
      await passwordField.press('Enter');
      await expect(page.getByRole('heading', { name: 'Review queue' })).toBeVisible();
      await expect(page.getByText('No reports to show.')).toBeVisible();
      await checkWorkspace(page);
      await page.getByLabel('Assignment').selectOption('mine');
      await page.reload();
      await expect(page.getByLabel('Assignment')).toHaveValue('mine');
      await expect(page.getByText('No reports match this assignment filter.')).toBeVisible();
    } finally {
      await page.close();
    }
  }
});

test('retries sign-out and revokes only the current browser session', async ({
  appUrl,
  page,
  browser,
}) => {
  const first = await signIn(page, appUrl, employeeEmail);
  const otherPage = await browser.newPage({ ignoreHTTPSErrors: productionWeb });
  try {
    const other = await signIn(otherPage, appUrl, employeeEmail);
    const sessionToken = () =>
      page.evaluate(() => sessionStorage.getItem('travel-expenses-session'));
    const token = await sessionToken();
    expect(token).toBeTruthy();

    await page.route('**/api/auth/sign-out', (route) => route.fulfill({ status: 503 }), {
      times: 1,
    });
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('alert')).toHaveText('Unable to sign out. Try again.');
    await expect(page.getByRole('heading', { name: 'Your trips' })).toBeVisible();
    expect(await sessionToken()).toBe(token);
    expect((await first.get('/api/auth/me')).status()).toBe(200);

    const revocation = page.waitForResponse('**/api/auth/sign-out');
    await page.getByRole('button', { name: 'Sign out' }).click();
    expect((await revocation).status()).toBe(204);
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    expect(await sessionToken()).toBeNull();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    expect((await first.get('/api/auth/me')).status()).toBe(401);
    expect((await other.get('/api/auth/me')).status()).toBe(200);
  } finally {
    await otherPage.close();
  }
});

test('withdraws, corrects and resubmits a report for approval by another accountant', async ({
  appUrl,
  page,
  browser,
}, testInfo) => {
  test.setTimeout(90_000);
  const owner = await signIn(page, appUrl, employeeEmail);
  const london = await signIn(
    await browser.newPage({ ignoreHTTPSErrors: productionWeb }),
    appUrl,
    londonEmail,
  );
  const minsk = await signIn(
    await browser.newPage({ ignoreHTTPSErrors: productionWeb }),
    appUrl,
    minskEmail,
  );
  if (productionWeb) await expectContentPolicy(page);

  await test.step('The employee creates a report, uploads a receipt and submits it', async () => {
    await page.getByRole('link', { name: 'New trip' }).click();
    await page.getByLabel('Destination').fill(destination);
    await page.getByLabel('Start date').fill(tripDate);
    const end = page.getByLabel('End date');
    await end.fill('2024-05-16');
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(end).toHaveAttribute('aria-invalid', 'true');
    await expect(end).toHaveAccessibleDescription('End date must be on or after the start date.');
    await end.fill('2099-12-01');
    await page.getByLabel('Notes').fill(tripNotes);
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(page.getByRole('heading', { name: destination })).toBeVisible();
    const submission = page.getByRole('region', { name: 'Submission' });
    let requests = 0;
    let resumeRequest!: () => void;
    const queued = new Promise<void>((resolve) => {
      resumeRequest = resolve;
    });
    await page.route('**/api/reports/*/submit', async (route) => {
      requests++;
      await queued;
      await route.continue();
    });
    try {
      await submission.getByRole('button', { name: 'Submit report' }).click();
      const pending = submission.getByRole('button', { name: 'Submitting report…' });
      await expect(pending).toBeDisabled();
      await pending.evaluate((button: HTMLButtonElement) => button.click());
    } finally {
      resumeRequest();
    }
    await expect(submission.getByRole('alert')).toHaveText(
      'You can submit starting on the trip end date.',
    );
    expect(requests).toBe(1);
    await page.unroute('**/api/reports/*/submit');
    await expect(end).toBeEditable();
    await end.fill(tripDate);
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Trip details saved.' })).toBeVisible();
    await page.getByLabel('Payment date').fill(tripDate);
    await page.getByLabel('Description').fill('Train');
    await page.getByLabel('Amount').fill('18.00');
    await page.getByRole('button', { name: 'Add expense' }).click();
    await page.getByLabel('Add receipt for Train').setInputFiles({
      name: receiptName,
      mimeType: 'application/pdf',
      buffer: receiptBytes,
    });
    await expect(page.getByRole('button', { name: `Download ${receiptName}` })).toBeVisible();
    if (productionWeb) {
      const name = 'Train photo.png';
      const image = await page.evaluate(() => document.createElement('canvas').toDataURL());
      await page.getByLabel('Add receipt for Train').setInputFiles({
        name,
        mimeType: 'image/png',
        buffer: Buffer.from(image.split(',')[1], 'base64'),
      });
      const downloaded = page.waitForEvent('download');
      const response = page.waitForResponse('**/api/reports/*/expenses/*/receipts/*');
      await page.getByRole('button', { name: `Download ${name}` }).click();
      expect((await downloaded).suggestedFilename()).toBe(name);
      const photo = await response;
      expect(new URL(photo.url()).origin).toBe(new URL(appUrl).origin);
      expect(photo.status()).toBe(200);
      expect(photo.headers()['content-type']).toBe('image/png');
      expect(photo.headers()['x-content-type-options']).toBe('nosniff');
      expect(photo.headers()['strict-transport-security']).toBe('max-age=31536000');
      page.once('dialog', (dialog) => dialog.accept());
      await page.getByRole('button', { name: `Remove ${name}` }).click();
      await expect(page.getByRole('button', { name: `Download ${name}` })).toHaveCount(0);
    }
    await page.getByRole('button', { name: 'Submit report' }).click();
    await expect(page.getByRole('button', { name: 'Withdraw report' })).toBeVisible();
  });

  const reportPath = new URL(page.url()).pathname;
  const reportUrl = new URL(reportPath, appUrl).href;
  const reportApi = `/api${reportPath}`;
  const initial = await owner.get(reportApi);
  expect(initial.status()).toBe(200);
  const {
    expenses: [expense],
  } = (await initial.json()) as ReportDetails;
  const receiptApi = `${reportApi}/expenses/${expense.id}/receipts/${expense.receipts[0].id}`;

  async function expectReceipt(session: typeof owner) {
    const receipt = await session.get(receiptApi);
    expect(receipt.status()).toBe(200);
    expect(receipt.headers()['x-content-type-options']).toBe('nosniff');
    expect(await receipt.body()).toEqual(receiptBytes);
  }

  async function openFromQueue(session: typeof london) {
    await session.page.goto(appUrl);
    await session.page.getByRole('link', { name: destination }).click();
    await expect(session.page.getByRole('heading', { name: destination })).toBeVisible();
  }

  async function expectPrivateReport(status: 'draft' | 'returned') {
    await page.goto(reportUrl);
    await expect(page.getByRole('heading', { name: destination })).toBeVisible();
    await expect(page.getByText(status, { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save draft' })).toBeEnabled();
    await expectReceipt(owner);
    for (const accountant of [london, minsk]) {
      await accountant.page.goto(appUrl);
      await expect(accountant.page.getByText('No reports to show.')).toBeVisible();
      await expect(accountant.page.getByRole('link', { name: destination })).toHaveCount(0);
      await accountant.page.goto(reportUrl);
      await expect(accountant.page.getByRole('alert')).toHaveText(
        'This report could not be opened.',
      );
      expect((await accountant.get(reportApi)).status(), 'Direct report request').toBe(404);
      expect((await accountant.get(receiptApi)).status(), 'Direct receipt request').toBe(404);
    }
  }

  await test.step('Withdrawal makes the report and receipt private and archives the author’s draft', async () => {
    await openFromQueue(london);
    await openFromQueue(minsk);
    await expectReceipt(london);
    await expectReceipt(minsk);
    await saveDraft(london.page, withdrawnDraft);
    const otherDetail = await minsk.get(reportApi);
    expect(otherDetail.status()).toBe(200);
    expect(((await otherDetail.json()) as ReportDetails).draftComments).toEqual([]);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Withdraw report' })).toBeVisible();
    const ownerDetail = await owner.get(reportApi);
    expect(ownerDetail.status()).toBe(200);
    expect(((await ownerDetail.json()) as ReportDetails).draftComments).toEqual([]);
    await page.getByRole('button', { name: 'Withdraw report' }).click();
    await expect(page.getByRole('button', { name: 'Submit report' })).toBeVisible();
    await expectPrivateReport('draft');

    await london.page.goto(appUrl);
    await london.page.getByText('Draft comments from closed reviews').click();
    await expect(london.page.getByText(withdrawnDraft)).toBeVisible();
    for (const [session, status] of [
      [owner, 403],
      [minsk, 200],
    ] as const) {
      const archived = await session.get('/api/reports/archived-draft-comments');
      expect(archived.status()).toBe(status);
      if (status === 200) expect(await archived.json()).toEqual([]);
    }
  });

  const previousRevision =
    await test.step('An accountant returns the resubmitted report with a published comment', async () => {
      await page.getByRole('button', { name: 'Submit report' }).click();
      await expect(page.getByRole('button', { name: 'Withdraw report' })).toBeVisible();
      await openFromQueue(london);
      await expectReceipt(london);
      await expect(
        london.page.getByRole('region', { name: 'Review comments', exact: true }),
      ).toHaveCount(0);
      await expect(
        london.page
          .getByRole('region', { name: 'Draft review comments' })
          .getByText(withdrawnDraft),
      ).toHaveCount(0);
      const beforeReturn = await london.get(reportApi);
      expect(beforeReturn.status()).toBe(200);
      const { revision } = (await beforeReturn.json()) as ReportDetails;
      await saveDraft(london.page, publishedComment);
      await london.page
        .getByRole('button', { name: 'Return report and publish 1 comment' })
        .click();
      await expect(london.page.getByRole('heading', { name: 'Review queue' })).toBeVisible();
      await expectPrivateReport('returned');
      await expect(
        page
          .getByRole('region', { name: 'Review comments', exact: true })
          .getByText(publishedComment),
      ).toBeVisible();
      await page.goto(appUrl);
      const returned = page
        .getByRole('listitem')
        .filter({ has: page.getByRole('link', { name: destination }) });
      await expect(returned).toContainText('17 May 2024');
      await expect(returned).toContainText('returned');
      await expect(returned).toContainText('1 unaddressed');
      await returned.getByRole('link', { name: destination }).click();
      return revision;
    });

  await test.step('The employee corrects the fare and responds before resubmitting', async () => {
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const edit = page
      .locator('form')
      .filter({ has: page.getByRole('heading', { name: 'Edit expense' }) });
    await edit.getByLabel('Amount').fill('12.50');
    await edit.getByRole('button', { name: 'Save expense' }).click();
    await expect(page.getByText('Total £12.50')).toBeVisible();

    await page.getByRole('button', { name: 'Submit report' }).click();
    await expect(page.getByRole('alert')).toHaveText(
      'Address all published comments before submitting.',
    );
    await page.getByLabel('Response').fill('Updated the fare to £12.50.');
    await page.getByRole('button', { name: 'Save response' }).click();
    await expect(page.getByText('0 unaddressed', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Submit report' }).click();
    await expect(page.getByRole('button', { name: 'Withdraw report' })).toBeVisible();
  });

  await test.step('The populated queue and review screen fit both viewport widths', async () => {
    for (const width of [320, 1440]) {
      await london.page.setViewportSize({ width, height: 900 });
      await london.page.goto(appUrl);
      await london.page.getByLabel('Assignment').selectOption('mine');
      await london.page.reload();
      await expect(london.page.getByLabel('Assignment')).toHaveValue('mine');
      const row = london.page
        .getByRole('listitem')
        .filter({ has: london.page.getByRole('link', { name: destination }) });
      await expect(row).toContainText(londonEmail);
      await expect(row).toContainText('17 May 2024');
      await checkWorkspace(london.page);
      await london.page.screenshot({ path: testInfo.outputPath(`queue-${width}.png`) });
      await row.getByRole('link', { name: destination }).click();
      const summary = london.page.getByRole('region', { name: 'Report summary' });
      await expect(summary.getByText('£12.50')).toBeVisible();
      await expect(london.page.getByText('Total £12.50')).toBeVisible();
      await expect(london.page.getByText(tripNotes)).toBeVisible();
      await expect(london.page.getByRole('button', { name: 'Approve report' })).toBeEnabled();
      const receipt = london.page.getByRole('button', { name: `Download ${receiptName}` });
      await expect(receipt).toBeVisible();
      const history = london.page.getByRole('region', { name: 'Report history' });
      await expect(history.getByText(receiptName, { exact: false }).first()).toBeVisible();
      await checkWorkspace(london.page);
      await london.page.screenshot({
        path: testInfo.outputPath(`report-${width}.png`),
        fullPage: true,
      });

      await london.page.reload();
      const approve = london.page.getByRole('button', { name: 'Approve report' });
      await expect(approve).toBeVisible();
      await checkFocus(london.page, london.page.getByRole('link', { name: 'Travel Expenses' }));
      await checkFocus(london.page, london.page.getByRole('button', { name: 'Sign out' }));
      await checkFocus(london.page, london.page.getByRole('link', { name: 'Review queue' }));
      await checkFocus(london.page, approve);
      await checkFocus(london.page, london.page.getByRole('button', { name: 'Release report' }));
      await checkFocus(london.page, receipt);
      await checkWorkspace(london.page);

      if (width === 320) {
        const download = london.page.waitForEvent('download');
        await london.page.keyboard.press('Enter');
        expect((await download).suggestedFilename()).toBe(receiptName);
      }
    }
  });

  await test.step('Both accountants regain access and the second approves only the current revision', async () => {
    for (const accountant of [london, minsk]) {
      await openFromQueue(accountant);
      await expect(accountant.page.getByText(londonEmail, { exact: true })).toBeVisible();
      await expect(accountant.page.getByText('Total £12.50')).toBeVisible();
      const comments = accountant.page.getByRole('region', {
        name: 'Review comments',
        exact: true,
      });
      await expect(comments.getByText(publishedComment)).toBeVisible();
      await expect(comments.getByText('Response · Updated the fare to £12.50.')).toBeVisible();
      await expect(accountant.page.getByText(withdrawnDraft)).toHaveCount(0);
      await expectReceipt(accountant);
    }

    const stale = await minsk.post(`${reportApi}/approve`, { revision: previousRevision });
    expect(stale.status()).toBe(409);
    const current = await minsk.get(reportApi);
    expect(current.status()).toBe(200);
    expect(await current.json()).toMatchObject({ status: 'submitted', assigneeEmail: londonEmail });
    await minsk.page.getByRole('button', { name: 'Approve report' }).click();
    await expect(minsk.page.getByText('approved', { exact: true })).toBeVisible();
    await expect(minsk.page.getByText(minskEmail, { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByText('approved', { exact: true })).toBeVisible();
    const history = page.getByRole('region', { name: 'Report history' });
    const approval = history.getByRole('listitem').filter({ hasText: 'Approved total:' });
    await expect(approval).toHaveCount(1);
    await expect(approval).toContainText(`approved · ${minskEmail}`);
    await expect(approval).toContainText('Approved total: £12.50');
  });
});
