import { IsIn, IsString, Matches } from 'class-validator';
import type { Currency } from '../exchange-rates';
import { currencies } from '../report-input';

export class ExpenseRequestDto {
  @IsString()
  readonly paidOn!: string;

  @IsString()
  readonly description!: string;

  @Matches(/^(?=.*[1-9])\d{1,12}(?:\.\d{1,2})?$/, {
    message: 'Amount must be positive with up to two decimal places and 12 whole digits.',
  })
  readonly amount!: string;

  @IsIn(currencies, { message: 'Choose GBP, BYN, EUR or USD.' })
  readonly currency!: Currency;
}
