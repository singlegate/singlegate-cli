/** status and progress for people; on stderr so stdout stays clean for --json and pipes */
export function info(message: string): void {
  process.stderr.write(`${message}\n`);
}

/** a warning on stderr, marked as one */
export function warn(message: string): void {
  process.stderr.write(`Warning: ${message}\n`);
}

/** a value as indented JSON on stdout */
export function printJson(value: unknown): void {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

export type Row = Record<string, string | number | boolean | null | undefined>;

/** a plain, aligned table; columns name the row keys to show, in order, with their headings */
export function printTable(
  rows: Row[],
  columns: [key: string, heading: string][],
): void {
  if (rows.length === 0) {
    info("Nothing to show.");
    return;
  }
  const cell = (value: Row[string]) =>
    value === null || value === undefined ? "—" : String(value);
  const widths = columns.map(([key, heading]) =>
    Math.max(heading.length, ...rows.map((row) => cell(row[key]).length)),
  );
  const line = (values: string[]) =>
    values
      .map((value, i) => value.padEnd(widths[i]))
      .join("  ")
      .trimEnd();

  process.stdout.write(
    `${line(columns.map(([, heading]) => heading.toUpperCase()))}\n`,
  );
  for (const row of rows) {
    process.stdout.write(`${line(columns.map(([key]) => cell(row[key])))}\n`);
  }
}

/** prints rows as a table, or the original items as JSON when --json is set */
export function printList<T>(
  items: T[],
  json: boolean,
  toRow: (item: T) => Row,
  columns: [key: string, heading: string][],
): void {
  if (json) {
    printJson(items);
    return;
  }
  printTable(items.map(toRow), columns);
}
