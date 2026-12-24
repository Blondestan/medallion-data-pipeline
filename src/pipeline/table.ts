/** One table as the visitor sees it. Every value is already text, and null means NULL. */
export interface Table {
  name: string;
  columns: readonly string[];
  rows: readonly Row[];
}

export interface Row {
  /** The number that a record keeps through all layers, or null when a row sums up many records. */
  record: number | null;
  cells: Readonly<Record<string, Value>>;
}

export type Value = string | null;

/** What a step did to one cell. `before` is only there when the value was different. */
export interface CellChange {
  value: Value;
  before?: Value;
}

export function findRow(tables: readonly Table[], record: number): { table: Table; row: Row } | null {
  for (const table of tables) {
    const row = table.rows.find((candidate) => candidate.record === record);
    if (row) return { table, row };
  }
  return null;
}

/** Compares a row with the same record one step earlier. New columns do not count as changes. */
export function compareRow(columns: readonly string[], row: Row, before: Row | null): CellChange[] {
  return columns.map((column) => {
    const value = row.cells[column] ?? null;
    const earlier = before && Object.hasOwn(before.cells, column) ? (before.cells[column] ?? null) : value;
    return earlier === value ? { value } : { value, before: earlier };
  });
}
