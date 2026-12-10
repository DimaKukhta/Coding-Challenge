import { Injectable } from '@nestjs/common';
import { AccountsRepository } from './accounts.repository';
import { normalizeEmail, type Account } from './accounts';
import { verifyPassword } from './password';

const dummyHash = 'scrypt-v1$' + '0'.repeat(32) + '$' + '0'.repeat(64);

@Injectable()
export class AccountsService {
  constructor(private readonly repository: AccountsRepository) {}

  async authenticate(email: string, password: string): Promise<Account | undefined> {
    const account = await this.repository.findCredentials(normalizeEmail(email));
    const valid = await verifyPassword(password, account?.passwordHash ?? dummyHash);
    if (!account || !valid) return undefined;

    const { id, email: address, role, office } = account;
    return { id, email: address, role, office };
  }

  findById(id: string): Promise<Account | undefined> {
    return this.repository.findById(id);
  }
}
