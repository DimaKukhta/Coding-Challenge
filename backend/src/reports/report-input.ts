import { BadRequestException } from '@nestjs/common';
import type { ExpenseRequestDto } from './dto/expense-request.dto';
import type { TripRequestDto } from './dto/trip-request.dto';

export const currencies = ['GBP', 'BYN', 'EUR', 'USD'] as const;

export function officeDate(office: string): string {
  const format = new Intl.DateTimeFormat('sv-SE', {
    timeZone: office,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return format.format(new Date());
}

function calendarDate(value: unknown, field: string): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !value.startsWith('0000')) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value)
      return value;
  }
  throw new BadRequestException(`${field} must be a calendar date.`);
}

export function optionalText(value: unknown, field: string): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || value.includes('\0')) {
    throw new BadRequestException(`${field} must be text.`);
  }
  return value.trim() || null;
}

export function tripInput(input: TripRequestDto) {
  const destination = optionalText(input.destination, 'Destination');
  const startDate = calendarDate(input.startDate, 'Start date');
  const endDate = calendarDate(input.endDate, 'End date');
  const notes = optionalText(input.notes, 'Notes');
  if (startDate && endDate && startDate > endDate) {
    throw new BadRequestException('End date must be on or after the start date.');
  }
  return { destination, startDate, endDate, notes };
}

export function expenseInput(input: ExpenseRequestDto, today: string) {
  const paidOn = calendarDate(input.paidOn, 'Payment date');
  const description = optionalText(input.description, 'Description');
  if (!paidOn || paidOn > today)
    throw new BadRequestException('Payment date must be today or earlier.');
  if (!description) throw new BadRequestException('Description is required.');
  return { paidOn, description, amount: input.amount, currency: input.currency };
}
