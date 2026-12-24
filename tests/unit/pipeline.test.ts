import { describe, expect, it } from 'vitest';
import { fingerprint } from '../../src/pipeline/bronze';
import { isoDate, monthsBefore } from '../../src/pipeline/calendar';
import { MESS_LEVELS, type MessLevel, type Recipe, generateBatch } from '../../src/pipeline/generate';
import { findOddCost } from '../../src/pipeline/gold';
import { decimal, euros } from '../../src/pipeline/money';
import { countedIn, runPipeline } from '../../src/pipeline/run';
import { RATES, SCENARIOS, type ScenarioName } from '../../src/pipeline/scenarios';
import { checkQuality, convert, editDistance, parse, readAmount, readDate, removeDuplicates, standardise } from '../../src/pipeline/silver';
import { compareRow } from '../../src/pipeline/table';
import { coinSpots } from '../../src/world/coins';

const recipe: Recipe = { scenario: 'bakery', mess: 'messy', batch: 7, loadedOn: '2026-12-24' };
const scenarios = Object.keys(SCENARIOS) as ScenarioName[];
const messLevels = Object.keys(MESS_LEVELS) as MessLevel[];
const recipes = scenarios.flatMap((scenario) =>
  messLevels.flatMap((mess) => Array.from({ length: 25 }, (_, batch) => ({ ...recipe, scenario, mess, batch }))),
);

describe('the whole pipeline, on 225 batches', () => {
  it('recovers exactly the payments that were not damaged beyond repair', () => {
    for (const each of recipes) {
      const { truth, lost } = generateBatch(each);
      const expected = truth.filter(({ id }) => !lost.has(id)).map(({ id, date, merchant, category, amount, currency }) =>
        [id, date, merchant, category, amount, currency].join(),
      );
      const found = runPipeline(each).payments.map((item) =>
        [item.payment_id, item.paid_on, item.merchant, item.category, item.amount, item.currency].join(),
      );
      expect(found.sort(), JSON.stringify(each)).toEqual(expected.sort());
    }
  });

  it('never loses a record without a reason', () => {
    for (const each of recipes) {
      const { steps } = runPipeline(each);
      steps.slice(1).forEach((step, index) => {
        const before = steps[index]?.records ?? [];
        expect([...step.records, ...step.removed.keys()].sort()).toEqual([...before].sort());
      });
    }
  });

  it('gives gold totals that match the payments', () => {
    for (const each of recipes) {
      const { payments, months, costs, findings } = runPipeline(each);
      const total = payments.reduce((sum, { amount_eur }) => sum + amount_eur, 0);
      expect(months.reduce((sum, { result }) => sum + result, 0)).toBe(total);
      expect(months.reduce((sum, item) => sum + item.payments, 0)).toBe(payments.length);
      expect(costs.reduce((sum, { cost }) => sum + cost, 0)).toBe(findings?.moneyOut);
    }
  });

  it('keeps the number of records light enough for the page', () => {
    const counts = recipes.map((each) => runPipeline(each).steps[0]?.records.length ?? 0);
    expect(Math.min(...counts)).toBeGreaterThan(80);
    expect(Math.max(...counts)).toBeLessThan(180);
  });
});

describe('the coins', () => {
  it('has one coin for every record in every step, and never two in one place', () => {
    for (const each of recipes) {
      const run = runPipeline(each);
      run.steps.forEach((step, index) => {
        const coins = coinSpots(run, index);
        expect(coins).toHaveLength(run.steps[0]?.records.length ?? 0);
        const seen = coins.filter(({ gone }) => !gone).map(({ x, y, z }) => [x, y, z].map((side) => side.toFixed(3)).join());
        expect(new Set(seen).size, `${step.name} ${JSON.stringify(each)}`).toBe(seen.length);
      });
    }
  });
});

describe('one batch', () => {
  it('is the same for the same number, and different for another', () => {
    expect(generateBatch(recipe)).toEqual(generateBatch(recipe));
    expect(generateBatch({ ...recipe, batch: 8 })).not.toEqual(generateBatch(recipe));
  });

  it('has more damage when it is messier', () => {
    const lost = messLevels.map((mess) => generateBatch({ ...recipe, mess }).lost.size);
    expect(lost).toEqual([...lost].sort((a, b) => a - b));
  });

  it('says where a payment counts, and nothing for a removed record', () => {
    const run = runPipeline(recipe);
    const [removed = 0] = run.steps.flatMap((step) => [...step.removed.keys()]);
    expect(countedIn(run, run.payments[0]?.record ?? 0)).toMatch(/^Counts in [A-Z][a-z]{2} 2026 and in /);
    expect(countedIn(run, removed)).toBeNull();
  });
});

