import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { ConfigService } from '@nestjs/config';
import { DataSource, QueryFailedError } from 'typeorm';
import { databaseOptions } from '../src/database/options';

const userId = 'c533c94c-6671-461f-af32-fb51d874d746';
const otherUserId = 'c23cce91-36de-47c7-b61e-7250d186154a';
const reportId = 'ff04f6aa-2078-41cd-a329-0e47197b6fc0';
const expenseId = '1c906534-ef7e-4675-95e3-1c6048778f1b';
const unknownId = 'a4d48d78-5992-4948-af16-9792c3263fb3';

const insertReport = 'INSERT INTO reports (id, owner_id) VALUES ($1, $2)';
const insertExpense = `
  INSERT INTO expenses (id, report_id, paid_on, description, original_amount, original_currency, created_on)
  VALUES ($1, $2, '2026-01-21', 'Train', '40.50', 'BYN', '2026-01-21')
`;
const insertAttachment = `
  INSERT INTO attachments (expense_id, storage_key, original_name, media_type, size_bytes)
  VALUES ($1, 'receipt.pdf', 'train.pdf', 'application/pdf', 1024)
`;

function isPostgresError(code: string): (error: unknown) => boolean {
  return (error) => error instanceof QueryFailedError && error.driverError.code === code;
}

void test('Initial migration and required relationships in PostgreSQL', async (t) => {
  const schema = `test_${randomUUID().replaceAll('-', '')}`;
  const config = new ConfigService();
  const admin = await new DataSource(databaseOptions(config, 'TEST_DB')).initialize();
  const database = new DataSource(databaseOptions(config, 'TEST_DB', schema));
  let createdSchema = false;
  t.after(async () => {
    try {
      if (database.isInitialized) {
        await database.destroy();
      }
    } finally {
      try {
        if (createdSchema) {
          await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
        }
      } finally {
        await admin.destroy();
      }
    }
  });
  await admin.query(`CREATE SCHEMA "${schema}"`);
  createdSchema = true;
  await database.initialize();

  await t.test('creates the schema from scratch and can be run again', async () => {
    assert.deepEqual(await database.query('SELECT current_schema()'), [{ current_schema: schema }]);
    assert.deepEqual(
      await database.query('SELECT tablename FROM pg_tables WHERE schemaname = $1', [schema]),
      [],
    );
    assert.equal((await database.runMigrations()).length, 3);
    assert.deepEqual(await database.runMigrations(), []);
    const tables = await database.query<{ tablename: string }[]>(
      'SELECT tablename FROM pg_tables WHERE schemaname = $1 ORDER BY tablename',
      [schema],
    );
    assert.deepEqual(
      tables.map(({ tablename }) => tablename),
      [
        'account_sessions',
        'attachments',
        'exchange_rate_cache',
        'expenses',
        'migrations',
        'report_events',
        'reports',
        'review_comments',
        'users',
      ],
    );
  });

  await t.test('matches entity metadata to the migrated schema', async () => {
    const diff = await database.driver.createSchemaBuilder().log();
    assert.deepEqual(
      diff.upQueries.map(({ query }) => query),
      [],
    );
  });

  await t.test('links an attachment to its expense, report, and specified owner', async () => {
    await database.query(
      `
      INSERT INTO users (id, email, password_hash, role, office_timezone)
      VALUES
        ($1, 'minsk@example.test', 'fixture-hash', 'employee', 'Europe/Minsk'),
        ($2, 'london@example.test', 'fixture-hash', 'employee', 'Europe/London')
    `,
      [userId, otherUserId],
    );
    await database.query(insertReport, [reportId, userId]);
    await database.query(insertExpense, [expenseId, reportId]);
    await database.query(insertAttachment, [expenseId]);
    assert.deepEqual(
      await database.query(`
      SELECT users.id AS owner_id, reports.id AS report_id, expenses.id AS expense_id,
             attachments.original_name
      FROM attachments
      JOIN expenses ON expenses.id = attachments.expense_id
      JOIN reports ON reports.id = expenses.report_id
      JOIN users ON users.id = reports.owner_id
    `),
      [
        {
          owner_id: userId,
          report_id: reportId,
          expense_id: expenseId,
          original_name: 'train.pdf',
        },
      ],
    );
  });

  await t.test('PostgreSQL rejects missing parents at every level', async () => {
    const invalidInserts = [
      { query: insertReport, prefix: [randomUUID()] },
      { query: insertExpense, prefix: [randomUUID()] },
      {
        query: insertAttachment.replace("'receipt.pdf'", "'invalid.pdf'"),
        prefix: [],
      },
    ];
    for (const { query, prefix } of invalidInserts) {
      await assert.rejects(database.query(query, [...prefix, null]), isPostgresError('23502'));
      await assert.rejects(database.query(query, [...prefix, unknownId]), isPostgresError('23503'));
    }
  });
});
