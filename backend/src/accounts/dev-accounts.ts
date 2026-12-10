import type { ConfigService } from '@nestjs/config';
import { In, type DataSource } from 'typeorm';
import { portSetting, requiredSetting } from '../config/environment';
import {
  AccountInputError,
  insertAccount,
  parseEmail,
  parsePassword,
  type AccountCredentials,
} from './accounts';
import { AccountEntity } from './entity/account.entity';
import { hashPassword } from './password';

export function developmentAccounts(config: ConfigService): AccountCredentials[] {
  if (config.get('ENABLE_DEV_ACCOUNTS') !== 'true') {
    return [];
  }
  if (config.get('NODE_ENV') === 'production') {
    throw new AccountInputError('ENABLE_DEV_ACCOUNTS is not allowed when NODE_ENV=production.');
  }
  for (const field of ['HOST', 'NAME']) {
    const developmentKey = `DEV_ACCOUNTS_DB_${field}`;
    const databaseKey = `DB_${field}`;
    const target = requiredSetting(config, developmentKey);
    if (!target.trim() || target !== requiredSetting(config, databaseKey)) {
      throw new AccountInputError(
        `${developmentKey} must match ${databaseKey} for the dedicated development database.`,
      );
    }
  }
  if (portSetting(config, 'DEV_ACCOUNTS_DB_PORT') !== portSetting(config, 'DB_PORT')) {
    throw new AccountInputError(
      'DEV_ACCOUNTS_DB_PORT must match DB_PORT for the dedicated development database.',
    );
  }

  const accounts = (['employee', 'accountant'] as const).map((role): AccountCredentials => {
    const emailKey = `DEFAULT_${role.toUpperCase()}_EMAIL`;
    const passwordKey = `DEFAULT_${role.toUpperCase()}_PASSWORD`;
    return {
      email: parseEmail(requiredSetting(config, emailKey), emailKey),
      password: parsePassword(
        requiredSetting(config, passwordKey),
        `${passwordKey} must contain a non-empty password.`,
      ),
      role,
      office: 'Europe/London',
    };
  });
  if (accounts[0].email === accounts[1].email) {
    throw new AccountInputError(
      'DEFAULT_EMPLOYEE_EMAIL and DEFAULT_ACCOUNTANT_EMAIL must be different.',
    );
  }
  return accounts;
}

export async function seedDevelopmentAccounts(
  database: DataSource,
  accounts: AccountCredentials[],
): Promise<void> {
  if (accounts.length === 0) {
    return;
  }

  await database.transaction(async (manager) => {
    // Serialize the short development seed against another seed or operator INSERT.
    await manager.query('LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE');
    const rows = await manager.getRepository(AccountEntity).find({
      select: { email: true, role: true },
      where: { email: In(accounts.map((account) => account.email)) },
    });
    const existing = new Map(rows.map(({ email, role }) => [email, role]));
    for (const account of accounts) {
      const currentRole = existing.get(account.email);
      if (currentRole && currentRole !== account.role) {
        throw new AccountInputError(
          'A development account email address is already in use with a different role.',
        );
      }
    }

    const missing = accounts.filter((account) => !existing.has(account.email));
    const hashes = await Promise.all(missing.map((account) => hashPassword(account.password)));
    for (const [index, account] of missing.entries()) {
      await insertAccount(manager, account, hashes[index]);
    }
  });
}
