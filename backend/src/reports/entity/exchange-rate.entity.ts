import { Check, Column, Entity, PrimaryColumn } from 'typeorm';
import type { Currency } from '../exchange-rates';

@Entity('exchange_rate_cache')
@Check('exchange_rate_cache_base_currency_check', "base_currency IN ('BYN', 'EUR', 'USD')")
@Check('exchange_rate_cache_quote_currency_check', "quote_currency = 'GBP'")
@Check('exchange_rate_cache_check', 'published_on <= requested_on')
@Check('exchange_rate_cache_rate_check', "rate > 0 AND rate < 'Infinity'::numeric")
export class ExchangeRateEntity {
  @PrimaryColumn('text', {
    name: 'base_currency',
    primaryKeyConstraintName: 'exchange_rate_cache_pkey',
  })
  baseCurrency!: Exclude<Currency, 'GBP'>;

  @PrimaryColumn('text', {
    name: 'quote_currency',
    primaryKeyConstraintName: 'exchange_rate_cache_pkey',
  })
  quoteCurrency!: 'GBP';

  @PrimaryColumn('date', {
    name: 'requested_on',
    primaryKeyConstraintName: 'exchange_rate_cache_pkey',
  })
  requestedOn!: string;

  @Column('date', { name: 'published_on' })
  publishedOn!: string;

  @Column('numeric')
  rate!: string;
}
