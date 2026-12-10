import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { ConfigService } from '@nestjs/config';
import {
  portSetting,
  signInRateLimitSettings,
  trustedProxySetting,
} from '../src/config/environment';
import { databaseOptions } from '../src/database/options';

const db = {
  DB_HOST: '127.0.0.1',
  DB_PORT: '5432',
  DB_NAME: 'travel_expenses',
  DB_USER: 'employee',
  DB_PASSWORD: 'config-test-fixture-secret',
};

// This test file runs in its own Node process and supplies its own fixtures.
for (const key of Object.keys(process.env)) {
  if (
    key === 'PORT' ||
    key === 'TRUSTED_PROXY_IPS' ||
    /^(?:(?:TEST_)?DB_|SIGN_IN_RATE_)/.test(key)
  ) {
    delete process.env[key];
  }
}

void test('validates required database settings and port ranges without connecting', () => {
  for (const key of Object.keys(db)) {
    const config = new ConfigService({ ...db, [key]: undefined });
    assert.throws(() => databaseOptions(config), new RegExp(key));
  }
  for (const invalidPort of ['0', '65536', '12.5', 'abc', '']) {
    assert.throws(
      () => databaseOptions(new ConfigService({ ...db, DB_PORT: invalidPort })),
      /DB_PORT/,
    );
    assert.throws(
      () => portSetting(new ConfigService({ PORT: invalidPort }), 'PORT', '3000'),
      /^Error: PORT/,
    );
  }
  assert.equal(portSetting(new ConfigService(), 'PORT', '3000'), 3000);
  assert.equal(portSetting(new ConfigService({ PORT: '65535' }), 'PORT'), 65535);
});

void test('requires test database settings independently of DB_*', () => {
  const testDb = {
    TEST_DB_HOST: '127.0.0.1',
    TEST_DB_PORT: '5433',
    TEST_DB_NAME: 'travel_expenses_test',
    TEST_DB_USER: 'test_user',
    TEST_DB_PASSWORD: 'test_password',
  };
  const config = new ConfigService({ ...testDb, DB_PORT: 'invalid' });
  assert.equal(databaseOptions(config, 'TEST_DB').port, 5433);
  for (const key of Object.keys(testDb)) {
    const incomplete = new ConfigService({ ...db, ...testDb, [key]: undefined });
    assert.throws(() => databaseOptions(incomplete, 'TEST_DB'), new RegExp(key));
  }
  assert.throws(
    () => databaseOptions(new ConfigService({ ...db, ...testDb, TEST_DB_PORT: '12.5' }), 'TEST_DB'),
    /TEST_DB_PORT/,
  );
});

void test('validates sign-in limits and explicit trusted proxy addresses', () => {
  const defaults = new ConfigService();
  assert.deepEqual(signInRateLimitSettings(defaults), { limit: 10, ttl: 60_000 });
  assert.equal(trustedProxySetting(defaults), false);
  assert.deepEqual(
    signInRateLimitSettings(
      new ConfigService({ SIGN_IN_RATE_LIMIT: '3', SIGN_IN_RATE_WINDOW_MS: '1500' }),
    ),
    { limit: 3, ttl: 1500 },
  );
  for (const key of ['SIGN_IN_RATE_LIMIT', 'SIGN_IN_RATE_WINDOW_MS']) {
    for (const value of ['', '0', '-1', '1.5', 'Infinity', '9007199254740992']) {
      const config = new ConfigService({ [key]: value });
      assert.throws(() => signInRateLimitSettings(config), new RegExp(key));
    }
  }
  assert.equal(trustedProxySetting(new ConfigService({ TRUSTED_PROXY_IPS: '' })), false);
  assert.deepEqual(
    trustedProxySetting(new ConfigService({ TRUSTED_PROXY_IPS: '127.0.0.1, 2001:db8::1' })),
    ['127.0.0.1', '2001:db8::1'],
  );
  for (const value of ['true', '1', 'loopback', '0.0.0.0/0', '127.0.0.1,', 'fe80::1%eth0']) {
    assert.throws(
      () => trustedProxySetting(new ConfigService({ TRUSTED_PROXY_IPS: value })),
      /TRUSTED_PROXY_IPS/,
    );
  }
});

void test('uses environment settings over .env values for the API and CLI', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'travel-expenses-config-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const fixture = { ...db, PORT: '3000' };
  writeFileSync(
    join(cwd, '.env'),
    Object.entries(fixture)
      .map(([name, value]) => `${name}=${value}\n`)
      .join(''),
  );

  const script = `
    const { ConfigService } = require(process.argv[1]);
    const { portSetting } = require(process.argv[2]);
    const { default: dataSource } = require(process.argv[3]);
    console.log(JSON.stringify({
      port: portSetting(new ConfigService(), 'PORT', '3000'),
      dbPort: dataSource.options.port,
    }));
  `;
  const args = [
    '--env-file=.env',
    '-e',
    script,
    require.resolve('@nestjs/config'),
    require.resolve('../src/config/environment'),
    require.resolve('../src/database/data-source'),
  ];

  function run(env: Record<string, string>) {
    const result = spawnSync(process.execPath, args, { cwd, env, encoding: 'utf8' });
    assert.ifError(result.error);
    return result;
  }

  const fileOnly = run({});
  assert.equal(fileOnly.status, 0, fileOnly.stderr);
  assert.deepEqual(JSON.parse(fileOnly.stdout), { port: 3000, dbPort: 5432 });

  const overrides = run({ PORT: '3010', DB_PORT: '5434' });
  assert.equal(overrides.status, 0, overrides.stderr);
  assert.deepEqual(JSON.parse(overrides.stdout), { port: 3010, dbPort: 5434 });

  const emptyPort = run({ PORT: '' });
  assert.equal(emptyPort.status, 1);
  assert.match(emptyPort.stderr, /Error: PORT /);
  const emptyPassword = run({ DB_PASSWORD: '' });
  assert.equal(emptyPassword.status, 1);
  assert.match(emptyPassword.stderr, /DB_PASSWORD is required/);
  assert.doesNotMatch(emptyPassword.stderr, /config-test-fixture-secret/);
});
