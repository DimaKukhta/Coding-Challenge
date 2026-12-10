import { Injectable } from '@nestjs/common';
import { DataSource, Raw } from 'typeorm';
import { SessionEntity } from './entity/session.entity';

@Injectable()
export class SessionRepository {
  constructor(private readonly database: DataSource) {}

  async create(tokenHash: string, accountId: string) {
    await this.database.transaction(async (manager) => {
      const sessions = manager.getRepository(SessionEntity);
      await sessions.delete({ expiresAt: Raw((column) => `${column} <= now()`) });
      await sessions
        .createQueryBuilder()
        .insert()
        .values({ tokenHash, accountId, expiresAt: () => "now() + interval '8 hours'" })
        .execute();
    });
  }

  async findActiveAccountId(tokenHash: string): Promise<string | undefined> {
    const session = await this.database.getRepository(SessionEntity).findOneBy({
      tokenHash,
      expiresAt: Raw((column) => `${column} > now()`),
    });
    return session?.accountId;
  }

  async revoke(tokenHash: string): Promise<boolean> {
    const result = await this.database.getRepository(SessionEntity).delete({
      tokenHash,
      expiresAt: Raw((column) => `${column} > now()`),
    });
    return result.affected === 1;
  }
}
