import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { databaseOptions } from '../src/database/options';
import { configureApiHttp } from '../src/main';

void test('API health checks over HTTP', async (t) => {
  const settings = databaseOptions(new ConfigService(), 'TEST_DB');
  const buildVersion = 'a4d39e630625b7c815ff60af77e961f85d194998';
  // AppModule uses the API's DB_* settings within this isolated test process.
  Object.assign(process.env, {
    DB_HOST: settings.host,
    DB_PORT: String(settings.port),
    DB_NAME: settings.database,
    DB_USER: settings.username,
    DB_PASSWORD: settings.password,
    BUILD_VERSION: buildVersion,
  });
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: false,
    abortOnError: false,
  });
  t.after(() => app.close());
  configureApiHttp(app);
  await app.listen(0, '127.0.0.1');
  const url = new URL('/api/health', await app.getUrl());
  const readyRoutes = [url.pathname, `${url.pathname}/ready`];
  const liveRoute = `${url.pathname}/live`;
  const versionRoute = `${url.pathname}/version`;

  await t.test('sends content protection headers on successful and error responses', async () => {
    for (const [route, status] of [
      [liveRoute, 200],
      ['/api/missing', 404],
    ] as const) {
      const response = await fetch(new URL(route, url));
      assert.equal(response.status, status);
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
      assert.match(response.headers.get('content-security-policy') ?? '', /default-src 'none'/);
      assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
      await response.body?.cancel();
    }
  });

  async function expectOk(route: string, body: object): Promise<void> {
    const response = await fetch(new URL(route, url));
    assert.equal(response.status, 200, route);
    assert.deepEqual(await response.json(), body, route);
  }

  await t.test('returns HTTP 200 on all routes when the database is available', async () => {
    for (const route of [...readyRoutes, liveRoute]) {
      await expectOk(route, { status: 'ok' });
    }
    await expectOk(versionRoute, { version: buildVersion });
  });

  await t.test(
    'returns HTTP 503 only on readiness routes when the database fails after startup',
    async (scenario) => {
      const database = app.get(DataSource);
      const query = scenario.mock.method(database, 'query', async () => {
        throw new Error('Simulated PostgreSQL connection failure');
      });
      process.env.BUILD_VERSION = 'changed-after-startup';
      scenario.after(() => {
        process.env.BUILD_VERSION = buildVersion;
      });

      for (const route of readyRoutes) {
        const response = await fetch(new URL(route, url));
        assert.equal(response.status, 503, route);
        assert.deepEqual(
          await response.json(),
          {
            statusCode: 503,
            message: 'The database is unavailable.',
            error: 'Service Unavailable',
          },
          route,
        );
      }
      await expectOk(liveRoute, { status: 'ok' });
      await expectOk(versionRoute, { version: buildVersion });
      assert.deepEqual(
        query.mock.calls.map(({ arguments: args }) => args),
        [['SELECT 1'], ['SELECT 1']],
      );
    },
  );

  await t.test(
    'returns HTTP 200 on both readiness routes after the database recovers',
    async () => {
      for (const route of readyRoutes) {
        await expectOk(route, { status: 'ok' });
      }
    },
  );
});
