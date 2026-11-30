/**
 * One CSV cell. Text that a spreadsheet would run as a formula (= + - @, tab, CR at the start)
 * gets a leading apostrophe (plain numbers such as +998… stay as they are): names come from public forms (OWASP "CSV injection").
 */
export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number' || typeof v === 'bigint') return String(v);
  let s = v instanceof Date ? v.toISOString() : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^[+-]?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
