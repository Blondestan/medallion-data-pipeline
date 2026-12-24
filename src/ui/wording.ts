import { euros } from '../pipeline/money';

/** "1 payment is" or "3 payments are". */
export function count(amount: number, one: string, many: string): string {
  return `${amount} ${amount === 1 ? one : many}`;
}

/** "€40 left" after a good month, or "€40 short" after a bad one. */
export function leftOver(cents: number): string {
  return cents < 0 ? `${euros(-cents)} short` : `${euros(cents)} left`;
}
