import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AccessModule } from '../access/access.module';
import { ExchangeRates } from './exchange-rates';
import { LocalReceiptStorage } from './local-receipt-storage';
import { RECEIPT_STORAGE } from './receipt-storage.interface';
import { ReportsController } from './reports.controller';
import { ReportsRepository } from './reports.repository';
import { ReportsService } from './reports.service';

@Module({
  imports: [AccessModule, ConfigModule],
  providers: [
    ExchangeRates,
    ReportsRepository,
    ReportsService,
    { provide: RECEIPT_STORAGE, useClass: LocalReceiptStorage },
  ],
  controllers: [ReportsController],
})
export class ReportsModule {}
