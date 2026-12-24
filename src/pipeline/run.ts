import { type BronzeRecord, land } from './bronze';
import { monthName, monthsBefore } from './calendar';
import { MONTH_COUNT, type Recipe, SOURCES, generateBatch } from './generate';
import { type CategoryCost, type Findings, type MonthResult, conclude, monthOf, sumCosts, sumMonths } from './gold';
import { GUIDE, type StepGuide, type StepName } from './guide';
import { decimal } from './money';
import { SCENARIOS } from './scenarios';
import {
  type ParsedRecord,
  type SilverRecord,
  type TypedRecord,
  checkQuality,
  convert,
  fixTypes,
  parse,
  removeDuplicates,
  standardise,
} from './silver';
import type { Row, Table, Value } from './table';

export interface Step extends StepGuide {
  name: StepName;
  tables: readonly Table[];
  /** The records that this step passes on. */
  records: readonly number[];
  /** The records that stop here, with the reason. */
  removed: ReadonlyMap<number, string>;
}

export interface Run {
  recipe: Recipe;
  steps: readonly Step[];
  months: readonly MonthResult[];
  costs: readonly CategoryCost[];
  findings: Findings | null;
  /** The finished payments, which the 3D world stacks by month. */
  payments: readonly SilverRecord[];
}

interface Numbered {
  record: number;
}

/** Turns records into a table. Listing the columns once here sets their order and how they look. */
function toTable<T>(name: string, items: readonly T[], columns: Readonly<Record<string, (item: T) => Value>>): Table {
  const rows = items.map((item): Row => {
    const cells = Object.fromEntries(Object.entries(columns).map(([column, read]) => [column, read(item)]));
    const { record } = item as Partial<Numbered>;
    return { record: record ?? null, cells };
  });
  return { name, columns: Object.keys(columns), rows };
}

const cents = (value: number | null) => (value === null ? null : decimal(value));

const LANDED = {
  source: (item: BronzeRecord) => item.source,
  line: (item: BronzeRecord) => String(item.line),
  text: (item: BronzeRecord) => item.text,
};

const PARSED = {
  payment_id: (item: ParsedRecord) => item.payment_id,
  paid_on: (item: ParsedRecord) => item.paid_on,
  merchant: (item: ParsedRecord) => item.merchant,
  category: (item: ParsedRecord) => item.category,
  amount: (item: ParsedRecord) => item.amount,
  currency: (item: ParsedRecord) => item.currency,
};

const TYPED = {
  payment_id: (item: TypedRecord) => item.payment_id,
  paid_on: (item: TypedRecord) => item.paid_on,
  merchant: (item: TypedRecord) => item.merchant,
  category: (item: TypedRecord) => item.category,
  amount: (item: TypedRecord) => cents(item.amount),
  currency: (item: TypedRecord) => item.currency,
};

const CONVERTED = {
  ...TYPED,
  rate: (item: SilverRecord) => (item.rate / 10_000).toFixed(2),
  amount_eur: (item: SilverRecord) => cents(item.amount_eur),
};

function starSchema(payments: readonly SilverRecord[]): Table[] {
  const categories = new Map(payments.map(({ merchant, category }) => [merchant, category]));
  const merchants = [...categories.keys()].sort();
  const key = (merchant: string) => String(merchants.indexOf(merchant) + 1);
  return [
    toTable('fact_payment', payments, {
      payment_id: (item) => item.payment_id,
      merchant_key: (item) => key(item.merchant),
      paid_on: (item) => item.paid_on,
      amount_eur: (item) => cents(item.amount_eur),
    }),
    toTable('dim_merchant', merchants, {
      merchant_key: key,
      merchant: (merchant) => merchant,
      category: (merchant) => categories.get(merchant) ?? null,
    }),
  ];
}

/** Sends a new batch through every step, and keeps what each step made so that it can be shown. */
export function runPipeline(recipe: Recipe): Run {
  const batch = generateBatch(recipe);
  const steps: Step[] = [];
  const show = (name: StepName, passed: readonly Numbered[], tables: readonly Table[], removed: ReadonlyMap<number, string> = new Map()) =>
    steps.push({ name, ...GUIDE[name], tables, records: passed.map(({ record }) => record), removed });

  const landed = land(batch);
  show(
    'arrive',
    landed,
    SOURCES.map((source) => toTable(source, landed.filter((item) => item.source === source), { text: LANDED.text })),
  );
  show('land', landed, [toTable('bronze_payments', landed, LANDED)]);
  show('stamp', landed, [
    toTable('bronze_payments', landed, {
      ...LANDED,
      batch: () => String(recipe.batch),
      loaded_on: () => recipe.loadedOn,
      fingerprint: (item) => item.fingerprint,
    }),
  ]);

  const parsed = parse(landed);
  show('parse', parsed.kept, [toTable('silver_payments', parsed.kept, PARSED)], parsed.removed);
  const typed = fixTypes(parsed.kept);
  show('types', typed, [toTable('silver_payments', typed, TYPED)]);
  const standard = standardise(typed, SCENARIOS[recipe.scenario].merchants);
  show('standardise', standard, [toTable('silver_payments', standard, TYPED)]);
  const checked = checkQuality(standard, recipe.loadedOn);
  show('check', checked.kept, [toTable('silver_payments', checked.kept, TYPED)], checked.removed);
  const unique = removeDuplicates(checked.kept);
  show('duplicates', unique.kept, [toTable('silver_payments', unique.kept, TYPED)], unique.removed);
  const payments = convert(unique.kept);
  show('convert', payments, [toTable('silver_payments', payments, CONVERTED)]);

  const months = sumMonths(payments, monthsBefore(recipe.loadedOn, MONTH_COUNT));
  const costs = sumCosts(payments);
  show('model', payments, starSchema(payments));
  show('summarise', payments, [
    toTable('monthly_result', months, {
      month: (item) => item.month,
      payments: (item) => String(item.payments),
      money_in: (item) => cents(item.money_in),
      money_out: (item) => cents(item.money_out),
      result: (item) => cents(item.result),
    }),
    toTable('cost_by_category', costs, {
      category: (item) => item.category,
      payments: (item) => String(item.payments),
      cost: (item) => cents(item.cost),
    }),
  ]);
  show('conclude', payments, []);

  return { recipe, steps, months, costs, payments, findings: conclude(payments, months, parsed.kept) };
}

/** Where a finished payment counts, for following one record to the end. */
export function countedIn({ payments }: Run, record: number): string | null {
  const payment = payments.find((item) => item.record === record);
  return payment ? `Counts in ${monthName(monthOf(payment))} and in ${payment.category}.` : null;
}
