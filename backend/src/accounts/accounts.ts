import { QueryFailedError, type EntityManager } from 'typeorm';
import { AccountEntity } from './entity/account.entity';
import { hashPassword } from './password';

export type AccountRole = 'employee' | 'accountant';
export type OfficeTimezone = 'Europe/London' | 'Europe/Minsk';

export interface AccountDetails {
  email: string;
  role: AccountRole;
  office: OfficeTimezone;
}

export interface Account extends AccountDetails {
  id: string;
}

export interface AccountCredentials extends AccountDetails {
  password: string;
}

export class AccountInputError extends Error {}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function parseEmail(value: string, name: string): string {
  const email = normalizeEmail(value);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new AccountInputError(`${name} must be a valid email address.`);
  }
  return email;
}

export function parsePassword(password: string, message: string): string {
  if (!password.trim()) {
    throw new AccountInputError(message);
  }
  return password;
}

export async function insertAccount(
  manager: EntityManager,
  account: AccountDetails,
  passwordHash: string,
): Promise<void> {
  try {
    await manager.getRepository(AccountEntity).insert({ ...account, passwordHash });
  } catch (error) {
    if (
      error instanceof QueryFailedError &&
      error.driverError.code === '23505' &&
      error.driverError.constraint === 'users_email_key'
    ) {
      throw new AccountInputError('An account with this email address already exists.');
    }
    throw error;
  }
}

export async function createAccount(
  manager: EntityManager,
  account: AccountCredentials,
): Promise<void> {
  await insertAccount(manager, account, await hashPassword(account.password));
}
