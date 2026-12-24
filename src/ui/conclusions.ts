import { monthName } from '../pipeline/calendar';
import type { MonthResult } from '../pipeline/gold';
import { euros } from '../pipeline/money';
import type { Run } from '../pipeline/run';
import { make } from './dom';
import { count, leftOver } from './wording';

const READOUT = 'Point at a month to see its numbers.';

function finding(title: string, text: string): HTMLElement {
  return make('li', {}, make('h3', {}, title), make('p', {}, text));
}

/** Rounds up to 1, 2 or 5 followed by zeros, for the top of a chart. */
export function niceTop(value: number): number {
  const size = 10 ** Math.floor(Math.log10(Math.max(value, 1)));
  return ([1, 2, 5].find((step) => step * size >= value) ?? 10) * size;
}

function bar(className: string, part: number, side: 'height' | 'width'): HTMLElement {
  const mark = make('span', { className: `bar ${className}` });
  mark.style[side] = `${(part * 100).toFixed(2)}%`;
  return mark;
}

function showMonths(months: readonly MonthResult[]): HTMLElement {
  const top = niceTop(Math.max(...months.flatMap(({ money_in, money_out }) => [money_in, money_out])));
  const readout = make('p', { className: 'readout' }, READOUT);
  const columns = months.map((item) => {
    const numbers = `${monthName(item.month)}: ${euros(item.money_in)} in, ${euros(item.money_out)} out, ${leftOver(item.result)}.`;
    const column = make(
      'button',
      { className: 'month', label: numbers },
      make('span', { className: 'bars' }, bar('in', item.money_in / top, 'height'), bar('out', item.money_out / top, 'height')),
      make('span', { className: 'name' }, monthName(item.month).slice(0, 3)),
    );
    column.type = 'button';
    for (const event of ['pointerenter', 'focus', 'click']) column.addEventListener(event, () => (readout.textContent = numbers));
    return column;
  });
  const scale = [1, 0.5, 0].map((part) => {
    const line = make('span', { className: 'line' }, euros(top * part));
    line.style.bottom = `${part * 100}%`;
    return line;
  });
  return make(
    'figure',
    { className: 'months' },
    make('figcaption', {}, 'Money in and out each month'),
    make('p', { className: 'legend' }, make('span', { className: 'key in' }, 'In'), make('span', { className: 'key out' }, 'Out')),
    make('div', { className: 'plot' }, make('div', { className: 'scale' }, ...scale), ...columns),
    readout,
  );
}

function showCosts({ costs }: Run): HTMLElement {
  const top = costs[0]?.cost ?? 1;
  const rows = costs.map(({ category, cost }) =>
    make('li', {}, make('span', { className: 'name' }, category), make('span', { className: 'track' }, bar('out', cost / top, 'width')), make('span', { className: 'value' }, euros(cost))),
  );
  return make('figure', { className: 'costs' }, make('figcaption', {}, 'Where the money goes'), make('ul', {}, ...rows));
}

/** The answers at the end of the pipeline, in words first and then as charts. */
export function showConclusions(run: Run): HTMLElement[] {
  const { findings, months, steps } = run;
  if (!findings) return [make('p', {}, 'Too little data survived to say anything. Try new data.')];
  const { moneyIn, moneyOut, best, weakest, biggest, odd, naive } = findings;
  const result = moneyIn - moneyOut;
  const aside = steps.filter(({ name }) => name !== 'duplicates').reduce((sum, { removed }) => sum + removed.size, 0);
  const copies = steps.find(({ name }) => name === 'duplicates')?.removed.size ?? 0;

  const list = make(
    'ul',
    { className: 'findings' },
    finding(
      result >= 0 ? `${euros(result)} is left after ${months.length} months` : `${euros(-result)} more went out than came in`,
      `${euros(moneyIn)} came in and ${euros(moneyOut)} went out. ${monthName(best.month)} was the best month with ${leftOver(best.result)}, and ${monthName(weakest.month)} the weakest with ${leftOver(weakest.result)}.`,
    ),
    finding(`The biggest cost is ${biggest.category.toLowerCase()}`, `It adds up to ${euros(biggest.cost)}, which is ${Math.round((biggest.cost / moneyOut) * 100)}% of all spending.`),
    odd
      ? finding(
          `Check the ${odd.category.toLowerCase()} bill of ${monthName(odd.month)}`,
          `It came to ${euros(odd.cost)}, about ${(odd.cost / odd.usual).toFixed(1)} times the usual ${euros(odd.usual)} a month.`,
        )
      : finding('No bill stands out', 'No category had a month at twice its usual cost.'),
    finding(
      'Without the silver layer, all of this would be wrong',
      `Adding up the amounts as they arrived gives ${euros(naive)}, because it mixes cents, currencies, decimal commas and ${count(copies, 'double payment', 'double payments')}.`,
    ),
  );
  if (aside > 0) {
    list.append(finding(
        `${count(aside, 'payment is', 'payments are')} missing here`,
        `Silver set ${aside === 1 ? 'it' : 'them'} aside. The totals change once someone repairs the source.`,
      ));
  }
  return [make('div', { className: 'conclusions' }, list, make('div', { className: 'charts' }, showMonths(months), showCosts(run)))];
}
