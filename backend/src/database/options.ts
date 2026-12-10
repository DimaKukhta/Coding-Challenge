import type { ConfigService } from '@nestjs/config';
import type { DataSourceOptions } from 'typeorm';
import { SessionEntity } from '../access/entity/session.entity';
import { AccountEntity } from '../accounts/entity/account.entity';
import { portSetting, requiredSetting } from '../config/environment';
import { AttachmentEntity } from '../reports/entity/attachment.entity';
import { ExchangeRateEntity } from '../reports/entity/exchange-rate.entity';
import { ExpenseEntity } from '../reports/entity/expense.entity';
import { ReportEventEntity } from '../reports/entity/report-event.entity';
import { ReportEntity } from '../reports/entity/report.entity';
import { ReviewCommentEntity } from '../reports/entity/review-comment.entity';

const { types: pgTypes } = require('pg') as {
  types: {
    builtins: { DATE: number };
    getTypeParser(oid: number, format: 'text' | 'binary'): (value: string) => unknown;
  };
};

export function databaseOptions(
  config: ConfigService,
  prefix: 'DB' | 'TEST_DB' = 'DB',
  schema = 'public',
) {
  return {
    type: 'postgres',
    host: requiredSetting(config, `${prefix}_HOST`),
    port: portSetting(config, `${prefix}_PORT`),
    database: requiredSetting(config, `${prefix}_NAME`),
    username: requiredSetting(config, `${prefix}_USER`),
    password: requiredSetting(config, `${prefix}_PASSWORD`),
    schema,
    extra: {
      options: `-c search_path=${schema}`,
      types: {
        getTypeParser(oid: number, format: 'text' | 'binary') {
          // A calendar date must survive even if the server's local time zone skipped that day.
          if (oid === pgTypes.builtins.DATE && format === 'text') return (value: string) => value;
          return pgTypes.getTypeParser(oid, format);
        },
      },
    },
    synchronize: false,
    migrationsRun: false,
    uuidExtension: 'pgcrypto',
    // PostgreSQL provides gen_random_uuid() natively.
    installExtensions: false,
    entities: [
      AccountEntity,
      SessionEntity,
      ReportEntity,
      ExpenseEntity,
      AttachmentEntity,
      ReviewCommentEntity,
      ReportEventEntity,
      ExchangeRateEntity,
    ],
    migrations: [`${__dirname}/migrations/**/*.js`],
  } satisfies DataSourceOptions;
}
