const whole = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });

/** 123456 cents as 1234.56, the way a database shows a decimal. */
export function decimal(cents: number): string {
  return (cents / 100).toFixed(2);
}

/** 123456 cents as €1,235, for sentences and charts. */
export function euros(cents: number): string {
  return whole.format(Math.round(cents / 100)).replace('-€0', '€0');
}