describe('reading values', () => {
  it.each([
    ['03.09.2026', '2026-09-03'],
    ['2026-09-03T09:30:00Z', '2026-09-03'],
    ['3 Sep 2026', '2026-09-03'],
    ['31.02.2026', null],
    ['3 Foo 2026', null],
    ['', null],
  ])('reads the date "%s" as %s', (text, date) => expect(readDate(text)).toBe(date));

  it.each([
    ['-1.234,50', -123450],
    ['-1,234.50', -123450],
    ['-123450', -123450],
    ['12,05', 1205],
    ['', null],
    ['n/a', null],
    ['1e9', null],
  ])('reads the amount "%s" as %s cents', (text, amount) => expect(readAmount(text)).toBe(amount));

  it('knows leap days', () => {
    expect(isoDate(2028, 2, 29)).toBe('2028-02-29');
    expect(isoDate(2027, 2, 29)).toBeNull();
  });

  it('lists whole months across a new year', () => {
    expect(monthsBefore('2027-02-10', 3)).toEqual(['2026-11', '2026-12', '2027-01']);
  });

  it('writes money', () => {
    expect(decimal(-123450)).toBe('-1234.50');
    expect(euros(123456)).toBe('€1,235');
    expect(euros(-20)).toBe('€0');
  });
});

describe('silver', () => {
  const typed = { record: 1, payment_id: 'BK-1', paid_on: '2026-09-03', merchant: 'x', category: '', amount: 100, currency: 'EUR' };

  it.each(['{"id":', 'null', '[]', '{"id":"CT-1"}', '7'])('sets the broken card line %s aside', (text) => {
    const { kept, removed } = parse([{ record: 1, source: 'cards.jsonl', line: 1, text, fingerprint: '' }]);
    expect(kept).toEqual([]);
    expect(removed.get(1)).toBe('The line is cut off');
  });

  it.each([
    [{ paid_on: null }, 'The date does not exist'],
    [{ paid_on: '2066-09-03' }, 'The date is in the future'],
    [{ amount: null }, 'The amount is missing'],
    [{ currency: '???' }, 'The currency is unknown'],
    [{ currency: 'constructor' }, 'The currency is unknown'],
  ])('rejects %o', (fault, reason) => {
    expect(checkQuality([{ ...typed, ...fault }], '2026-12-24').removed.get(1)).toBe(reason);
  });

  it('repairs a name, a category and a currency', () => {
    const [fixed] = standardise([{ ...typed, merchant: '  godlen   MILL ', currency: ' £' }], SCENARIOS.bakery.merchants);
    expect(fixed).toMatchObject({ merchant: 'Golden Mill', category: 'Ingredients', currency: 'GBP' });
  });

  it('rounds halves away from zero, like the SQL', () => {
    const payment = { ...typed, amount: -9850, currency: 'GBP' as const };
    expect(convert([payment, { ...payment, amount: 9850 }]).map(({ amount_eur }) => amount_eur)).toEqual([-11328, 11328]);
  });

  it('leaves an unknown merchant alone', () => {
    const [same] = standardise([{ ...typed, merchant: 'Somebody Else' }], SCENARIOS.bakery.merchants);
    expect(same?.merchant).toBe('Somebody Else');
  });

  it('keeps the first of two copies', () => {
    const { kept, removed } = removeDuplicates([typed, { ...typed, record: 2 }]);
    expect(kept.map(({ record }) => record)).toEqual([1]);
    expect(removed.get(2)).toBe('Same payment as record 1');
  });

  it('counts the letters between two words', () => {
    expect(editDistance('kitten', 'sitting')).toBe(3);
    expect(editDistance('', 'abc')).toBe(3);
  });

  it.each(scenarios)('cannot mix up two merchants of %s because of typos', (scenario) => {
    const names = SCENARIOS[scenario].merchants.map(({ name }) => name.toLowerCase());
    for (const name of names) {
      for (const other of names) if (name !== other) expect(editDistance(name, other)).toBeGreaterThan(4);
    }
  });
});

describe('gold', () => {
  const bill = (month: string, cost: number) => ({
    record: 1, payment_id: '', paid_on: `${month}-01`, merchant: '', category: 'Energy', amount: -cost, currency: 'EUR' as const, rate: RATES.EUR, amount_eur: -cost,
  });

  it('finds a bill far above the usual one', () => {
    const bills = [bill('2026-07', 100), bill('2026-08', 110), bill('2026-09', 330)];
    expect(findOddCost(bills, ['2026-07', '2026-08', '2026-09'])).toMatchObject({ category: 'Energy', month: '2026-09', usual: 110 });
  });

  it('stays quiet when nothing stands out', () => {
    expect(findOddCost([bill('2026-07', 100), bill('2026-08', 120)], ['2026-07', '2026-08'])).toBeNull();
  });
});

describe('showing changes', () => {
  it('marks a changed value, but not a new column', () => {
    const before = { record: 1, cells: { merchant: ' mill', amount: '' } };
    const after = { record: 1, cells: { merchant: 'Mill', amount: null, rate: '1.00' } };
    expect(compareRow(['merchant', 'amount', 'rate'], after, before)).toEqual([
      { value: 'Mill', before: ' mill' },
      { value: null, before: '' },
      { value: '1.00' },
    ]);
  });

  it('gives different lines different fingerprints', () => {
    expect(fingerprint('a')).toBe('e40c292c');
    expect(fingerprint('b')).not.toBe(fingerprint('a'));
  });
});
