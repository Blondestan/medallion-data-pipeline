import { type Run, countedIn } from '../pipeline/run';
import { type Row, compareRow, findRow } from '../pipeline/table';
import { make, makeButton } from './dom';
import { showChange } from './tables';

/** The story of one record, from the raw line to the month it counts in. */
export function showTrail(run: Run, record: number, onClose: () => void): HTMLElement[] {
  const list = make('ol', { className: 'trail' });
  let before: Row | null = null;
  for (const step of run.steps) {
    const reason = step.removed.get(record);
    if (reason) {
      list.append(item(step.title, step.layer, make('strong', {}, `${reason}. It stops here.`)));
      break;
    }
    const found = findRow(step.tables, record);
    if (!found) continue;
    const { table, row } = found;
    if (step.name === 'arrive') {
      list.append(item(step.title, step.layer, `${table.name}: `, make('code', {}, row.cells.text ?? '')));
    } else if (step.name === 'model') {
      list.append(item(step.title, step.layer, countedIn(run, record) ?? ''));
    } else {
      const known: Row['cells'] = before?.cells ?? {};
      const facts = compareRow(table.columns, row, before).flatMap((change, index) => {
        const column = table.columns[index] ?? '';
        const isNew = !Object.hasOwn(known, column);
        return isNew || 'before' in change ? [make('span', { className: 'fact' }, make('b', {}, column), ' ', ...showChange(change))] : [];
      });
      list.append(item(step.title, step.layer, ...(facts.length ? facts : ['Nothing to change.'])));
    }
    before = row;
  }
  return [make('h3', {}, `The journey of record ${record}`), list, makeButton('tag', onClose, 'Back to the table')];
}

function item(title: string, layer: string, ...content: (Node | string)[]): HTMLLIElement {
  const entry = make('li', {}, make('h4', {}, title), make('p', {}, ...content));
  entry.dataset.layer = layer;
  return entry;
}
