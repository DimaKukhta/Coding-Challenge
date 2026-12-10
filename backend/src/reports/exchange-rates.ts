import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { currencies } from './report-input';
import { ReportsRepository } from './reports.repository';

export type Currency = (typeof currencies)[number];
export type PendingRateReason = 'missing' | 'unavailable';
export interface PublishedRate {
  rate: string;
  publishedOn: string;
}

export type RateResult = PublishedRate | { reason: PendingRateReason };
export type RateFields = readonly [
  rate: string | null,
  date: string | null,
  reason: PendingRateReason | null,
];

@Injectable()
export class ExchangeRates {
  constructor(private readonly repository: ReportsRepository) {}

  async lookup(
    manager: EntityManager,
    currency: Currency,
    requestedOn: string,
  ): Promise<RateResult> {
    if (currency === 'GBP') return { rate: '1', publishedOn: requestedOn };

    const cached = await this.repository.findRate(manager, currency, requestedOn);
    if (cached) return cached;

    const result = await this.request(currency, requestedOn);
    if ('reason' in result) return result;
    await this.repository.cacheRate(manager, currency, requestedOn, result);
    return result;
  }

  async request(currency: Exclude<Currency, 'GBP'>, requestedOn: string): Promise<RateResult> {
    const url = new URL(`https://api.frankfurter.dev/v2/rate/${currency}/GBP`);
    url.searchParams.set('date', requestedOn);
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
      if (response.status === 404) return { reason: 'missing' };
      if (!response.ok) return { reason: 'unavailable' };

      let rateText: string | undefined;
      const record = JSON.parse(
        await response.text(),
        (key: string, value: unknown, context?: { source: string }) => {
          if (key === 'rate' && typeof value === 'number') rateText = context?.source;
          return value;
        },
      );
      if (
        !rateText ||
        !Number.isFinite(record.rate) ||
        record.rate <= 0 ||
        record.base !== currency ||
        record.quote !== 'GBP' ||
        typeof record.date !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(record.date) ||
        record.date > requestedOn
      ) {
        return { reason: 'unavailable' };
      }
      const parsed = new Date(record.date);
      if (!Number.isFinite(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== record.date) {
        return { reason: 'unavailable' };
      }
      return { rate: rateText, publishedOn: record.date };
    } catch {
      return { reason: 'unavailable' };
    }
  }
}

export function rateFields(result: RateResult): RateFields {
  return 'rate' in result ? [result.rate, result.publishedOn, null] : [null, null, result.reason];
}
