import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { AccountsModule } from '../accounts/accounts.module';
import { signInRateLimitSettings } from '../config/environment';
import { AccessController } from './access.controller';
import { AccessService } from './access.service';
import { AccountantGuard } from './accountant.guard';
import { AccountGuard } from './account.guard';
import { EmployeeGuard } from './employee.guard';
import { SessionRepository } from './session.repository';

@Module({
  imports: [
    AccountsModule,
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => [
        { ...signInRateLimitSettings(config), blockDuration: 0 },
      ],
    }),
  ],
  controllers: [AccessController],
  providers: [AccessService, SessionRepository, AccountGuard, EmployeeGuard, AccountantGuard],
  exports: [AccessService, AccountGuard, EmployeeGuard, AccountantGuard],
})
export class AccessModule {}
