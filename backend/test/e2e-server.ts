import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DataSource } from 'typeorm';
import { createAccount, type AccountDetails } from '../src/accounts/accounts';
import { databaseOptions } from '../src/database/options';
import { configureApiHttp } from '../src/main';
import { ReportsModule } from '../src/reports/reports.module';

export async function startE2eApi(accounts: AccountDetails[], password: string) {
  const config = new ConfigService();
  const schema = `e2e_${randomUUID().replaceAll('-', '')}`;
  const admin = new DataSource(databaseOptions(config, 'TEST_DB'));
  const database = new DataSource(databaseOptions(config, 'TEST_DB', schema));
  const receiptDirectory = await mkdtemp(join(tmpdir(), 'travel-e2e-receipts-'));
  const previousDirectory = process.env.RECEIPT_STORAGE_DIR;
  process.env.RECEIPT_STORAGE_DIR = receiptDirectory;
  let app: NestExpressApplication | undefined;

  async function close() {
    try {
      try {
        await app?.close();
      } finally {
        try {
          if (database.isInitialized) await database.destroy();
        } finally {
          if (admin.isInitialized) {
            try {
              await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
            } finally {
              await admin.destroy();
            }
          }
        }
      }
    } finally {
      if (previousDirectory === undefined) delete process.env.RECEIPT_STORAGE_DIR;
      else process.env.RECEIPT_STORAGE_DIR = previousDirectory;
      await rm(receiptDirectory, { recursive: true, force: true });
    }
  }

  try {
    await admin.initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await database.initialize();
    await database.runMigrations();
    for (const account of accounts) {
      await createAccount(database.manager, { ...account, password });
    }

    @Global()
    @Module({
      providers: [{ provide: DataSource, useValue: database }],
      exports: [DataSource],
    })
    class TestDatabaseModule {}

    @Module({ imports: [TestDatabaseModule, ReportsModule] })
    class TestModule {}

    app = await NestFactory.create<NestExpressApplication>(TestModule, {
      logger: false,
      abortOnError: false,
    });
    configureApiHttp(app);
    await app.listen(0, '127.0.0.1');
    return { url: await app.getUrl(), close };
  } catch (error) {
    await close();
    throw error;
  }
}
