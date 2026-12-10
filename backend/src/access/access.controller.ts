import { Body, Controller, Get, Header, Headers, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Account } from '../accounts/accounts';
import { StrictJsonBodyPipe } from '../common/strict-json-body.pipe';
import { AccessService } from './access.service';
import { AccountGuard } from './account.guard';
import { CurrentAccount } from './current-account';
import { SignInRequestDto } from './dto/sign-in-request.dto';

@Controller()
export class AccessController {
  constructor(private readonly access: AccessService) {}

  @Post('auth/sign-in')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @UseGuards(ThrottlerGuard)
  signIn(@Body(StrictJsonBodyPipe) input: SignInRequestDto) {
    return this.access.signIn(input);
  }

  @Post('auth/sign-out')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  signOut(@Headers('authorization') authorization: string | undefined) {
    return this.access.signOut(authorization);
  }

  @Get('auth/me')
  @Header('Cache-Control', 'no-store')
  @UseGuards(AccountGuard)
  account(@CurrentAccount() account: Account) {
    return account;
  }
}
