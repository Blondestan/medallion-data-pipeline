import type { ParsedRecord, SilverRecord } from './silver';

export interface MonthResult {
  month: string;
  payments: number;
  money_in: number;
  money_out: number;
  result: number;
}

export interface CategoryCost {
  category: string;
  payments: number;
  cost: number;
}

export interface OddCost {
  category: string;
  month: string;
  cost: number;
  usual: number;
}

export interface Findings {
  moneyIn: number;
  moneyOut: number;
  best: MonthResult;
  weakest: MonthResult;
  biggest: CategoryCost;
  odd: OddCost | null;
  /** The total someone would get by adding up the raw amounts. */
  naive: number;
}

const ODD_RATIO = 2;

export const monthOf = ({ paid_on }: { paid_on: string }) => paid_on.slice(0, 7);

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

/** Every month gets a row, also one without payments. */
export function sumMonths(records: readonly SilverRecord[], months: readonly string[]): MonthResult[] {
  return months.map((month) => {
    const amounts = records.filter((item) => monthOf(item) === month).map(({ amount_eur }) => amount_eur);
    const money_in = sum(amounts.filter((amount) => amount > 0));
    const money_out = -sum(amounts.filter((amount) => amount < 0));
    return { month, payments: amounts.length, money_in, money_out, result: money_in - money_out };
  });
}

/** What each category cost, highest first. */
export function sumCosts(records: readonly SilverRecord[]): CategoryCost[] {
  const costs = new Map<string, CategoryCost>();
  for (const { category, amount_eur } of records) {
    if (amount_eur >= 0) continue;
    const total = costs.get(category) ?? { category, payments: 0, cost: 0 };
    costs.set(category, { category, payments: total.payments + 1, cost: total.cost - amount_eur });
  }
  return [...costs.values()].sort((a, b) => b.cost - a.cost);
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[middle] ?? 0) : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

/** The category and month furthest above that category's usual month, if any is at least twice as high. */
export function findOddCost(records: readonly SilverRecord[], months: readonly string[]): OddCost | null {
  const costs = months.flatMap((month) =>
    sumCosts(records.filter((item) => monthOf(item) === month)).map(({ category, cost }) => ({ category, month, cost })),
  );
  const compared = costs.map((item) => ({
    ...item,
    usual: median(costs.filter(({ category }) => category === item.category).map(({ cost }) => cost)),
  }));
  const [odd] = compared.sort((a, b) => b.cost / b.usual - a.cost / a.usual);
  return odd && odd.cost >= odd.usual * ODD_RATIO ? odd : null;
}

/** Adds up the text as a hurried spreadsheet would: no cents, no currencies, no duplicates removed. */
export function addNaively(records: readonly ParsedRecord[]): number {
  return Math.round(sum(records.map(({ amount }) => Number.parseFloat(amount) || 0)) * 100);
}

export function conclude(
  records: readonly SilverRecord[],
  months: readonly MonthResult[],
  parsed: readonly ParsedRecord[],
): Findings | null {
  const ranked = [...months].sort((a, b) => b.result - a.result);
  const [best] = ranked;
  const weakest = ranked.at(-1);
  const [biggest] = sumCosts(records);
  if (!best || !weakest || !biggest) return null;
  return {
    moneyIn: sum(months.map(({ money_in }) => money_in)),
    moneyOut: sum(months.map(({ money_out }) => money_out)),
    best,
    weakest,
    biggest,
    odd: findOddCost(records, months.map(({ month }) => month)),
    naive: addNaively(parsed),
  };
}
