/**
 * Formula-injection safe RFC 4180 CSV serialization.
 * Escapes any cell starting with =, +, -, @, tab, or CR by prefixing a single quote
 * so spreadsheet applications do not execute cell values as formulas.
 */
const FORMULA_PREFIX_REGEX = /^[\s]*[=+\-@\t\r]/;

export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }

  let text = value instanceof Date ? value.toISOString() : String(value);

  if (text.length > 0 && FORMULA_PREFIX_REGEX.test(text)) {
    text = `'${text}`;
  }

  const needsQuotes =
    text.includes(',') ||
    text.includes('"') ||
    text.includes('\n') ||
    text.includes('\r');

  if (needsQuotes) {
    return `"${text.replace(/"/g, '""')}"`;
  }

  return text;
}

export function buildCsvDocument(
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<unknown>>,
): string {
  const lines: string[] = [headers.map((h) => escapeCsvCell(h)).join(',')];
  for (const row of rows) {
    lines.push(row.map((cell) => escapeCsvCell(cell)).join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
}
