/** Quotes a CSV cell and neutralises spreadsheet formulas in user-supplied text. */
export function toCsvCell(val: unknown): string {
  const s = val === null || val === undefined ? "" : String(val);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}
