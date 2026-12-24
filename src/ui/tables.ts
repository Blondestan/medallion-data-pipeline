import type { Step } from '../pipeline/run';
import { type CellChange, type Row, type Table, type Value, compareRow, findRow } from '../pipeline/table';
import { make, makeButton } from './dom';

interface ShownRow {
  row: Row;
  changes: CellChange[];
}

function showValue(value: Value): Node {
  if (value === null) return make('span', { className: 'null' }, 'NULL');
  if (value === '') return make('span', { className: 'null' }, 'empty');
  return document.createTextNode(value);
}

export function showChange(change: CellChange): Node[] {
  if (change.before === undefined) return [showValue(change.value)];
  return [make('del', {}, showValue(change.before)), document.createTextNode(' '), make('ins', {}, showValue(change.value))];
}

const isChanged = ({ changes }: ShownRow) => changes.some((change) => 'before' in change);

function showTable(
  title: string,
  columns: readonly string[],
  rows: readonly ShownRow[],
  newColumns: ReadonlySet<string>,
  onFollow: (record: number) => void,
): HTMLElement {
  const hasRecords = rows.some(({ row }) => row.record !== null);
  const heads = [...(hasRecords ? ['record'] : []), ...columns].map((column) => {
    const head = make('th', { className: newColumns.has(column) ? 'new' : '' }, column);
    head.scope = 'col';
    return head;
  });
  const body = rows.map(({ row, changes }) => {
    const cells = changes.map((change) => make('td', {}, ...showChange(change)));
    const { record } = row;
    if (record === null) return make('tr', {}, ...cells);
    const follow = makeButton('record', () => onFollow(record), String(record));
    follow.setAttribute('aria-label', `Follow record ${record}`);
    return make('tr', {}, make('td', {}, follow), ...cells);
  });
  const frame = make(
    'div',
    { className: 'frame', label: title },
    make('table', {}, make('thead', {}, make('tr', {}, ...heads)), make('tbody', {}, ...body)),
  );
  // Lets keyboard users scroll the table, which a browser only does for an element that can take the focus.
  frame.tabIndex = 0;
  frame.setAttribute('role', 'region');
  return make('div', { className: 'table' }, make('h3', {}, title), frame);
}

function showRemoved(step: Step, before: Step, onFollow: (record: number) => void): HTMLElement {
  const columns = ['reason', ...(before.tables[0]?.columns ?? [])];
  const rows = [...step.removed].map(([record, reason]) => {
    const cells = { ...findRow(before.tables, record)?.row.cells, reason };
    const row = { record, cells };
    return { row, changes: compareRow(columns, row, null) };
  });
  const title = step.name === 'duplicates' ? `Second copies left out (${rows.length})` : `Set aside with a reason (${rows.length})`;
  const table = showTable(title, columns, rows, new Set(), onFollow);
  table.classList.add('removed');
  return table;
}

/** Shows what a step made: the records it took out, and its tables with every change marked. */
export function showStep(step: Step, before: Step | undefined, onFollow: (record: number) => void): HTMLElement[] {
  const parts: HTMLElement[] = [];
  if (before && step.removed.size > 0) parts.push(showRemoved(step, before, onFollow));

  // Text split into columns, or columns into tables, is not a change to a value.
  const isComparable = (table: Table) => before?.tables.some(({ name }) => name === table.name) ?? false;
  for (const table of step.tables) {
    const earlier = isComparable(table) ? (before?.tables ?? []) : [];
    const rows = table.rows.map((row) => ({
      row,
      changes: compareRow(table.columns, row, row.record === null ? null : (findRow(earlier, row.record)?.row ?? null)),
    }));
    const oldColumns = new Set(earlier.flatMap(({ columns }) => columns));
    const newColumns = new Set(oldColumns.size ? table.columns.filter((column) => !oldColumns.has(column)) : []);
    const changed = rows.filter(isChanged);
    const title = (shown: readonly ShownRow[]) =>
      shown === rows ? `${table.name} (${rows.length})` : `${table.name} (${shown.length} changed of ${rows.length})`;
    const draw = (shown: readonly ShownRow[]) => showTable(title(shown), table.columns, shown, newColumns, onFollow);
    if (changed.length === 0) {
      parts.push(draw(rows));
      continue;
    }

    let current = draw(changed);
    const filter = make('input');
    filter.type = 'checkbox';
    filter.checked = true;
    filter.addEventListener('change', () => {
      const next = draw(filter.checked ? changed : rows);
      current.replaceWith(next);
      current = next;
    });
    parts.push(make('label', { className: 'filter' }, filter, 'Show only what changed'), current);
  }
  return parts;
}
