const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

export function tripDate(date: string | null) {
  return date ? dateFormat.format(new Date(date)) : 'Not set';
}

export function pounds(pence: string) {
  const amount = BigInt(pence);
  return `£${(amount / 100n).toLocaleString('en-GB')}.${(amount % 100n).toString().padStart(2, '0')}`;
}
