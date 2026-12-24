import { seededRandom } from '../random';
import { MONTHS, monthsBefore } from './calendar';
import { type Merchant, SCENARIOS, type ScenarioName } from './scenarios';

export const MESS_LEVELS = { little: 0.12, messy: 0.35, terrible: 0.7 } as const;
export type MessLevel = keyof typeof MESS_LEVELS;

export const SOURCES = ['bank.csv', 'cards.jsonl', 'office.txt'] as const;
export type Source = (typeof SOURCES)[number];

export const MONTH_COUNT = 6;
const DAYS_USED = 28;
const DUPLICATE_SHARE = 0.4;

export interface Recipe {
  scenario: ScenarioName;
  mess: MessLevel;
  /** The same number always makes the same data. */
  batch: number;
  /** The day the batch is loaded, as 2026-12-24. */
  loadedOn: string;
}

export interface Payment {
  id: string;
  /** As 2026-09-03. */
  date: string;
  merchant: string;
  category: string;
  /** Cents. Money that goes out is negative. */
  amount: number;
  currency: string;
}

export interface RawFile {
  source: Source;
  lines: readonly string[];
}

export interface RawBatch {
  files: readonly RawFile[];
  /** What really happened, before the mess. Tests compare the pipeline with it. */
  truth: readonly Payment[];
  /** Payments that were damaged beyond repair. */
  lost: ReadonlySet<string>;
}

type Random = () => number;

/** The fields as they appear in a file. `date` and `amount` stay real until the file's own writer formats them. */
interface Entry extends Omit<Payment, 'amount'> {
  amount: number | null;
}

/** Small mess that the silver layer can repair. */
const REPAIRABLE: readonly ((entry: Entry, random: Random) => void)[] = [
  (entry) => (entry.merchant = `  ${entry.merchant} `),
  (entry) => (entry.merchant = entry.merchant.toUpperCase()),
  (entry) => (entry.merchant = entry.merchant.toLowerCase().replace(' ', '   ')),
  (entry, random) => (entry.merchant = misspell(entry.merchant, random)),
  (entry) => (entry.category = ''),
  (entry) => (entry.category = entry.category.toUpperCase()),
  (entry) => (entry.currency = ({ EUR: '€', USD: '$', GBP: '£', CHF: 'Fr.' } as Record<string, string>)[entry.currency] ?? entry.currency),
  (entry) => (entry.currency = ` ${entry.currency.toLowerCase()}`),
];

/** Damage that nobody can repair without guessing. */
const FATAL: readonly ((entry: Entry) => void)[] = [
  (entry) => (entry.amount = null),
  (entry) => (entry.date = `${entry.date.slice(0, 4)}-02-31`),
  (entry) => (entry.date = `${Number(entry.date.slice(0, 4)) + 40}${entry.date.slice(4)}`),
  (entry) => (entry.currency = '???'),
];

function pick<T>(options: readonly T[], random: Random): T {
  const option = options[Math.floor(random() * options.length)];
  if (option === undefined) throw new Error('Nothing to pick from');
  return option;
}

function misspell(name: string, random: Random): string {
  const at = 1 + Math.floor(random() * (name.length - 3));
  return random() < 0.5
    ? name.slice(0, at) + name.slice(at + 1)
    : name.slice(0, at) + name.charAt(at + 1) + name.charAt(at) + name.slice(at + 2);
}

function shuffle<T>(items: T[], random: Random): T[] {
  for (let last = items.length - 1; last > 0; last--) {
    const other = Math.floor(random() * (last + 1));
    [items[last], items[other]] = [items[other] as T, items[last] as T];
  }
  return items;
}

function makePayments({ scenario, loadedOn }: Recipe, random: Random): Payment[] {
  const merchants: readonly Merchant[] = SCENARIOS[scenario].merchants;
  const months = monthsBefore(loadedOn, MONTH_COUNT);
  // One bill is far too high, so that the gold layer has something to find.
  const odd = { month: pick(months, random), merchant: pick(merchants.filter(({ to, perMonth }) => to < 0 && perMonth === 1), random) };
  const payments: Payment[] = [];
  for (const month of months) {
    const trade = 0.8 + random() * 0.45;
    for (const merchant of merchants) {
      const { name, category, from, to, perMonth, currency } = merchant;
      for (let count = 0; count < perMonth; count++) {
        const usual = Math.round(from + (to - from) * random());
        const amount = month === odd.month && merchant === odd.merchant ? usual * 3 : from < to ? Math.round(usual * trade) : usual;
        const day = String(1 + Math.floor(random() * DAYS_USED)).padStart(2, '0');
        payments.push({ id: '', date: `${month}-${day}`, merchant: name, category, amount, currency });
      }
    }
  }
  return payments;
}

function grouped(cents: number, thousands: string, decimal: string): string {
  const [whole = '', fraction = ''] = (Math.abs(cents) / 100).toFixed(2).split('.');
  return `${cents < 0 ? '-' : ''}${whole.replace(/\B(?=(\d{3})+$)/g, thousands)}${decimal}${fraction}`;
}

/** Each system has its own idea of a date, an amount and a line. */
const WRITERS: Readonly<Record<Source, (entry: Entry) => string>> = {
  'bank.csv': ({ id, date, merchant, category, amount, currency }) =>
    [id, date.split('-').reverse().join('.'), merchant, category, amount === null ? '' : grouped(amount, '.', ','), currency].join(';'),
  'cards.jsonl': ({ id, date, merchant, category, amount, currency }) =>
    JSON.stringify({ id, time: `${date}T09:30:00Z`, shop: merchant, type: category, cents: amount, currency }),
  'office.txt': ({ id, date, merchant, category, amount, currency }) => {
    const [year = '', month = '', day = ''] = date.split('-');
    const written = `${Number(day)} ${MONTHS[Number(month) - 1] ?? ''} ${year}`;
    return [id, written, merchant, category, amount === null ? 'n/a' : grouped(amount, ',', '.'), currency].join(' | ');
  },
};

const ID_PREFIX: Readonly<Record<Source, string>> = { 'bank.csv': 'BK', 'cards.jsonl': 'CT', 'office.txt': 'OF' };

/** Makes three untidy files about the same business. Nothing leaves the browser. */
export function generateBatch(recipe: Recipe): RawBatch {
  const random = seededRandom(recipe.batch);
  const mess = MESS_LEVELS[recipe.mess];
  const lost = new Set<string>();
  const lines: Record<Source, string[]> = { 'bank.csv': [], 'cards.jsonl': [], 'office.txt': [] };

  const truth = shuffle(makePayments(recipe, random), random).map((payment, index) => {
    const source = pick(SOURCES, random);
    const id = `${ID_PREFIX[source]}-${1001 + index}`;
    const write = (entry: Entry) => {
      if (random() < mess) pick(REPAIRABLE, random)(entry, random);
      return WRITERS[source](entry);
    };
    const entry: Entry = { ...payment, id };
    if (random() < mess * 0.25) {
      lost.add(id);
      const cut = random() < 0.25;
      if (!cut) pick(FATAL, random)(entry);
      const line = write(entry);
      lines[source].push(cut ? line.slice(0, Math.floor(line.length * 0.45)) : line);
    } else {
      lines[source].push(write(entry));
      if (random() < mess * DUPLICATE_SHARE) lines[source].push(write({ ...payment, id }));
    }
    return { ...payment, id };
  });

  return { files: SOURCES.map((source) => ({ source, lines: shuffle(lines[source], random) })), truth, lost };
}
