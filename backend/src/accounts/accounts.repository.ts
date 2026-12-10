import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { Account } from './accounts';
import { AccountEntity } from './entity/account.entity';

@Injectable()
export class AccountsRepository {
  constructor(private readonly database: DataSource) {}

  async findCredentials(email: string): Promise<(Account & { passwordHash: string }) | undefined> {
    const account = await this.database.getRepository(AccountEntity).findOne({
      where: { email },
      select: { id: true, email: true, role: true, office: true, passwordHash: true },
    });
    return account ?? undefined;
  }

  async findById(id: string): Promise<Account | undefined> {
    return (await this.database.getRepository(AccountEntity).findOneBy({ id })) ?? undefined;
  }
}
