import { createHash, randomBytes } from 'node:crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { Account } from '../accounts/accounts';
import { AccountsService } from '../accounts/accounts.service';
import type { SignInRequestDto } from './dto/sign-in-request.dto';
import { SessionRepository } from './session.repository';

function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function bearerTokenHash(authorization: string | undefined): string {
  const match = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(authorization ?? '');
  if (!match) throw new UnauthorizedException();
  return tokenHash(match[1]);
}

@Injectable()
export class AccessService {
  constructor(
    private readonly accounts: AccountsService,
    private readonly sessions: SessionRepository,
  ) {}

  async signIn({ email, password }: SignInRequestDto) {
    const account = await this.accounts.authenticate(email, password);
    if (!account) throw new UnauthorizedException();

    const token = randomBytes(32).toString('base64url');
    await this.sessions.create(tokenHash(token), account.id);
    return { token, account };
  }

  async signOut(authorization: string | undefined): Promise<void> {
    const revoked = await this.sessions.revoke(bearerTokenHash(authorization));
    if (!revoked) throw new UnauthorizedException();
  }

  async requireAccount(authorization: string | undefined): Promise<Account> {
    const accountId = await this.sessions.findActiveAccountId(bearerTokenHash(authorization));
    const account = accountId ? await this.accounts.findById(accountId) : undefined;
    if (!account) throw new UnauthorizedException();
    return account;
  }
}
