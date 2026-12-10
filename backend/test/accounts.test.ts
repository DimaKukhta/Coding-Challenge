import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { createAccount } from '../src/accounts/accounts';
import { developmentAccounts, seedDevelopmentAccounts } from '../src/accounts/dev-accounts';
import { verifyPassword } from '../src/accounts/password';
import { databaseOptions } from '../src/database/options';

const employeeEmail = 'employee@example.test';
const accountantEmail = 'accountant@example.test';
const firstPassword = 'fixtures-first-password';
const secondPassword = 'fixtures-second-password';

interface AccountRow {
  id: string;
  email: string;
  password_hash: string;
  role: string;
  office_timezone: string;
}

void test('Account creation and development account seeding in PostgreSQL', async (t) => {
  const config = new ConfigService();
  const schema = `test_${randomUUID().replaceAll('-', '')}`;
  const testDatabaseOptions = databaseOptions(config, 'TEST_DB');
  const admin = await new DataSource(testDatabaseOptions).initialize();
  const database = new DataSource(databaseOptions(config, 'TEST_DB', schema));
  let schemaCreated = false;
  t.after(async () => {
    try {
      if (database.isInitialized) {
        await database.destroy();
      }
      if (schemaCreated) {
        await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
      }
    } finally {
      await admin.destroy();
    }
  });
  await admin.query(`CREATE SCHEMA "${schema}"`);
  schemaCreated = true;
  await database.initialize();
  assert.deepEqual(await database.query('SELECT current_schema()'), [{ current_schema: schema }]);
  await database.runMigrations();

  const databaseName = testDatabaseOptions.database;
  const devEnvironment = {
    ENABLE_DEV_ACCOUNTS: 'true',
    NODE_ENV: 'development',
    DEV_ACCOUNTS_DB_HOST: testDatabaseOptions.host,
    DEV_ACCOUNTS_DB_PORT: String(testDatabaseOptions.port),
    DEV_ACCOUNTS_DB_NAME: databaseName,
    DB_HOST: testDatabaseOptions.host,
    DB_PORT: String(testDatabaseOptions.port),
    DB_NAME: databaseName,
    DEFAULT_EMPLOYEE_EMAIL: ' Employee@Example.Test ',
    DEFAULT_EMPLOYEE_PASSWORD: firstPassword,
    DEFAULT_ACCOUNTANT_EMAIL: accountantEmail,
    DEFAULT_ACCOUNTANT_PASSWORD: secondPassword,
  };
  const accounts = () => database.query<AccountRow[]>('SELECT * FROM users ORDER BY email');
  const seed = async (overrides: Record<string, string> = {}) => {
    const seedConfig = new ConfigService({ ...devEnvironment, ...overrides });
    await seedDevelopmentAccounts(database, developmentAccounts(seedConfig));
  };
  const reset = () => database.query('TRUNCATE users CASCADE');

  await t.test('stores the role, office, and password hash for a regular account', async () => {
    await createAccount(database.manager, {
      email: employeeEmail,
      role: 'employee',
      office: 'Europe/Minsk',
      password: firstPassword,
    });
    const [account] = await accounts();
    assert.equal(account.email, employeeEmail);
    assert.equal(account.role, 'employee');
    assert.equal(account.office_timezone, 'Europe/Minsk');
    assert.notEqual(account.password_hash, firstPassword);
    assert.equal(await verifyPassword(firstPassword, account.password_hash), true);
    assert.equal(await verifyPassword(secondPassword, account.password_hash), false);
    await assert.rejects(
      createAccount(database.manager, {
        email: employeeEmail,
        role: 'accountant',
        office: 'Europe/London',
        password: secondPassword,
      }),
      /already exists/,
    );
    assert.deepEqual(await accounts(), [account]);
  });

  await t.test(
    'disables seeding by default and requires a dedicated development database',
    async () => {
      await reset();
      await seed({ ENABLE_DEV_ACCOUNTS: 'false' });
      await seed({ ENABLE_DEV_ACCOUNTS: '1' });
      const otherHost = testDatabaseOptions.host === 'other-host' ? 'different-host' : 'other-host';
      await assert.rejects(seed({ DEV_ACCOUNTS_DB_HOST: otherHost }), /DEV_ACCOUNTS_DB_HOST/);
      const otherPort = testDatabaseOptions.port === 5432 ? '5433' : '5432';
      await assert.rejects(seed({ DEV_ACCOUNTS_DB_PORT: otherPort }), /DEV_ACCOUNTS_DB_PORT/);
      await assert.rejects(seed({ DEV_ACCOUNTS_DB_HOST: '  ' }), /DEV_ACCOUNTS_DB_HOST/);
      await assert.rejects(seed({ DEV_ACCOUNTS_DB_PORT: 'invalid' }), /DEV_ACCOUNTS_DB_PORT/);
      await assert.rejects(seed({ DEV_ACCOUNTS_DB_NAME: '' }), /DEV_ACCOUNTS_DB_NAME/);
      const otherDatabase = databaseName === 'other_db' ? 'different_db' : 'other_db';
      await assert.rejects(seed({ DEV_ACCOUNTS_DB_NAME: otherDatabase }), /DEV_ACCOUNTS_DB_NAME/);
      await assert.rejects(seed({ NODE_ENV: 'production' }), /NODE_ENV=production/);
      assert.deepEqual(await accounts(), []);
    },
  );

  await t.test('seeds two accounts and preserves existing records on subsequent runs', async () => {
    await seed();
    const initial = await accounts();
    assert.deepEqual(
      initial.map(({ email, role, office_timezone }) => [email, role, office_timezone]),
      [
        [accountantEmail, 'accountant', 'Europe/London'],
        [employeeEmail, 'employee', 'Europe/London'],
      ],
    );
    assert.equal(await verifyPassword(secondPassword, initial[0].password_hash), true);
    assert.equal(await verifyPassword(firstPassword, initial[1].password_hash), true);

    await seed({
      DEFAULT_EMPLOYEE_PASSWORD: 'changed-employee',
      DEFAULT_ACCOUNTANT_PASSWORD: 'changed-accountant',
    });
    assert.deepEqual(await accounts(), initial);

    await database.query('DELETE FROM users WHERE email = $1', [accountantEmail]);
    await seed();
    const refilled = await accounts();
    assert.equal(refilled.length, 2);
    assert.equal(refilled[0].email, accountantEmail);
    assert.notEqual(refilled[0].id, initial[0].id);
    assert.deepEqual(refilled[1], initial[1]);
  });

  await t.test('rejects empty settings and duplicate email addresses before writing', async () => {
    await reset();
    for (const key of Object.keys(devEnvironment).filter((name) => name.startsWith('DEFAULT_'))) {
      await assert.rejects(seed({ [key]: '' }), new RegExp(key));
      assert.deepEqual(await accounts(), []);
    }
    await assert.rejects(
      seed({ DEFAULT_ACCOUNTANT_PASSWORD: '  \t' }),
      /DEFAULT_ACCOUNTANT_PASSWORD/,
    );
    await assert.rejects(seed({ DEFAULT_ACCOUNTANT_EMAIL: employeeEmail }), /must be different/);
    assert.deepEqual(await accounts(), []);
  });

  await t.test(
    'prevents partial seeding when the second account has a conflicting role',
    async () => {
      await createAccount(database.manager, {
        email: accountantEmail,
        role: 'employee',
        office: 'Europe/Minsk',
        password: firstPassword,
      });
      const initial = await accounts();
      await assert.rejects(seed(), /a different role/);
      assert.deepEqual(await accounts(), initial);
    },
  );

  await t.test('rolls back the first insert if the second insert fails', async () => {
    await reset();
    await database.query(`
      ALTER TABLE users ADD CONSTRAINT test_reject_accountant CHECK (role <> 'accountant')
    `);
    try {
      await assert.rejects(seed(), /test_reject_accountant/);
      assert.deepEqual(await accounts(), []);
    } finally {
      await database.query('ALTER TABLE users DROP CONSTRAINT test_reject_accountant');
    }
  });

  await t.test('creates one pair of accounts when seeding runs concurrently', async () => {
    await reset();
    await Promise.all([seed(), seed()]);
    assert.deepEqual(
      (await accounts()).map(({ email, role }) => [email, role]),
      [
        [accountantEmail, 'accountant'],
        [employeeEmail, 'employee'],
      ],
    );
  });
});

void test('rejects invalid roles and offices in the account CLI before connecting', () => {
  const entryPoint = require.resolve('../src/accounts/create-account');
  for (const [role, office, expected] of [
    ['administrator', 'Europe/London', /Role must be/],
    ['employee', 'UTC', /Office must be/],
  ] as const) {
    const result = spawnSync(
      process.execPath,
      [entryPoint, '--email', employeeEmail, '--role', role, '--office', office],
      { input: firstPassword, encoding: 'utf8' },
    );
    assert.ifError(result.error);
    assert.equal(result.status, 1);
    assert.match(result.stderr, expected);
    assert.doesNotMatch(result.stderr, /fixtures-first-password/);
  }
});
