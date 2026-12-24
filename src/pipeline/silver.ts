import type { BronzeRecord } from './bronze';
import { MONTHS, isoDate } from './calendar';
import { CURRENCIES, type Currency, type Merchant, RATES } from './scenarios';

/** A record split into columns. Every value is still text. */
export interface ParsedRecord {
  record: number;
  payment_id: string;
  paid_on: string;
  merchant: string;
  category: string;
  amount: string;
  currency: string;
}

export interface TypedRecord extends Omit<ParsedRecord, 'paid_on' | 'amount'> {
  /** As 2026-09-03, or null when the calendar has no such day. */
  paid_on: string | null;
  /** Cents, or null when there is no amount. */
  amount: number | null;
}

export interface CheckedRecord extends TypedRecord {
  paid_on: string;
  amount: number;
  currency: Currency;
}

export interface SilverRecord extends CheckedRecord {
  rate: number;
  amount_eur: number;
}

/** The records that go on, and why the others do not. */
export interface Sorted<T> {
  kept: T[];
  removed: Map<number, string>;
}

const FIELD_COUNT = 6;
const MAX_TYPOS = 2;

function fromFields(record: number, fields: readonly unknown[]): ParsedRecord | null {
  if (fields.length !== FIELD_COUNT || fields.some((field) => field === undefined)) return null;
  const [payment_id = '', paid_on = '', merchant = '', category = '', amount = '', currency = ''] = fields.map((field) =>
    field === null ? '' : String(field),
  );
  return { record, payment_id, paid_on, merchant, category, amount, currency };
}

function splitCard(text: string): unknown[] {
  try {
    const card = JSON.parse(text) as Record<string, unknown> | null;
    return card ? [card.id, card.time, card.shop, card.type, card.cents, card.currency] : [];
  } catch {
    return [];
  }
}

export function parse(records: readonly BronzeRecord[]): Sorted<ParsedRecord> {
  const kept: ParsedRecord[] = [];
  const removed = new Map<number, string>();
  for (const { record, source, text } of records) {
    const split = { 'bank.csv': () => text.split(';'), 'cards.jsonl': () => splitCard(text), 'office.txt': () => text.split(' | ') };
    const parsed = fromFields(record, split[source]());
    if (parsed) kept.push(parsed);
    else removed.set(record, 'The line is cut off');
  }
  return { kept, removed };
}

/** Reads 03.09.2026, 2026-09-03T09:30:00Z and 3 Sep 2026. */
export function readDate(text: string): string | null {
  const bank = /^(\d\d)\.(\d\d)\.(\d{4})$/.exec(text);
  if (bank) return isoDate(Number(bank[3]), Number(bank[2]), Number(bank[1]));
  const card = /^(\d{4})-(\d\d)-(\d\d)T/.exec(text);
  if (card) return isoDate(Number(card[1]), Number(card[2]), Number(card[3]));
  const office = /^(\d{1,2}) ([A-Z][a-z]{2}) (\d{4})$/.exec(text);
  if (!office) return null;
  return isoDate(Number(office[3]), MONTHS.findIndex((month) => month === office[2]) + 1, Number(office[1]));
}

/** Reads -1.234,50 and -1,234.50 and whole cents such as -123450, all as cents. */
export function readAmount(text: string): number | null {
  if (/^-?\d+$/.test(text)) return Number(text);
  if (!/^-?\d{1,3}([.,]\d{3})*[.,]\d\d$/.test(text)) return null;
  return Number(text.replace(/[.,]/g, ''));
}

export function fixTypes(records: readonly ParsedRecord[]): TypedRecord[] {
  return records.map((item) => ({ ...item, paid_on: readDate(item.paid_on), amount: readAmount(item.amount) }));
}

/** The number of letters to add, drop or replace to turn one word into the other. */
export function editDistance(from: string, to: string): number {
  let previous = Array.from({ length: to.length + 1 }, (_, index) => index);
  for (let row = 1; row <= from.length; row++) {
    const current = [row];
    for (let column = 1; column <= to.length; column++) {
      const swap = (previous[column - 1] ?? 0) + (from[row - 1] === to[column - 1] ? 0 : 1);
      current.push(Math.min(swap, (previous[column] ?? 0) + 1, (current[column - 1] ?? 0) + 1));
    }
    previous = current;
  }
  return previous[to.length] ?? 0;
}

const tidy = (text: string) => text.trim().replace(/\s+/g, ' ');

const SYMBOLS: Readonly<Record<string, Currency>> = { '€': 'EUR', $: 'USD', '£': 'GBP', 'FR.': 'CHF' };

function readCurrency(text: string): string {
  const code = text.trim().toUpperCase();
  return Object.hasOwn(SYMBOLS, code) ? (SYMBOLS[code] ?? code) : code;
}

/** Gives every merchant, category and currency one spelling. */
export function standardise(records: readonly TypedRecord[], merchants: readonly Merchant[]): TypedRecord[] {
  return records.map((item) => {
    const name = tidy(item.merchant).toLowerCase();
    const known = merchants.find((merchant) => editDistance(name, merchant.name.toLowerCase()) <= MAX_TYPOS);
    const category = tidy(item.category).toLowerCase();
    return {
      ...item,
      merchant: known?.name ?? tidy(item.merchant),
      category: merchants.find((merchant) => merchant.category.toLowerCase() === category)?.category ?? known?.category ?? tidy(item.category),
      currency: readCurrency(item.currency),
    };
  });
}

function isKnownCurrency(currency: string): currency is Currency {
  return CURRENCIES.some((known) => known === currency);
}

/** Sets aside what cannot be trusted. Guessing an amount would be worse than leaving it out. */
export function checkQuality(records: readonly TypedRecord[], loadedOn: string): Sorted<CheckedRecord> {
  const kept: CheckedRecord[] = [];
  const removed = new Map<number, string>();
  for (const item of records) {
    const { record, paid_on, amount, currency } = item;
    if (paid_on === null) removed.set(record, 'The date does not exist');
    else if (paid_on > loadedOn) removed.set(record, 'The date is in the future');
    else if (amount === null) removed.set(record, 'The amount is missing');
    else if (!isKnownCurrency(currency)) removed.set(record, 'The currency is unknown');
    else kept.push({ ...item, paid_on, amount, currency });
  }
  return { kept, removed };
}

/** Keeps the first copy of each payment. */
export function removeDuplicates<T extends { record: number; payment_id: string }>(records: readonly T[]): Sorted<T> {
  const first = new Map<string, T>();
  const removed = new Map<number, string>();
  for (const item of records) {
    const original = first.get(item.payment_id);
    if (original) removed.set(item.record, `Same payment as record ${original.record}`);
    else first.set(item.payment_id, item);
  }
  return { kept: [...first.values()], removed };
}

/** Rounds halves away from zero, as databases do. */
function toEuroCents(amount: number, rate: number): number {
  return Math.sign(amount) * Math.round((Math.abs(amount) * rate) / 10_000);
}

export function convert(records: readonly CheckedRecord[]): SilverRecord[] {
  return records.map((item) => {
    const rate = RATES[item.currency];
    return { ...item, rate, amount_eur: toEuroCents(item.amount, rate) };
  });
}
