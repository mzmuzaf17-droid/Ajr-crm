import ExcelJS from 'exceljs';
import { cellText, norm, sheetWith, toDate } from '@/features/excel/xlsx';

/** B4.6: the file has one row for one day of one source. */
const HEADERS = ['Sana', 'Manba', 'Summa'] as const;
export const MAX_SPEND_ROWS = 3000;

export interface SpendFileRow {
  row: number;
  source: string;
  /** YYYY-MM-DD */
  day: string;
  /** so'm */
  amount: number;
}
export interface ParsedSpend {
  rows: SpendFileRow[];
  errors: { row: number; error: string }[];
  fatal?: string;
}

/** "$", "€", "USD"…; the locale mark of a number format ("[$-419]") is not a currency. */
const foreign = (s: string) => /[$€£₽]|usd|eur|rub|dollar/i.test(s.replace(/\[\$([^\]-]*)(?:-[^\]]*)?\]/g, '$1'));

/** Whole so'm; undefined — an empty cell, null — not a sum. "12,5" and "$25" are not guessed. */
function toSum(v: ExcelJS.CellValue): number | null | undefined {
  if (v && typeof v === 'object' && 'error' in v) return null;
  if (v && typeof v === 'object' && 'result' in v) return toSum(v.result as ExcelJS.CellValue);
  if (typeof v === 'number') return v >= 0 && Number.isFinite(v) ? Math.round(v) : null;
  const s = cellText(v)
    .toLowerCase()
    .replace(/(so['‘’ʻʼ`]?m|сум|сўм)\.?$/u, '')
    .replace(/\s/g, '');
  if (!s) return undefined;
  if (/^\d+$/.test(s)) return Number(s);
  return /^\d{1,3}([.,])\d{3}(\1\d{3})*$/.test(s) ? Number(s.replace(/[.,]/g, '')) : null;
}

export async function parseSpend(buf: Buffer): Promise<ParsedSpend> {
  const fail = (fatal: string): ParsedSpend => ({ rows: [], errors: [], fatal });
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
  } catch {
    return fail('Faylni o‘qib bo‘lmadi. .xlsx formatidagi Excel fayl yuklang');
  }
  const ws = wb.worksheets[0];
  if (!ws) return fail('Faylda varaq yo‘q');
  const heads: { name: string; i: number }[] = [];
  ws.getRow(1).eachCell((c, i) => void heads.push({ name: cellText(c.value), i }));
  const [days, sources, sums] = HEADERS.map((h) => heads.filter((x) => norm(x.name).startsWith(norm(h))));
  if (sums!.some((x) => foreign(x.name)))
    return fail('“Summa” ustuni so‘mda bo‘lsin. Dollardagi ustunni olib tashlang');
  if ([days, sources, sums].some((x) => x!.length > 1))
    return fail('“Sana”, “Manba” va “Summa” ustunlari bittadan bo‘lsin. Ortiqchasini olib tashlang');
  const [day, source, sum] = [days, sources, sums].map((x) => x![0]?.i);
  if (!day || !source || !sum)
    return fail('1-qatorda “Sana”, “Manba” va “Summa” ustunlari bo‘lishi kerak. Shablonni yuklab oling');

  const rows: SpendFileRow[] = [];
  const errors: ParsedSpend['errors'] = [];
  for (let i = 2; i <= ws.rowCount; i++) {
    const r = ws.getRow(i);
    const text = (c: number) => cellText(r.getCell(c).value).trim();
    const name = text(source).slice(0, 100);
    const d = toDate(r.getCell(day).value);
    const n = toSum(r.getCell(sum).value);
    if (d === undefined && !name && n === undefined) continue; // empty line
    // Every row of a merged cell shows the sum of the first one: three days would get it three times.
    const merged = r.getCell(day).isMerged || r.getCell(sum).isMerged;
    const error = merged
      ? 'Katak birlashtirilgan. Har kunga sana va summani alohida yozing'
      : d === undefined
        ? 'Sana yozilmagan'
        : d === null
          ? `Sana noto‘g‘ri: “${text(day)}” (masalan: 20.11.2026)`
          : !name
            ? 'Manba yozilmagan'
            : n === undefined
              ? 'Summa yozilmagan (reklama bo‘lmagan kunga 0 yozing)'
              : n === null
                ? `Summa noto‘g‘ri: “${text(sum)}”. So‘mda, faqat raqam bilan yozing`
                : foreign(r.getCell(sum).numFmt ?? '')
                  ? 'Summa so‘mda emas. Avval so‘mga o‘tkazing'
                  : null;
    if (error) errors.push({ row: i, error });
    else rows.push({ row: i, source: name, day: d!, amount: n! });
    if (rows.length + errors.length > MAX_SPEND_ROWS)
      return fail(`Bir martada ${MAX_SPEND_ROWS} tagacha qator. Faylni bo‘ling`);
  }
  if (rows.length + errors.length === 0) return fail('Faylda ma’lumot yo‘q');
  return { rows, errors };
}

/** No sample row: a forgotten one would be loaded as real money. The source is chosen from a list. */
export async function buildSpendTemplate(sources: string[]) {
  const { wb, ws } = sheetWith(HEADERS, [14, 30, 18], 'Xarajat');
  ws.getColumn(1).numFmt = 'dd.mm.yyyy';
  ws.getColumn(3).numFmt = '#,##0';
  const list = wb.addWorksheet('Manbalar');
  list.columns = [{ width: 34 }];
  for (const s of sources) list.addRow([s]);
  if (sources.length)
    for (let i = 2; i <= 500; i++)
      ws.getCell(i, 2).dataValidation = {
        type: 'list',
        allowBlank: true,
        formulae: [`Manbalar!$A$1:$A$${sources.length}`],
      };
  const help = wb.addWorksheet('Yo‘riqnoma');
  help.columns = [{ width: 100 }];
  for (const line of [
    '“Xarajat” varag‘ida har qator — bitta manbaning bitta kuni.',
    'Sana: 20.11.2026. Kelajakdagi kun mumkin emas.',
    'Manba: ro‘yxatdan tanlang (“Manbalar” varag‘i).',
    'Summa: so‘mda. Dollardagi hisobotni avval so‘mga o‘tkazing. Reklama bo‘lmagan kunga 0 yozing.',
    'Bir manbaning bir kuni faylda bir marta yoziladi. Kampaniyalar ko‘p bo‘lsa, summasini qo‘shib yozing.',
  ])
    help.addRow([line]);
  return wb.xlsx.writeBuffer();
}
