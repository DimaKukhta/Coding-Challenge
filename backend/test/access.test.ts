import 'reflect-metadata';
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DataSource } from 'typeorm';
import { AccountsService } from '../src/accounts/accounts.service';
import { hashPassword } from '../src/accounts/password';
import { trustedProxySetting } from '../src/config/environment';
import { databaseOptions } from '../src/database/options';
import { ReportsModule } from '../src/reports/reports.module';

void test('Sign-in and report access across two offices', async (t) => {
  const receiptDirectory = await mkdtemp(join(tmpdir(), 'travel-receipt-tests-'));
  const previousDirectory = process.env.RECEIPT_STORAGE_DIR;
  process.env.RECEIPT_STORAGE_DIR = receiptDirectory;
  t.after(async () => {
    if (previousDirectory === undefined) delete process.env.RECEIPT_STORAGE_DIR;
    else process.env.RECEIPT_STORAGE_DIR = previousDirectory;
    await rm(receiptDirectory, { recursive: true, force: true });
  });
  const config = new ConfigService();
  const schema = `test_${randomUUID().replaceAll('-', '')}`;
  const admin = await new DataSource(databaseOptions(config, 'TEST_DB')).initialize();
  const options = databaseOptions(config, 'TEST_DB', schema);
  const database = new DataSource({
    ...options,
    extra: { ...options.extra, application_name: schema },
  });
  t.after(async () => {
    try {
      if (database.isInitialized) {
        await database.destroy();
      }
      await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    } finally {
      await admin.destroy();
    }
  });
  await admin.query(`CREATE SCHEMA "${schema}"`);
  await database.initialize();
  await database.runMigrations();

  const password = 'test-password';
  const passwordHash = await hashPassword(password);
  const employees = ['london@example.test', 'minsk@example.test'];
  const accountants = ['accounting-london@example.test', 'accounting-minsk@example.test'];
  const ownerIds: string[] = [];
  for (const [index, email] of [...employees, ...accountants].entries()) {
    const [{ id }] = await database.query<{ id: string }[]>(
      `
      INSERT INTO users (email, password_hash, role, office_timezone)
      VALUES ($1, $2, $3, $4) RETURNING id
    `,
      [
        email,
        passwordHash,
        index < 2 ? 'employee' : 'accountant',
        index % 2 === 0 ? 'Europe/London' : 'Europe/Minsk',
      ],
    );
    ownerIds.push(id);
  }

  // Fixtures written using the migrated schema, before the application starts.
  const legacyToken = randomBytes(32).toString('base64url');
  const legacyTokenHash = createHash('sha256').update(legacyToken).digest('hex');
  const legacyTripDate = '2011-12-30';
  const [{ id: legacyReport }] = await database.query<{ id: string }[]>(
    `
    INSERT INTO reports (owner_id, destination, start_date, end_date)
    VALUES ($1, 'Apia', $2, $2) RETURNING id
  `,
    [ownerIds[1], legacyTripDate],
  );
  const [{ id: legacyExpense }] = await database.query<{ id: string }[]>(
    `
    INSERT INTO expenses (report_id, paid_on, description, original_amount, original_currency,
      created_on, fx_requested_on, fx_rate, fx_rate_on, gbp_pence)
    VALUES ($1, $2, 'Train', '40.50', 'BYN', $2, $2, '0.25', $2, 1013) RETURNING id
  `,
    [legacyReport, legacyTripDate],
  );
  await database.query(
    `
    INSERT INTO account_sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')
  `,
    [legacyTokenHash, ownerIds[1]],
  );
  await database.query(
    `
    INSERT INTO exchange_rate_cache (base_currency, quote_currency, requested_on, published_on, rate)
    VALUES ('EUR', 'GBP', $1, $1, '0.25')
  `,
    [legacyTripDate],
  );
  const [{ id: legacyReceipt }] = await database.query<{ id: string }[]>(
    `
    INSERT INTO attachments (expense_id, storage_key, original_name, media_type, size_bytes)
    VALUES ($1, 'legacy.pdf', 'train.pdf', 'application/pdf', 100) RETURNING id
  `,
    [legacyExpense],
  );
  await database.query(
    `
    INSERT INTO review_comments (report_id, submission_id, author_id, expense_id, expense_description, body)
    VALUES ($1, gen_random_uuid(), $2, $3, 'Train', 'Check the fare')
  `,
    [legacyReport, ownerIds[2], legacyExpense],
  );

  @Global()
  @Module({
    providers: [{ provide: DataSource, useValue: database }],
    exports: [DataSource],
  })
  class TestDatabaseModule {}

  @Module({ imports: [TestDatabaseModule, ReportsModule] })
  class TestModule {}

  async function createApi(limit: string, windowMs: string) {
    const settings = { SIGN_IN_RATE_LIMIT: limit, SIGN_IN_RATE_WINDOW_MS: windowMs };
    const previous = Object.keys(settings).map((key) => [key, process.env[key]] as const);
    Object.assign(process.env, settings);
    try {
      return await NestFactory.create<NestExpressApplication>(TestModule, {
        logger: false,
        abortOnError: false,
      });
    } finally {
      for (const [key, value] of previous) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  }

  const app = await createApi('20', '60000');
  try {
    await app.listen(0, '127.0.0.1');
    const base = await app.getUrl();
    const nativeFetch = globalThis.fetch;
    const rateRequests: string[] = [];
    let euroStatus = 404;
    let dollarStatus = 503;
    t.mock.method(globalThis, 'fetch', (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
      if (url.hostname !== 'api.frankfurter.dev') return nativeFetch(input, init);
      const currency = url.pathname.split('/')[3];
      const requested = url.searchParams.get('date');
      rateRequests.push(`${currency}:${requested}`);
      const status = currency === 'EUR' ? euroStatus : currency === 'USD' ? dollarStatus : 200;
      return Promise.resolve(
        status === 200
          ? Response.json({
              date: requested === '2026-03-08' ? '2026-03-06' : requested,
              base: currency,
              quote: 'GBP',
              rate: 0.25,
            })
          : new Response(null, { status }),
      );
    });
    const signInRequest = (body: unknown) =>
      fetch(`${base}/auth/sign-in`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    const signIn = (email: string, value: string) => signInRequest({ email, password: value });
    const signOut = (authorization?: string) =>
      fetch(`${base}/auth/sign-out`, {
        method: 'POST',
        headers: authorization ? { Authorization: authorization } : undefined,
      });
    const readAccount = (token: string) =>
      fetch(`${base}/auth/me`, { headers: { Authorization: `Bearer ${token}` } });
    const read = (id: string, token?: string) =>
      fetch(`${base}/reports/${id}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });

    const request = (path: string, token: string | undefined, method = 'GET', body?: unknown) =>
      fetch(`${base}/reports${path}`, {
        method,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          'Content-Type': 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });

    const waitForLocks = async (count: number) => {
      const deadline = Date.now() + 5000;
      do {
        const [activity] = await admin.query<{ waiting: number }[]>(
          `
          SELECT count(*)::int AS waiting FROM pg_stat_activity
          WHERE application_name = $1 AND wait_event_type = 'Lock'
        `,
          [schema],
        );
        if (activity.waiting >= count) return activity.waiting;
        await delay(20);
      } while (Date.now() < deadline);
      return 0;
    };

    await t.test(
      'preserves compatibility with existing sessions, expenses, and exchange rates',
      async () => {
        const response = await read(legacyReport, legacyToken);
        assert.equal(response.status, 200);
        const detail = await response.json();
        assert.equal(detail.startDate, legacyTripDate);
        assert.equal(detail.endDate, legacyTripDate);
        assert.deepEqual(detail.expenses, [
          {
            id: legacyExpense,
            paidOn: legacyTripDate,
            description: 'Train',
            amount: '40.50',
            currency: 'BYN',
            rate: '0.25',
            rateDate: legacyTripDate,
            requestedDate: legacyTripDate,
            pendingReason: null,
            pence: '1013',
            outsideTrip: false,
            receipts: [
              {
                id: legacyReceipt,
                originalName: 'train.pdf',
                mediaType: 'application/pdf',
                sizeBytes: 100,
              },
            ],
          },
        ]);

        const path = `/${legacyReport}/expenses/${legacyExpense}`;
        assert.equal(
          (
            await request(path, legacyToken, 'PUT', {
              paidOn: legacyTripDate,
              description: 'Train updated',
              amount: '20.50',
              currency: 'EUR',
            })
          ).status,
          200,
        );
        const updated = await (await read(legacyReport, legacyToken)).json();
        assert.equal(updated.totalPence, '513');
        assert.equal(updated.expenses[0].requestedDate, legacyTripDate);
        assert.equal(updated.expenses[0].currency, 'EUR');
        assert.deepEqual(rateRequests, [], 'existing cached rate was used');

        assert.equal((await request(path, legacyToken, 'DELETE')).status, 200);
        assert.deepEqual(
          await database.query('SELECT id FROM attachments WHERE expense_id = $1', [legacyExpense]),
          [],
        );
        assert.deepEqual(
          await database.query(
            `
        SELECT expense_id, expense_description FROM review_comments WHERE report_id = $1
      `,
            [legacyReport],
          ),
          [{ expense_id: legacyExpense, expense_description: 'Train' }],
        );
      },
    );

    await t.test('rejects an expired session and removes it on the next sign-in', async () => {
      await database.query('UPDATE account_sessions SET expires_at = now() WHERE token_hash = $1', [
        legacyTokenHash,
      ]);
      assert.equal((await read(legacyReport, legacyToken)).status, 401);
      assert.equal((await signOut(`Bearer ${legacyToken}`)).status, 401);
      assert.equal((await signIn(employees[1], password)).status, 200);
      assert.deepEqual(
        await database.query('SELECT token_hash FROM account_sessions WHERE token_hash = $1', [
          legacyTokenHash,
        ]),
        [],
      );
    });

    await t.test(
      'rejects invalid sign-in bodies and keeps invalid credentials generic',
      async () => {
        const sessions = () =>
          database.query('SELECT token_hash FROM account_sessions ORDER BY token_hash');
        const before = await sessions();
        const credentials = { email: employees[0], password };
        assert.equal((await signInRequest({ ...credentials, role: 'accountant' })).status, 400);
        assert.equal((await signInRequest({ ...credentials, password: 123 })).status, 400);
        assert.equal((await signInRequest({ email: employees[0] })).status, 400);
        assert.equal((await signInRequest([credentials])).status, 400);
        const incorrect = await signIn(employees[0], 'incorrect');
        const missing = await signIn('missing@example.test', password);
        assert.equal(incorrect.status, 401);
        assert.equal(missing.status, 401);
        assert.deepEqual(await incorrect.json(), await missing.json());
        assert.deepEqual(await sessions(), before);
      },
    );

    await t.test(
      'revokes only the presented session and rejects concurrent and later replays',
      async () => {
        async function openSession() {
          const response = await signIn(employees[0], password);
          assert.equal(response.status, 200);
          const { token } = (await response.json()) as { token: string };
          assert.equal((await readAccount(token)).status, 200);
          return token;
        }

        const current = await openSession();
        const independent = await openSession();
        assert.equal((await signOut()).status, 401);
        assert.equal((await signOut(`Basic ${current}`)).status, 401);
        assert.equal(
          (await signOut(`Bearer ${randomBytes(32).toString('base64url')}`)).status,
          401,
        );
        assert.equal((await readAccount(current)).status, 200);

        const attempts = await Promise.all([
          signOut(`Bearer ${current}`),
          signOut(`Bearer ${current}`),
        ]);
        assert.deepEqual(
          attempts.map(({ status }) => status).sort((left, right) => left - right),
          [204, 401],
        );
        const revoked = attempts.find(({ status }) => status === 204)!;
        assert.equal(await revoked.text(), '');
        assert.equal(revoked.headers.get('Cache-Control'), 'no-store');
        assert.equal((await readAccount(current)).status, 401);
        assert.equal((await read(legacyReport, current)).status, 401);
        assert.equal((await signOut(`Bearer ${current}`)).status, 401);
        assert.equal((await readAccount(independent)).status, 200);
        assert.deepEqual(
          await database.query('SELECT token_hash FROM account_sessions WHERE token_hash = $1', [
            createHash('sha256').update(current).digest('hex'),
          ]),
          [],
        );
      },
    );

    const tokens: string[] = [];
    for (const [index, email] of [...employees, ...accountants].entries()) {
      const response = await signIn(email.toUpperCase(), password);
      assert.equal(response.status, 200);
      const { token, account } = await response.json();
      assert.deepEqual(account, {
        id: ownerIds[index],
        email,
        role: index < 2 ? 'employee' : 'accountant',
        office: index % 2 === 0 ? 'Europe/London' : 'Europe/Minsk',
      });
      tokens.push(token as string);
    }

    for (const token of tokens.slice(2)) {
      assert.equal((await request('', token, 'POST', {})).status, 403);
    }
    const owner = tokens[1];
    const { currencies, today } = await (await request('/options', owner)).json();
    assert.deepEqual(currencies, ['GBP', 'BYN', 'EUR', 'USD']);
    const localDate = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Europe/Minsk',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    assert.equal(today, localDate);

    const draftResponse = await request('', owner, 'POST', {});
    assert.equal(draftResponse.status, 201);
    const draft = await draftResponse.json();
    assert.deepEqual(draft, {
      id: draft.id,
      destination: null,
      startDate: null,
      endDate: null,
      notes: null,
      status: 'draft',
      revision: 0,
    });
    await t.test(
      'rejects invalid or unauthorized report writes without changing stored data',
      async () => {
        const path = `/${draft.id}`;
        const snapshot = async () => ({
          reports: await database.query('SELECT * FROM reports ORDER BY id'),
          events: await database.query(
            'SELECT * FROM report_events WHERE report_id = $1 ORDER BY id',
            [draft.id],
          ),
        });
        const before = await snapshot();
        const attemptedWrite = { destination: 'Other office' };
        const extraField = await request(path, owner, 'PUT', {
          ...attemptedWrite,
          ownerId: ownerIds[0],
        });
        assert.equal(extraField.status, 400, 'undeclared ownerId must be rejected');
        assert.match((await extraField.json()).message, /ownerId/);
        for (const body of [
          null,
          [],
          'London',
          { notes: 12 },
          { destination: {} },
          { startDate: '2024-02-30' },
          { startDate: '2024-02-02', endDate: '2024-02-01' },
          { ...attemptedWrite, ['__proto__']: {} },
          { ...attemptedWrite, prototype: null },
        ]) {
          assert.equal((await request(path, owner, 'PUT', body)).status, 400, JSON.stringify(body));
        }
        assert.equal(
          (await request('', owner, 'POST', { ...attemptedWrite, status: 'approved' })).status,
          400,
        );
        assert.equal((await request(path, undefined, 'PUT', attemptedWrite)).status, 401);
        assert.equal((await request(path, tokens[2], 'PUT', attemptedWrite)).status, 403);
        assert.equal(
          (await request(path, tokens[0], 'PUT', attemptedWrite)).status,
          404,
          'cross-owner update must be denied',
        );
        const hidden = await read(draft.id, tokens[0]);
        assert.equal(hidden.status, 404);
        assert.deepEqual(await hidden.json(), { statusCode: 404, message: 'Not Found' });
        assert.deepEqual(await snapshot(), before);
      },
    );
    assert.equal((await request(`/${draft.id}/submit`, owner, 'POST')).status, 409);

    const future = { destination: 'London', startDate: '9999-12-30', endDate: '9999-12-31' };
    assert.equal((await request(`/${draft.id}`, owner, 'PUT', future)).status, 200);
    assert.equal((await request(`/${draft.id}/submit`, owner, 'POST')).status, 409);
    const trip = { destination: 'London', startDate: today, endDate: today };
    assert.equal((await request(`/${draft.id}`, owner, 'PUT', trip)).status, 200);

    const expense = {
      paidOn: '2020-01-01',
      description: 'Train',
      amount: '12.50',
      currency: 'GBP',
    };
    const expensePath = `/${draft.id}/expenses`;
    assert.equal(
      (await request(expensePath, owner, 'POST', { ...expense, amount: 12.5 })).status,
      400,
    );
    assert.equal(
      (await request(expensePath, owner, 'POST', { ...expense, gbpPence: '1' })).status,
      400,
    );
    assert.equal(
      (await request(expensePath, owner, 'POST', { ...expense, amount: '0.00' })).status,
      400,
    );
    assert.equal(
      (await request(expensePath, owner, 'POST', { ...expense, amount: '12.505' })).status,
      400,
    );
    assert.equal(
      (await request(expensePath, owner, 'POST', { ...expense, paidOn: '9999-12-31' })).status,
      400,
    );
    assert.equal(
      (await request(expensePath, owner, 'POST', { ...expense, currency: 'CAD' })).status,
      400,
    );
    assert.equal((await request(expensePath, owner, 'POST', expense)).status, 201);
    const detail = await (await read(draft.id, owner)).json();
    assert.deepEqual(detail, {
      ...trip,
      id: draft.id,
      status: 'draft',
      revision: 0,
      notes: null,
      assigneeId: null,
      assigneeEmail: null,
      unresolvedCommentCount: 0,
      comments: [],
      draftComments: [],
      ownerId: ownerIds[1],
      totalPence: '1250',
      expenses: [
        {
          ...expense,
          id: detail.expenses[0].id,
          rate: '1',
          rateDate: today,
          requestedDate: today,
          pendingReason: null,
          pence: '1250',
          outsideTrip: true,
          receipts: [],
        },
      ],
    });
    assert.equal((await request(`/${draft.id}/submit`, owner, 'POST')).status, 201);
    const reviewed = await (await read(draft.id, tokens[2])).json();
    assert.equal(reviewed.expenses[0].outsideTrip, true);

    const empty = await (await request('', owner, 'POST', trip)).json();
    const submitted = await request(`/${empty.id}/submit`, owner, 'POST');
    assert.equal(submitted.status, 201);
    assert.deepEqual(await submitted.json(), { ...empty, status: 'submitted', revision: 1 });
    assert.deepEqual(
      await database.query(
        `
      SELECT actor_id, event_type, before_values, after_values
      FROM report_events WHERE report_id = $1
    `,
        [empty.id],
      ),
      [
        {
          actor_id: ownerIds[1],
          event_type: 'submitted',
          before_values: { status: 'draft', revision: 0 },
          after_values: { status: 'submitted', revision: 1 },
        },
      ],
    );
    assert.equal((await request(`/${empty.id}`, owner, 'PUT', trip)).status, 409);

    await t.test(
      'validates and stores receipts and allows only one upload into the last slot',
      async () => {
        const report = await (await request('', owner, 'POST', trip)).json();
        const expenseResponse = await request(`/${report.id}/expenses`, owner, 'POST', expense);
        assert.equal(expenseResponse.status, 201);
        const savedExpense = await expenseResponse.json();
        const endpoint = `${base}/reports/${report.id}/expenses/${savedExpense.id}/receipts`;
        const upload = (file: Blob, name: string, token: string | null = owner, url = endpoint) => {
          const body = new FormData();
          body.append('file', file, name);
          return fetch(url, {
            method: 'POST',
            body,
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          });
        };
        const pdf = new Blob(['%PDF-1.4\n%%EOF\n'], { type: 'application/pdf' });
        const png = new Blob(
          [
            Buffer.from(
              'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=',
              'base64',
            ),
          ],
          { type: 'image/png' },
        );
        assert.equal((await upload(pdf, 'receipt.pdf', null)).status, 401);
        assert.equal((await upload(pdf, 'receipt.pdf', tokens[0])).status, 404);
        assert.equal((await upload(pdf, 'receipt.pdf', tokens[2])).status, 403);
        assert.equal(
          (await upload(pdf, 'receipt.pdf', owner, endpoint.replace(savedExpense.id, randomUUID())))
            .status,
          404,
        );
        assert.equal(
          (await upload(new Blob(['plain text'], { type: pdf.type }), 'forged.pdf')).status,
          400,
        );
        assert.equal(
          (await upload(new Blob([png], { type: pdf.type }), 'wrong-type.pdf')).status,
          400,
        );
        assert.equal(
          (await upload(new Blob([pdf], { type: 'text/plain' }), 'receipt.txt')).status,
          400,
        );
        assert.equal((await upload(new Blob([], { type: pdf.type }), 'empty.pdf')).status, 400);

        const limit = 5 * 1024 * 1024;
        const atLimit = new Blob([pdf, new Uint8Array(limit - pdf.size)], { type: pdf.type });
        const overLimit = new Blob([atLimit, ' '], { type: pdf.type });
        assert.equal((await upload(overLimit, 'too-large.pdf')).status, 413);
        assert.deepEqual(await readdir(receiptDirectory), []);

        await database.query(`ALTER TABLE attachments ADD CONSTRAINT test_reject_receipt
        CHECK (original_name <> 'rejected.pdf') NOT VALID`);
        try {
          assert.equal((await upload(pdf, 'rejected.pdf')).status, 500);
          assert.deepEqual(await readdir(receiptDirectory), []);
        } finally {
          await database.query('ALTER TABLE attachments DROP CONSTRAINT test_reject_receipt');
        }

        const atLimitResponse = await upload(atLimit, 'rail-receipt.pdf');
        assert.equal(atLimitResponse.status, 201);
        const { id } = await atLimitResponse.json();
        const [stored] = await database.query<{ storage_key: string }[]>(
          'SELECT storage_key FROM attachments WHERE id = $1',
          [id],
        );
        assert.deepEqual(
          await readFile(join(receiptDirectory, stored.storage_key)),
          Buffer.from(await atLimit.arrayBuffer()),
        );
        assert.equal((await upload(png, 'café.png')).status, 201);
        assert.equal((await upload(pdf, 'taxi.pdf')).status, 201);
        assert.equal((await upload(pdf, 'hotel.pdf')).status, 201);

        const lock = database.createQueryRunner();
        let responses: Promise<Response[]>;
        let waiting = 0;
        try {
          await lock.startTransaction();
          await lock.query('SELECT id FROM reports WHERE id = $1 FOR UPDATE', [report.id]);
          responses = Promise.all([upload(pdf, 'one.pdf'), upload(pdf, 'two.pdf')]);
          const deadline = Date.now() + 5000;
          do {
            const [activity] = await admin.query<{ waiting: number }[]>(
              `
            SELECT count(*)::int AS waiting FROM pg_stat_activity
            WHERE application_name = $1 AND wait_event_type = 'Lock'
          `,
              [schema],
            );
            waiting = activity.waiting;
            if (waiting === 2) break;
            await delay(20);
          } while (Date.now() < deadline);
        } finally {
          if (lock.isTransactionActive) await lock.rollbackTransaction();
          await lock.release();
        }
        const outcomes = await responses;
        assert.equal(
          waiting,
          2,
          'both uploads waited for the report row before checking the limit',
        );
        assert.deepEqual(
          outcomes.map(({ status }) => status).sort((a, b) => a - b),
          [201, 409],
        );
        assert.equal((await upload(pdf, 'sixth.pdf')).status, 409);

        const current = await (await read(report.id, owner)).json();
        const receipts = current.expenses[0].receipts;
        assert.equal(receipts.length, 5);
        assert.equal((await readdir(receiptDirectory)).length, 5);
        assert.deepEqual(
          receipts.find((receipt: { id: string }) => receipt.id === id),
          {
            id,
            originalName: 'rail-receipt.pdf',
            mediaType: 'application/pdf',
            sizeBytes: limit,
          },
        );
        assert.ok(
          receipts.some((receipt: { originalName: string }) => receipt.originalName === 'café.png'),
        );
        assert.equal((await request(`/${report.id}/submit`, owner, 'POST')).status, 201);
        assert.equal((await upload(pdf, 'locked.pdf')).status, 409);
      },
    );

    await t.test(
      'protects direct receipt links and cleans up files only after committed changes',
      async () => {
        const { id: reportId } = await (await request('', owner, 'POST', trip)).json();
        const expensePath = `/${reportId}/expenses`;
        const { id: expenseId } = await (await request(expensePath, owner, 'POST', expense)).json();
        const { id: otherExpenseId } = await (
          await request(expensePath, owner, 'POST', expense)
        ).json();
        const collection = `${expensePath}/${expenseId}/receipts`;
        const original = '%PDF-1.4\nOriginal receipt\n%%EOF\n';
        const replacement = '%PDF-1.4\nReplacement receipt\n%%EOF\n';
        const fileRequest = (
          path: string,
          method: 'POST' | 'PUT',
          name: string,
          bytes: string,
          token = owner,
        ) => {
          const body = new FormData();
          body.append('file', new Blob([bytes], { type: 'application/pdf' }), name);
          return fetch(`${base}/reports${path}`, {
            method,
            headers: { Authorization: `Bearer ${token}` },
            body,
          });
        };
        const storageKey = async (id: string) => {
          const [row] = await database.query<{ storage_key: string }[]>(
            'SELECT storage_key FROM attachments WHERE id = $1',
            [id],
          );
          return row.storage_key;
        };
        const files = async () => (await readdir(receiptDirectory)).sort();
        const existing = await files();
        const created = await fileRequest(collection, 'POST', 'café.pdf', original);
        assert.equal(created.status, 201);
        const { id: receiptId } = await created.json();
        const path = `${collection}/${receiptId}`;
        const originalKey = await storageKey(receiptId);
        const originalFiles = [...existing, originalKey].sort();
        const assertDownload = async (token: string, bytes: string, encodedName: string) => {
          const response = await request(path, token);
          assert.equal(response.status, 200);
          assert.equal(response.headers.get('content-type'), 'application/pdf');
          assert.equal(response.headers.get('cache-control'), 'private, no-store');
          assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
          assert.match(response.headers.get('content-disposition') ?? '', /^attachment;/);
          assert.ok(response.headers.get('content-disposition')?.endsWith(`UTF-8''${encodedName}`));
          assert.equal(await response.text(), bytes);
        };

        await assertDownload(owner, original, 'caf%C3%A9.pdf');
        assert.equal((await fetch(`${base}/reports${path}`)).status, 401);
        assert.equal(
          (await request(path, tokens[0])).status,
          404,
          'another employee cannot read the same receipt',
        );
        assert.equal(
          (await request(path, tokens[2])).status,
          404,
          'accountants cannot read drafts',
        );
        assert.equal((await request(path.replace(expenseId, otherExpenseId), owner)).status, 404);
        assert.equal((await request(path.replace(reportId, legacyReport), owner)).status, 404);
        assert.equal(
          (await fileRequest(path, 'PUT', 'different.pdf', replacement, tokens[0])).status,
          404,
        );
        assert.equal((await request(path, tokens[0], 'DELETE')).status, 404);

        await database.query(`ALTER TABLE attachments ADD CONSTRAINT test_reject_replacement
        CHECK (original_name <> 'rejected.pdf') NOT VALID`);
        try {
          assert.equal((await fileRequest(path, 'PUT', 'rejected.pdf', replacement)).status, 500);
          await assertDownload(owner, original, 'caf%C3%A9.pdf');
          assert.equal(await storageKey(receiptId), originalKey);
          assert.deepEqual(
            await files(),
            originalFiles,
            'a failed replacement keeps exactly the original files',
          );
        } finally {
          await database.query('ALTER TABLE attachments DROP CONSTRAINT test_reject_replacement');
        }

        const replaced = await fileRequest(path, 'PUT', 'replacement.pdf', replacement);
        assert.equal(replaced.status, 200);
        assert.deepEqual(await replaced.json(), {
          id: receiptId,
          originalName: 'replacement.pdf',
          mediaType: 'application/pdf',
          sizeBytes: replacement.length,
        });
        const newKey = await storageKey(receiptId);
        assert.notEqual(newKey, originalKey);
        assert.deepEqual(
          await files(),
          [...existing, newKey].sort(),
          'the old file is removed after replacement',
        );
        await assertDownload(owner, replacement, 'replacement.pdf');

        assert.equal((await request(`/${reportId}/submit`, owner, 'POST')).status, 201);
        await assertDownload(tokens[2], replacement, 'replacement.pdf');
        await assertDownload(tokens[3], replacement, 'replacement.pdf');
        assert.equal((await request(path, tokens[0])).status, 404);
        assert.equal((await fileRequest(path, 'PUT', 'locked.pdf', original)).status, 409);
        assert.equal((await request(path, owner, 'DELETE')).status, 409);
        assert.equal((await request(path, tokens[2], 'DELETE')).status, 403);
        // Exercise read visibility for stored statuses before the review routes are implemented.
        await database.query("UPDATE reports SET status = 'approved' WHERE id = $1", [reportId]);
        await assertDownload(tokens[3], replacement, 'replacement.pdf');
        await database.query("UPDATE reports SET status = 'returned' WHERE id = $1", [reportId]);
        assert.equal(
          (await request(path, tokens[2])).status,
          404,
          'a returned report is private again',
        );
        await assertDownload(owner, replacement, 'replacement.pdf');

        assert.equal((await request(path, owner, 'DELETE')).status, 200);
        assert.equal((await request(path, owner)).status, 404);
        assert.deepEqual(await files(), existing, 'deleting a receipt removes its bytes');

        const second = await fileRequest(collection, 'POST', 'expense.pdf', original);
        assert.equal(second.status, 201);
        const { id: secondId } = await second.json();
        assert.equal((await request(`${expensePath}/${expenseId}`, owner, 'DELETE')).status, 200);
        assert.equal((await request(`${collection}/${secondId}`, owner)).status, 404);
        assert.deepEqual(await files(), existing, 'deleting an expense removes its receipt bytes');
      },
    );

    await t.test('rolls back submission when writing the history fails', async () => {
      const report = await (await request('', owner, 'POST', trip)).json();
      await database.query(`
        ALTER TABLE report_events ADD CONSTRAINT test_reject_submission CHECK (event_type <> 'submitted') NOT VALID
      `);
      try {
        assert.equal((await request(`/${report.id}/submit`, owner, 'POST')).status, 500);
        assert.deepEqual(
          await database.query(
            `
          SELECT status, revision, submission_id, first_submitted_at FROM reports WHERE id = $1
        `,
            [report.id],
          ),
          [{ status: 'draft', revision: 0, submission_id: null, first_submitted_at: null }],
        );
        assert.equal((await read(report.id, tokens[2])).status, 404);
        assert.deepEqual(
          await database.query('SELECT id FROM report_events WHERE report_id = $1', [report.id]),
          [],
        );
      } finally {
        await database.query('ALTER TABLE report_events DROP CONSTRAINT test_reject_submission');
      }
      assert.equal((await request(`/${report.id}/submit`, owner, 'POST')).status, 201);
    });

    await t.test('records one revision and one event for two concurrent submissions', async () => {
      const report = await (await request('', owner, 'POST', trip)).json();
      const lock = database.createQueryRunner();
      let responses: Promise<Response[]>;
      let waiting = 0;
      try {
        await lock.startTransaction();
        await lock.query('SELECT id FROM reports WHERE id = $1 FOR UPDATE', [report.id]);
        responses = Promise.all([
          request(`/${report.id}/submit`, owner, 'POST'),
          request(`/${report.id}/submit`, owner, 'POST'),
        ]);

        // Release the row only once both requests are contending for it.
        const deadline = Date.now() + 5000;
        do {
          const [activity] = await admin.query<{ waiting: number }[]>(
            `
            SELECT count(*)::int AS waiting FROM pg_stat_activity
            WHERE application_name = $1 AND wait_event_type = 'Lock'
          `,
            [schema],
          );
          waiting = activity.waiting;
          if (waiting === 2) break;
          await delay(20);
        } while (Date.now() < deadline);
      } finally {
        if (lock.isTransactionActive) await lock.rollbackTransaction();
        await lock.release();
      }

      const statuses = (await responses).map(({ status }) => status).sort((a, b) => a - b);
      assert.equal(waiting, 2, 'both submissions waited for the report row');
      assert.deepEqual(statuses, [201, 409]);
      const current = await (await read(report.id, owner)).json();
      assert.equal(current.revision, 1);
      assert.deepEqual(
        await database.query(
          `
        SELECT event_type, after_values FROM report_events WHERE report_id = $1
      `,
          [report.id],
        ),
        [{ event_type: 'submitted', after_values: { status: 'submitted', revision: 1 } }],
      );
    });

    await t.test(
      'shares the queue, enforces assignment ownership and approves the exact total',
      async () => {
        const report = await (await request('', owner, 'POST', trip)).json();
        const id = report.id;
        const decide = (action: string, token: string, revision: number) =>
          request(`/${id}/${action}`, token, 'POST', { revision });
        const queueItem = async (token: string) => {
          const queue = await (await request('', token)).json();
          return queue.find((item: { id: string }) => item.id === id);
        };
        assert.equal(await queueItem(tokens[2]), undefined);
        assert.equal(
          (
            await request(`/${id}/expenses`, owner, 'POST', {
              paidOn: trip.endDate,
              description: 'Train',
              amount: '10.13',
              currency: 'GBP',
            })
          ).status,
          201,
        );
        assert.equal((await request(`/${id}/submit`, owner, 'POST')).status, 201);
        assert.equal((await request(`/${id}`, owner, 'PUT', trip)).status, 409);
        assert.equal((await decide('claim', owner, 1)).status, 403);
        assert.equal((await decide('withdraw', tokens[2], 1)).status, 403);
        assert.equal((await decide('withdraw', tokens[0], 1)).status, 404);
        assert.equal(
          (await request(`/${id}/approve`, tokens[3], 'POST', { revision: '1' })).status,
          400,
        );
        for (const token of tokens.slice(2)) {
          const item = await queueItem(token);
          assert.equal(item.status, 'submitted');
          assert.equal(item.assigneeEmail, null);
        }

        assert.equal((await decide('claim', tokens[2], 1)).status, 201);
        assert.equal((await queueItem(tokens[3])).assigneeEmail, accountants[0]);
        assert.equal((await decide('claim', tokens[3], 2)).status, 409);
        assert.equal((await decide('release', tokens[3], 2)).status, 409);
        assert.equal((await decide('release', tokens[2], 2)).status, 201);
        assert.equal((await queueItem(tokens[3])).assigneeId, null);
        assert.equal((await decide('claim', tokens[2], 3)).status, 201);
        assert.equal(
          (await decide('approve', tokens[3], 1)).status,
          409,
          'an old revision cannot approve a submitted report',
        );

        const [{ submission_id: submissionId }] = await database.query(
          'SELECT submission_id FROM reports WHERE id = $1',
          [id],
        );
        await database.query(
          `
        INSERT INTO review_comments (report_id, submission_id, author_id, body)
        VALUES ($1, $2, $3, 'Check the fare')
      `,
          [id, submissionId, ownerIds[3]],
        );
        assert.equal(
          (await decide('approve', tokens[3], 4)).status,
          409,
          'the approving accountant still has a draft',
        );
        await database.query('UPDATE review_comments SET author_id = $1 WHERE report_id = $2', [
          ownerIds[2],
          id,
        ]);

        await database.query(`
        ALTER TABLE report_events ADD CONSTRAINT test_reject_approval CHECK (event_type <> 'approved') NOT VALID
      `);
        try {
          assert.equal((await decide('approve', tokens[3], 4)).status, 500);
          const item = await queueItem(tokens[2]);
          assert.equal(item.assigneeId, ownerIds[2]);
          assert.equal(item.revision, 4);
        } finally {
          await database.query('ALTER TABLE report_events DROP CONSTRAINT test_reject_approval');
        }
        assert.equal((await decide('approve', tokens[3], 4)).status, 201);
        assert.equal(await queueItem(tokens[2]), undefined);
        assert.equal((await read(id, tokens[2])).status, 200);
        assert.deepEqual(
          await database.query(
            `
        SELECT actor_id, after_values, approved_total_pence FROM report_events
        WHERE report_id = $1 AND event_type = 'approved'
      `,
            [id],
          ),
          [
            {
              actor_id: ownerIds[3],
              after_values: { status: 'approved', revision: 5, assigneeId: ownerIds[3] },
              approved_total_pence: '1013',
            },
          ],
        );
      },
    );

    await t.test(
      'records post-submission changes and preserves audit history across approved report reopening',
      async (subtest) => {
        subtest.after(async () => {
          await database.query(
            `
          DELETE FROM exchange_rate_cache
          WHERE base_currency = 'USD' AND quote_currency = 'GBP' AND requested_on = $1
        `,
            [today],
          );
        });
        const { id } = await (await request('', owner, 'POST', trip)).json();
        const expenses = `/${id}/expenses`;
        const taxi = await (
          await request(expenses, owner, 'POST', {
            paidOn: trip.endDate,
            description: 'Taxi',
            amount: '10.00',
            currency: 'GBP',
          })
        ).json();
        assert.equal(
          (
            await request(`${expenses}/${taxi.id}`, owner, 'PUT', {
              paidOn: trip.endDate,
              description: 'Taxi',
              amount: '12.00',
              currency: 'GBP',
            })
          ).status,
          200,
        );
        const train = await (
          await request(expenses, owner, 'POST', {
            paidOn: trip.endDate,
            description: 'Train',
            amount: '3.00',
            currency: 'GBP',
          })
        ).json();

        const receiptPath = `${expenses}/${taxi.id}/receipts`;
        const receiptFile = (path: string, method: 'POST' | 'PUT', name: string, text: string) => {
          const form = new FormData();
          form.append(
            'file',
            new Blob([`%PDF-1.4\n${text}\n%%EOF\n`], { type: 'application/pdf' }),
            name,
          );
          return fetch(`${base}/reports${path}`, {
            method,
            headers: { Authorization: `Bearer ${owner}` },
            body: form,
          });
        };
        const uploaded = await receiptFile(receiptPath, 'POST', 'fare-old.pdf', 'Original fare');
        assert.equal(uploaded.status, 201);
        const receipt = await uploaded.json();

        assert.equal((await request(`/${id}/submit`, owner, 'POST')).status, 201);
        const initialHistory = await (await request(`/${id}/history`, owner)).json();
        assert.deepEqual(
          initialHistory.map(({ eventType }: { eventType: string }) => eventType),
          ['submitted'],
        );

        assert.equal(
          (
            await request(`/${id}/draft-comments`, tokens[2], 'POST', {
              revision: 1,
              body: 'Please correct the fare.',
            })
          ).status,
          201,
        );
        assert.equal(
          (await request(`/${id}/return`, tokens[2], 'POST', { revision: 1 })).status,
          201,
        );
        const returned = await (await read(id, owner)).json();
        const comment = returned.comments.find(
          ({ body }: { body: string }) => body === 'Please correct the fare.',
        );
        assert.ok(comment);
        assert.equal(
          (
            await request(`/${id}/comments/${comment.id}/response`, owner, 'PUT', {
              responseText: 'Corrected after checking the receipt.',
            })
          ).status,
          200,
        );
        assert.equal(
          (await request(`/${id}`, owner, 'PUT', { ...trip, notes: 'Updated trip details.' }))
            .status,
          200,
        );

        await database.query(`ALTER TABLE report_events ADD CONSTRAINT test_reject_expense_audit
        CHECK (event_type <> 'expense_changed') NOT VALID`);
        try {
          assert.equal(
            (
              await request(`${expenses}/${taxi.id}`, owner, 'PUT', {
                paidOn: trip.endDate,
                description: 'Taxi',
                amount: '9.00',
                currency: 'GBP',
              })
            ).status,
            500,
          );
          const unchanged = await (await read(id, owner)).json();
          assert.equal(
            unchanged.expenses.find(({ id: expenseId }: { id: string }) => expenseId === taxi.id)
              .amount,
            '12.00',
          );
        } finally {
          await database.query(
            'ALTER TABLE report_events DROP CONSTRAINT test_reject_expense_audit',
          );
        }

        assert.equal(
          (
            await request(`${expenses}/${taxi.id}`, owner, 'PUT', {
              paidOn: trip.endDate,
              description: 'Taxi',
              amount: '8.00',
              currency: 'GBP',
            })
          ).status,
          200,
        );
        const bus = await (
          await request(expenses, owner, 'POST', {
            paidOn: trip.endDate,
            description: 'Bus',
            amount: '5.00',
            currency: 'GBP',
          })
        ).json();
        const pendingUsd = await (async () => {
          const requestCount = rateRequests.length;
          const previousDollarStatus = dollarStatus;
          try {
            dollarStatus = 503;
            const pendingResponse = await request(expenses, owner, 'POST', {
              paidOn: trip.endDate,
              description: 'Taxi refund',
              amount: '2.00',
              currency: 'USD',
            });
            assert.equal(pendingResponse.status, 201);
            const saved = await pendingResponse.json();
            dollarStatus = 200;
            const retried = await request(`/${id}/retry-rates`, owner, 'POST');
            assert.equal(retried.status, 201);
            assert.deepEqual(await retried.json(), { pending: false });
            assert.deepEqual(rateRequests.slice(requestCount), [`USD:${today}`, `USD:${today}`]);
            return saved as { id: string };
          } finally {
            dollarStatus = previousDollarStatus;
            rateRequests.splice(requestCount);
          }
        })();
        assert.equal((await request(`${expenses}/${train.id}`, owner, 'DELETE')).status, 200);

        const newReceiptPath = `${receiptPath}/${receipt.id}`;
        await database.query(`ALTER TABLE report_events ADD CONSTRAINT test_reject_receipt_audit
        CHECK (event_type <> 'attachment_replaced') NOT VALID`);
        try {
          assert.equal(
            (await receiptFile(newReceiptPath, 'PUT', 'rejected.pdf', 'Rejected replacement'))
              .status,
            500,
          );
          const unchanged = await (await read(id, owner)).json();
          assert.equal(
            unchanged.expenses.find(({ id: expenseId }: { id: string }) => expenseId === taxi.id)
              .receipts[0].originalName,
            'fare-old.pdf',
          );
        } finally {
          await database.query(
            'ALTER TABLE report_events DROP CONSTRAINT test_reject_receipt_audit',
          );
        }
        assert.equal(
          (await receiptFile(newReceiptPath, 'PUT', 'fare-refund.pdf', 'Replacement fare')).status,
          200,
        );

        const history = await (await request(`/${id}/history`, owner)).json();
        const types = history.map(({ eventType }: { eventType: string }) => eventType);
        assert.deepEqual(types, [
          'submitted',
          'returned',
          'comment_published',
          'comment_addressed',
          'report_changed',
          'expense_changed',
          'expense_added',
          'expense_added',
          'expense_rate_updated',
          'expense_removed',
          'attachment_replaced',
        ]);
        assert.deepEqual(
          history.map(({ recordedAt }: { recordedAt: string }) => Date.parse(recordedAt)),
          history
            .map(({ recordedAt }: { recordedAt: string }) => Date.parse(recordedAt))
            .toSorted((left: number, right: number) => left - right),
        );

        const changedTrip = history.find(
          ({ eventType }: { eventType: string }) => eventType === 'report_changed',
        );
        assert.equal(changedTrip.beforeValues.notes, null);
        assert.equal(changedTrip.afterValues.notes, 'Updated trip details.');
        const changedTaxi = history.find(
          ({
            eventType,
            afterValues,
          }: {
            eventType: string;
            afterValues: { id?: string } | null;
          }) => eventType === 'expense_changed' && afterValues?.id === taxi.id,
        );
        assert.equal(changedTaxi.beforeValues.amount, '12.00');
        assert.equal(changedTaxi.afterValues.amount, '8.00');
        const addedBus = history.find(
          ({
            eventType,
            afterValues,
          }: {
            eventType: string;
            afterValues: { id?: string } | null;
          }) => eventType === 'expense_added' && afterValues?.id === bus.id,
        );
        assert.equal(addedBus.beforeValues, null);
        assert.equal(addedBus.afterValues.amount, '5.00');
        const rateUpdate = history.find(
          ({
            eventType,
            beforeValues,
          }: {
            eventType: string;
            beforeValues: { id?: string } | null;
          }) => eventType === 'expense_rate_updated' && beforeValues?.id === pendingUsd.id,
        );
        assert.equal(rateUpdate.actorEmail, employees[1]);
        assert.equal(rateUpdate.beforeValues.pence, null);
        assert.equal(rateUpdate.afterValues.rate, '0.25');
        assert.equal(rateUpdate.afterValues.pence, '50');
        const removedTrain = history.find(
          ({
            eventType,
            beforeValues,
          }: {
            eventType: string;
            beforeValues: { id?: string } | null;
          }) => eventType === 'expense_removed' && beforeValues?.id === train.id,
        );
        assert.equal(removedTrain.beforeValues.amount, '3.00');
        assert.equal(removedTrain.afterValues, null);
        const replacedReceipt = history.find(
          ({ eventType }: { eventType: string }) => eventType === 'attachment_replaced',
        );
        assert.equal(replacedReceipt.beforeValues.originalName, 'fare-old.pdf');
        assert.equal(replacedReceipt.afterValues.originalName, 'fare-refund.pdf');
        assert.equal('storageKey' in replacedReceipt.beforeValues, false);
        assert.equal('storageKey' in replacedReceipt.afterValues, false);
        const responseEvent = history.find(
          ({ eventType }: { eventType: string }) => eventType === 'comment_addressed',
        );
        assert.equal(
          responseEvent.afterValues.responseText,
          'Corrected after checking the receipt.',
        );
        assert.equal((await request(`/${id}/history`, tokens[2])).status, 404);
      },
    );

    await t.test(
      'reopens approved reports with a required reason and retains each approved GBP total',
      async () => {
        const { id } = await (await request('', owner, 'POST', trip)).json();
        const expense = await (
          await request(`/${id}/expenses`, owner, 'POST', {
            paidOn: trip.endDate,
            description: 'Hotel',
            amount: '100.00',
            currency: 'GBP',
          })
        ).json();
        assert.equal((await request(`/${id}/submit`, owner, 'POST')).status, 201);
        assert.equal(
          (await request(`/${id}/approve`, tokens[2], 'POST', { revision: 1 })).status,
          201,
        );

        assert.equal(
          (await request(`/${id}/return`, tokens[3], 'POST', { revision: 2 })).status,
          400,
        );
        assert.equal((await read(id, tokens[2])).status, 200);
        assert.equal(
          (
            await request(`/${id}/return`, tokens[3], 'POST', {
              revision: 2,
              reason: 'A £20 refund was received.',
            })
          ).status,
          201,
        );
        assert.equal((await request(`/${id}/history`, tokens[2])).status, 404);

        const returned = await (await read(id, owner)).json();
        const reason = returned.comments.find(
          ({ body }: { body: string }) => body === 'A £20 refund was received.',
        );
        assert.ok(reason);
        assert.equal(reason.expenseId, null);
        assert.equal(
          (
            await request(`/${id}/comments/${reason.id}/response`, owner, 'PUT', {
              responseText: 'The report now reflects the refund.',
            })
          ).status,
          200,
        );
        assert.equal(
          (
            await request(`/${id}/expenses/${expense.id}`, owner, 'PUT', {
              paidOn: trip.endDate,
              description: 'Hotel',
              amount: '80.00',
              currency: 'GBP',
            })
          ).status,
          200,
        );
        assert.equal((await request(`/${id}/submit`, owner, 'POST')).status, 201);
        assert.equal(
          (await request(`/${id}/approve`, tokens[3], 'POST', { revision: 4 })).status,
          201,
        );

        const history = await (await request(`/${id}/history`, owner)).json();
        assert.deepEqual(
          history
            .filter(({ eventType }: { eventType: string }) => eventType === 'approved')
            .map(({ approvedTotalPence }: { approvedTotalPence: string }) => approvedTotalPence),
          ['10000', '8000'],
        );
        const returnedEvent = history.find(
          ({ eventType }: { eventType: string }) => eventType === 'returned',
        );
        assert.deepEqual(returnedEvent.beforeValues, {
          status: 'approved',
          revision: 2,
          assigneeId: ownerIds[2],
        });
        assert.deepEqual(returnedEvent.afterValues, {
          status: 'returned',
          revision: 3,
          assigneeId: null,
        });
        assert.ok(
          history.some(
            ({
              eventType,
              afterValues,
            }: {
              eventType: string;
              afterValues: { body?: string } | null;
            }) =>
              eventType === 'comment_published' &&
              afterValues?.body === 'A £20 refund was received.',
          ),
        );
        assert.equal((await read(id, tokens[3])).status, 200);
      },
    );

    await t.test(
      'commits only one of concurrent withdrawal and approval of the same revision',
      async () => {
        const report = await (await request('', owner, 'POST', trip)).json();
        const id = report.id;
        const line = await (
          await request(`/${id}/expenses`, owner, 'POST', {
            paidOn: trip.endDate,
            description: 'Train',
            amount: '10.13',
            currency: 'GBP',
          })
        ).json();
        const upload = new FormData();
        upload.append(
          'file',
          new Blob(['%PDF-1.4\n%%EOF\n'], { type: 'application/pdf' }),
          'train.pdf',
        );
        const collection = `${base}/reports/${id}/expenses/${line.id}/receipts`;
        const uploaded = await fetch(collection, {
          method: 'POST',
          headers: { Authorization: `Bearer ${owner}` },
          body: upload,
        });
        assert.equal(uploaded.status, 201);
        const receipt = await uploaded.json();
        const readReceipt = (token: string) =>
          fetch(`${collection}/${receipt.id}`, {
            headers: { Authorization: `Bearer ${token}` },
          });
        assert.equal((await request(`/${id}/submit`, owner, 'POST')).status, 201);
        assert.equal((await readReceipt(tokens[2])).status, 200);
        const [submission] = await database.query(
          'SELECT submission_id, first_submitted_at FROM reports WHERE id = $1',
          [id],
        );
        assert.equal(
          (
            await request(`/${id}/draft-comments`, tokens[2], 'POST', {
              revision: 1,
              body: 'Keep this draft',
            })
          ).status,
          201,
        );

        const lock = database.createQueryRunner();
        let responses: Promise<Response[]>;
        let waiting = 0;
        try {
          await lock.startTransaction();
          await lock.query('SELECT id FROM reports WHERE id = $1 FOR UPDATE', [id]);
          const withdrawal = request(`/${id}/withdraw`, owner, 'POST', { revision: 1 });
          await waitForLocks(1);
          const approval = request(`/${id}/approve`, tokens[3], 'POST', { revision: 1 });
          responses = Promise.all([withdrawal, approval]);
          waiting = await waitForLocks(2);
        } finally {
          if (lock.isTransactionActive) await lock.rollbackTransaction();
          await lock.release();
        }

        assert.equal(waiting, 2, 'both decisions waited for the report row');
        assert.deepEqual(
          (await responses).map(({ status }) => status),
          [201, 409],
        );
        const current = await (await read(id, owner)).json();
        assert.equal(current.status, 'draft');
        assert.equal(current.revision, 2);
        assert.deepEqual(current.comments, []);
        assert.deepEqual(current.draftComments, []);
        assert.equal((await read(id, tokens[2])).status, 404);
        assert.equal((await readReceipt(tokens[2])).status, 404);
        assert.equal((await readReceipt(owner)).status, 200);
        assert.deepEqual(
          await database.query(
            `
        SELECT event_type, actor_id, before_values, after_values FROM report_events
        WHERE report_id = $1 AND event_type <> 'submitted'
      `,
            [id],
          ),
          [
            {
              event_type: 'withdrawn',
              actor_id: ownerIds[1],
              before_values: { status: 'submitted', revision: 1, assigneeId: null },
              after_values: { status: 'draft', revision: 2, assigneeId: null },
            },
          ],
        );
        assert.equal((await request(`/${id}`, owner, 'PUT', trip)).status, 200);
        assert.equal((await request(`/${id}/submit`, owner, 'POST')).status, 201);
        const [resubmission] = await database.query(
          'SELECT submission_id, first_submitted_at FROM reports WHERE id = $1',
          [id],
        );
        assert.equal(+resubmission.first_submitted_at, +submission.first_submitted_at);
        assert.notEqual(resubmission.submission_id, submission.submission_id);
        assert.deepEqual(
          await database.query(
            `
        SELECT submission_id, body, published_at FROM review_comments WHERE report_id = $1
      `,
            [id],
          ),
          [
            {
              submission_id: submission.submission_id,
              body: 'Keep this draft',
              published_at: null,
            },
          ],
        );
        const reopened = await read(id, tokens[2]);
        assert.equal(reopened.status, 200);
        const reopenedDetail = await reopened.json();
        assert.deepEqual(reopenedDetail.comments, []);
        assert.deepEqual(reopenedDetail.draftComments, []);
        const archived = await (await request('/archived-draft-comments', tokens[2])).json();
        assert.ok(
          archived.some(
            (comment: { reportId: string; body: string }) =>
              comment.reportId === id && comment.body === 'Keep this draft',
          ),
        );
        assert.equal((await readReceipt(tokens[2])).status, 200);
        assert.equal(
          (await request(`/${id}/approve`, tokens[2], 'POST', { revision: 1 })).status,
          409,
        );
        assert.equal(
          (await request(`/${id}/approve`, tokens[2], 'POST', { revision: 3 })).status,
          201,
        );
      },
    );

    await t.test(
      'returns an empty report and publishes only the returning accountant’s current drafts',
      async () => {
        const { id } = await (await request('', owner, 'POST', trip)).json();
        const path = `/${id}`;
        const reviewer = tokens[2];
        const other = tokens[3];
        const detail = async (token: string) => (await read(id, token)).json();
        const drafts = `${path}/draft-comments`;
        const addComment = (token: string, body: string) =>
          request(drafts, token, 'POST', { revision: 1, body });
        const returnReport = (revision: number, token = reviewer) =>
          request(`${path}/return`, token, 'POST', { revision });

        assert.equal((await request(`${path}/submit`, owner, 'POST')).status, 201);
        assert.equal((await detail(reviewer)).totalPence, '0');
        assert.equal((await addComment(owner, 'Forbidden')).status, 403);
        assert.equal((await addComment(reviewer, '   ')).status, 400);
        assert.equal(
          (
            await request(drafts, reviewer, 'POST', {
              revision: 1,
              body: 'Wrong expense',
              expenseId: legacyExpense,
            })
          ).status,
          404,
        );
        const note = await (await addComment(reviewer, 'Add a trip note')).json();
        const reason = await (await addComment(reviewer, 'Explain the destination')).json();
        const redundant = await (await addComment(reviewer, 'Redundant')).json();
        const privateDraft = await (await addComment(other, 'Other accountant’s note')).json();
        assert.equal(
          (await request(`${drafts}/${note.id}`, other, 'DELETE', { revision: 1 })).status,
          404,
        );
        assert.equal(
          (await request(`${drafts}/${redundant.id}`, reviewer, 'DELETE', { revision: 1 })).status,
          200,
        );
        assert.equal(
          (
            await request(`${drafts}/${reason.id}`, reviewer, 'PUT', {
              revision: 1,
              body: 'Explain the destination in the notes',
            })
          ).status,
          200,
        );
        assert.deepEqual((await detail(owner)).draftComments, []);
        assert.deepEqual((await detail(owner)).comments, []);
        assert.deepEqual(
          (await detail(other)).draftComments.map(({ id }: { id: string }) => id),
          [privateDraft.id],
        );
        assert.equal((await returnReport(1, owner)).status, 403);

        await database.query(
          "ALTER TABLE report_events ADD CONSTRAINT test_reject_return CHECK (event_type <> 'returned') NOT VALID",
        );
        try {
          assert.equal((await returnReport(1)).status, 500);
          const intact = await detail(reviewer);
          assert.equal(intact.revision, 1);
          assert.equal(intact.status, 'submitted');
          assert.equal(intact.draftComments.length, 2);
          assert.deepEqual(intact.comments, []);
        } finally {
          await database.query('ALTER TABLE report_events DROP CONSTRAINT test_reject_return');
        }
        assert.equal((await returnReport(0)).status, 409);

        const lock = database.createQueryRunner();
        let decisions: Promise<Response[]>;
        let waiting = 0;
        try {
          await lock.startTransaction();
          await lock.query('SELECT id FROM reports WHERE id = $1 FOR UPDATE', [id]);
          const first = returnReport(1);
          await waitForLocks(1);
          decisions = Promise.all([first, returnReport(1, other)]);
          waiting = await waitForLocks(2);
        } finally {
          if (lock.isTransactionActive) await lock.rollbackTransaction();
          await lock.release();
        }
        assert.equal(waiting, 2, 'both returns waited for the report row');
        assert.deepEqual(
          (await decisions).map(({ status }) => status),
          [201, 409],
          'only the first return commits',
        );
        const returned = await detail(owner);
        assert.equal(returned.status, 'returned');
        assert.equal(returned.revision, 2);
        const compareIds = (a: string, b: string) => a.localeCompare(b);
        assert.deepEqual(
          returned.comments.map(({ id }: { id: string }) => id).sort(compareIds),
          [note.id, reason.id].sort(compareIds),
          'only the returning accountant’s drafts are published',
        );
        assert.equal(
          new Set(returned.comments.map(({ publishedAt }: { publishedAt: string }) => publishedAt))
            .size,
          1,
        );
        assert.equal(returned.unresolvedCommentCount, 2);
        assert.equal((await read(id, other)).status, 404);
        const queue = await (await request('', other)).json();
        assert.ok(!queue.some((entry: { id: string }) => entry.id === id));
        const archived = await (await request('/archived-draft-comments', other)).json();
        assert.deepEqual(
          archived
            .filter((item: { reportId: string }) => item.reportId === id)
            .map(({ id }: { id: string }) => id),
          [privateDraft.id],
        );
        assert.equal((await request('/archived-draft-comments', owner)).status, 403);
        assert.deepEqual(
          await database.query(
            "SELECT event_type FROM report_events WHERE report_id = $1 AND event_type = 'returned'",
            [id],
          ),
          [{ event_type: 'returned' }],
        );
      },
    );

    await t.test(
      'keeps expense context and requires each published comment to be addressed before resubmission',
      async () => {
        const { id } = await (await request('', owner, 'POST', trip)).json();
        const path = `/${id}`;
        const reviewer = tokens[2];
        const detail = async (token: string) => (await read(id, token)).json();
        const queueItem = async () =>
          (await (await request('', owner)).json()).find((item: { id: string }) => item.id === id);
        const expenseResponse = await request(`${path}/expenses`, owner, 'POST', expense);
        assert.equal(expenseResponse.status, 201);
        const line = await expenseResponse.json();
        assert.equal((await request(`${path}/submit`, owner, 'POST')).status, 201);
        const addComment = async (body: string, expenseId?: string) => {
          const response = await request(`${path}/draft-comments`, reviewer, 'POST', {
            revision: 1,
            body,
            expenseId,
          });
          assert.equal(response.status, 201);
          return (await response.json()).id as string;
        };
        const expenseComment = await addComment('Remove the refunded line', line.id);
        const tripComment = await addComment('Explain the trip');
        const respond = (commentId: string, token: string, body: object) =>
          request(`${path}/comments/${commentId}/response`, token, 'PUT', body);
        assert.equal((await respond(expenseComment, owner, { resolved: true })).status, 409);
        assert.equal(
          (await request(`${path}/return`, reviewer, 'POST', { revision: 1 })).status,
          201,
        );
        assert.equal((await queueItem()).unresolvedCommentCount, 2);
        assert.equal(
          (await respond(tripComment, tokens[0], { responseText: 'Wrong owner' })).status,
          404,
        );
        assert.equal(
          (await respond(tripComment, reviewer, { responseText: 'Wrong role' })).status,
          403,
        );
        assert.equal((await respond(tripComment, owner, { responseText: '  ' })).status, 400);
        assert.equal((await request(`${path}/expenses/${line.id}`, owner, 'DELETE')).status, 200);
        assert.equal((await respond(expenseComment, owner, { resolved: true })).status, 200);
        assert.equal((await queueItem()).unresolvedCommentCount, 1);
        assert.equal(
          (await request(path, owner, 'PUT', { ...trip, notes: 'Saved before resubmission' }))
            .status,
          200,
        );

        const blocked = await request(`${path}/submit`, owner, 'POST');
        assert.equal(blocked.status, 409, 'an unaddressed published comment blocks submission');
        assert.match((await blocked.json()).message, /Address all published comments/);
        const corrected = await detail(owner);
        assert.equal(corrected.notes, 'Saved before resubmission');
        assert.equal(corrected.expenses.length, 0);
        assert.equal(
          corrected.comments.find(({ id }: { id: string }) => id === expenseComment)
            .expenseDescription,
          expense.description,
        );
        assert.equal(
          (await respond(tripComment, owner, { responseText: '  Client meeting  ' })).status,
          200,
        );
        assert.equal((await queueItem()).unresolvedCommentCount, 0);
        assert.equal((await request(`${path}/submit`, owner, 'POST')).status, 201);
        const resubmitted = await detail(tokens[3]);
        assert.equal(resubmitted.assigneeId, ownerIds[2]);
        assert.equal(
          resubmitted.comments.find(({ id }: { id: string }) => id === tripComment).responseText,
          'Client meeting',
        );
        assert.ok(
          resubmitted.comments.find(({ id }: { id: string }) => id === expenseComment).resolvedAt,
        );
        assert.deepEqual(resubmitted.draftComments, []);
        assert.equal((await respond(tripComment, owner, { responseText: 'Too late' })).status, 409);
        assert.equal(
          (await request(`${path}/return`, tokens[3], 'POST', { revision: 1 })).status,
          409,
        );
      },
    );

    await t.test(
      'assigns the accountant who last returned the report on resubmission',
      async () => {
        const report = await (await request('', owner, 'POST', trip)).json();
        const id = report.id;
        assert.equal((await request(`/${id}/submit`, owner, 'POST')).status, 201);
        // The return endpoint is covered separately. Use the resulting status and audit records here.
        await database.query("UPDATE reports SET status = 'returned', revision = 2 WHERE id = $1", [
          id,
        ]);
        await database.query(
          `
        INSERT INTO report_events (report_id, actor_id, event_type, recorded_at)
        VALUES ($1, $2, 'returned', '2020-01-01'), ($1, $3, 'returned', '2020-01-02')
      `,
          [id, ownerIds[2], ownerIds[3]],
        );
        assert.equal((await request(`/${id}/submit`, owner, 'POST')).status, 201);
        const assigned = await (await read(id, tokens[2])).json();
        assert.equal(assigned.assigneeId, ownerIds[3]);
        assert.equal(assigned.assigneeEmail, accountants[1]);
      },
    );

    await t.test(
      'converts to GBP, reuses cached rates on repeated requests, and rounds amounts',
      async () => {
        const report = await (await request('', owner, 'POST', trip)).json();
        const path = `/${report.id}`;
        const add = async (currency: string) => {
          const response = await request(`${path}/expenses`, owner, 'POST', {
            ...expense,
            amount: '40.50',
            currency,
          });
          assert.equal(response.status, 201);
          return (await response.json()).id as string;
        };
        const get = async () => (await read(report.id, owner)).json();
        assert.equal((await get()).totalPence, '0');
        const first = await add('BYN');
        const second = await add('BYN');
        assert.deepEqual(rateRequests, [`BYN:${today}`]);
        const rounded = await get();
        assert.deepEqual(
          rounded.expenses.map((line: { pence: string }) => line.pence),
          ['1013', '1013'],
        );
        assert.equal(rounded.totalPence, '2026', 'sum of rounded line amounts');

        const update = (id: string, values: object) =>
          request(`${path}/expenses/${id}`, owner, 'PUT', {
            ...expense,
            amount: '20.50',
            currency: 'BYN',
            ...values,
          });
        assert.equal((await update(first, {})).status, 200);
        const refunded = await get();
        const refundedLine = refunded.expenses.find((line: { id: string }) => line.id === first);
        assert.equal(refundedLine.amount, '20.50');
        assert.equal(refundedLine.rate, '0.25');
        assert.equal(refundedLine.pence, '513');
        assert.equal(refunded.totalPence, '1526');
        assert.equal(rateRequests.length, 1, 'a refund does not fetch another rate');
        assert.equal((await request(`${path}/expenses/${second}`, owner, 'DELETE')).status, 200);
        assert.equal((await get()).totalPence, '513');

        await database.query("UPDATE expenses SET created_on = '2026-03-08' WHERE id = $1", [
          first,
        ]);
        assert.equal((await update(first, { currency: 'EUR' })).status, 200);
        const temporarilyUnavailable = await add('USD');
        const awaiting = await get();
        assert.equal(
          awaiting.expenses.find((line: { id: string }) => line.id === first).pendingReason,
          'missing',
        );
        assert.equal(
          awaiting.expenses.find((line: { id: string }) => line.id === temporarilyUnavailable)
            .pendingReason,
          'unavailable',
        );
        assert.equal(awaiting.totalPence, null);
        await database.query(
          `
        INSERT INTO attachments (expense_id, storage_key, original_name, media_type, size_bytes)
        VALUES ($1, 'fx-fixture.pdf', 'fixture.pdf', 'application/pdf', 100)
      `,
          [first],
        );

        assert.equal((await request(`${path}/submit`, owner, 'POST')).status, 409);
        assert.equal((await get()).status, 'draft');
        euroStatus = 200;
        dollarStatus = 200;
        const needsConfirmation = await request(`${path}/submit`, owner, 'POST');
        assert.equal(needsConfirmation.status, 409);
        assert.match((await needsConfirmation.json()).message, /Review the GBP total/);
        const converted = await get();
        const weekend = converted.expenses.find((line: { id: string }) => line.id === first);
        assert.equal(weekend.requestedDate, '2026-03-08');
        assert.equal(weekend.rateDate, '2026-03-06');
        assert.equal(weekend.rate, '0.25');
        assert.equal(converted.totalPence, '1526');
        assert.deepEqual(
          await database.query('SELECT expense_id FROM attachments WHERE expense_id = $1', [first]),
          [{ expense_id: first }],
        );
        assert.equal((await request(`${path}/submit`, owner, 'POST')).status, 201);
      },
    );

    for (const [index, ownerId] of ownerIds.slice(0, 2).entries()) {
      for (const status of ['draft', 'submitted', 'returned', 'approved']) {
        const [{ id }] = await database.query<{ id: string }[]>(
          'INSERT INTO reports (owner_id, status) VALUES ($1, $2) RETURNING id',
          [ownerId, status],
        );
        assert.equal((await read(id)).status, 401);
        assert.equal((await read(id, tokens[index])).status, 200);
        assert.equal((await read(id, tokens[1 - index])).status, 404, 'another employee');
        for (const token of tokens.slice(2)) {
          const expected = status === 'submitted' || status === 'approved' ? 200 : 404;
          assert.equal((await read(id, token)).status, expected, `accountant reading ${status}`);
        }
      }
    }
  } finally {
    await app.close();
  }

  await t.test(
    'limits only sign-in before credential lookup and recovers after the window',
    async (t) => {
      const app = await createApi('2', '2000');
      t.after(() => app.close());
      app.set('trust proxy', trustedProxySetting(new ConfigService({ TRUSTED_PROXY_IPS: '' })));
      await app.listen(0, '127.0.0.1');
      const base = await app.getUrl();
      const authentication = t.mock.method(app.get(AccountsService), 'authenticate');
      t.mock.timers.enable({ apis: ['Date'] });

      const signIn = (value: string, headers?: Record<string, string>) =>
        fetch(`${base}/auth/sign-in`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({ email: employees[0], password: value }),
        });

      const first = await signIn(password);
      assert.equal(first.status, 200);
      const { token } = (await first.json()) as { token: string };
      const attempts = await Promise.all([
        signIn('incorrect', { 'X-Forwarded-For': '198.51.100.10' }),
        signIn('incorrect', { 'X-Forwarded-For': '198.51.100.11' }),
      ]);
      assert.deepEqual(
        attempts.map(({ status }) => status).sort((left, right) => left - right),
        [401, 429],
      );
      assert.equal(attempts.find(({ status }) => status === 429)?.headers.get('Retry-After'), '2');
      t.mock.timers.tick(1000);
      assert.equal((await signIn(password, { 'X-Real-IP': '198.51.100.12' })).status, 429);
      assert.equal(authentication.mock.callCount(), 2);

      const account = await fetch(`${base}/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(account.status, 200);
      assert.equal((await account.json()).email, employees[0]);

      t.mock.timers.tick(1000);
      assert.equal((await signIn(password)).status, 200);
      assert.equal(authentication.mock.callCount(), 3);
    },
  );

  await t.test('uses the first untrusted IP in the configured proxy chain', async (t) => {
    const app = await createApi('1', '60000');
    t.after(() => app.close());
    app.set(
      'trust proxy',
      trustedProxySetting(new ConfigService({ TRUSTED_PROXY_IPS: '127.0.0.1, 192.0.2.10' })),
    );
    await app.listen(0, '127.0.0.1');
    const base = await app.getUrl();
    const authentication = t.mock.method(app.get(AccountsService), 'authenticate');
    const signIn = (forwardedFor: string) =>
      fetch(`${base}/auth/sign-in`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': forwardedFor },
        body: JSON.stringify({ email: employees[0], password }),
      });

    assert.equal((await signIn('198.51.100.1, 203.0.113.1, 192.0.2.10')).status, 200);
    assert.equal((await signIn('198.51.100.2, 203.0.113.1, 192.0.2.10')).status, 429);
    assert.equal(authentication.mock.callCount(), 1);
    assert.equal((await signIn('198.51.100.2, 203.0.113.2, 192.0.2.10')).status, 200);
    assert.equal(authentication.mock.callCount(), 2);
  });
});
