import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ExchangeRateCache1760000000002 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE exchange_rate_cache (
        base_currency text NOT NULL CHECK (base_currency IN ('BYN', 'EUR', 'USD')),
        quote_currency text NOT NULL CHECK (quote_currency = 'GBP'),
        requested_on date NOT NULL,
        published_on date NOT NULL CHECK (published_on <= requested_on),
        rate numeric NOT NULL CHECK (rate > 0 AND rate < 'Infinity'::numeric),
        PRIMARY KEY (base_currency, quote_currency, requested_on)
      );
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE exchange_rate_cache');
  }
}
