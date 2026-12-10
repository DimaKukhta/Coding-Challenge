import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { DataSource, QueryFailedError } from 'typeorm';
import { developmentAccounts, seedDevelopmentAccounts } from './accounts/dev-accounts';
import { AppModule } from './app.module';
import { portSetting, trustedProxySetting } from './config/environment';

export function configureApiHttp(app: NestExpressApplication): void {
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"], baseUri: ["'none'"] },
      },
      // The public HTTPS proxy sets HSTS for both the web app and API.
      strictTransportSecurity: false,
    }),
  );
  app.setGlobalPrefix('api');
}

async function main(): Promise<void> {
  const config = new ConfigService();
  const port = portSetting(config, 'PORT', '3000');
  const trustedProxies = trustedProxySetting(config);
  const accounts = developmentAccounts(config);
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  try {
    await seedDevelopmentAccounts(app.get(DataSource), accounts);
    app.set('trust proxy', trustedProxies);
    configureApiHttp(app);
    app.enableShutdownHooks();
    await app.listen(port, '127.0.0.1');
  } catch (error) {
    await app.close();
    throw error;
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(
      error instanceof QueryFailedError
        ? 'Could not initialize development accounts. Check the PostgreSQL migrations.'
        : error,
    );
    process.exitCode = 1;
  });
}
