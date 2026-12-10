import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import type { Account } from '../accounts/accounts';
import { AccessService } from './access.service';

export interface AccountRequest {
  headers: { authorization?: string };
  account: Account;
}

@Injectable()
export class AccountGuard implements CanActivate {
  constructor(private readonly access: AccessService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AccountRequest>();
    request.account = await this.access.requireAccount(request.headers.authorization);
    return true;
  }
}
