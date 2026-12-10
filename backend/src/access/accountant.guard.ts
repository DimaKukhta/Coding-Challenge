import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { AccountRequest } from './account.guard';

@Injectable()
export class AccountantGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    if (context.switchToHttp().getRequest<AccountRequest>().account.role !== 'accountant') {
      throw new ForbiddenException();
    }
    return true;
  }
}
