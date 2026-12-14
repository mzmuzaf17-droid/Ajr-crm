import { Readable } from 'node:stream';
import ExcelJS from 'exceljs';
import { REASON_LABEL, STAGE_LABEL, STAGES, type LostReason, type Stage } from '@/lib/labels';

/** Import template (agreed 2026-12-01): one sheet, these columns, row 1 = headers. */
export const HEADERS = ['Ism', 'Telefon', 'Mahsulot', 'Viloyat', 'Manzil', 'Sana', 'Etap'] as const;
const KEY: Record<(typeof HEADERS)[number], keyof ImportRow> = {
  Ism: 'full_name',
  Telefon: 'phone',
  Mahsulot: 'product',
  Viloyat: 'region',
  Manzil: 'address',
  Sana: 'date',
  Etap: 'stage',
};

export interface ImportRow {
  row: number;
  full_name: string;
  phone: string;
  product?: string;
  region?: string;
  address?: string;
  /** YYYY-MM-DD */
  date?: string;
  stage?: Stage;
}

/** Letters only, lower case: “Ko‘tarmadi”, "ko'tarmadi", "KOTARMADI" are the same. */
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9а-яё]/g, '');
const STAGE_BY_NAME = new Map<string, Stage>(
  STAGES.flatMap((s) => [
    [norm(STAGE_LABEL[s]), s],
    [norm(s), s],
  ]),
);
STAGE_BY_NAME.set('yangi', 'new');
// Old stage names still found in operators' files.
for (const [old, s] of [
  ['Yangi lead', 'new'],
  ['Ko‘tarmadi', 'no_answer'],
  ['Maslahatlashadi', 'consulting'],
  ['Most zakaz', 'almost'],
  ['Atkaz', 'refused'],
] as const)
  STAGE_BY_NAME.set(norm(old), s);

function cellText(v: ExcelJS.CellValue): string {
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object') {
    if ('text' in v && typeof v.text === 'string') return v.text;
    if ('result' in v) return cellText(v.result as ExcelJS.CellValue);
    if ('richText' in v) return v.richText.map((t) => t.text).join('');
    return '';
  }
  return String(v).trim();
}

function toDate(v: ExcelJS.CellValue): string | null | undefined {
  if (v == null || v === '') return undefined;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const s = cellText(v);
  if (!s) return undefined;
  let m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(s);
  if (m) return `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`;
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return null;
}

export interface ParsedImport {
  rows: ImportRow[];
  errors: { row: number; error: string }[];
  fatal?: string;
}

export async function parseImport(buf: Buffer | ArrayBuffer, format: 'xlsx' | 'csv' = 'xlsx'): Promise<ParsedImport> {
  const wb = new ExcelJS.Workbook();
  try {
    if (format === 'csv') {
      const text = Buffer.from(buf as ArrayBuffer)
        .toString('utf8')
        .replace(/^\uFEFF/, '');
      const head = text.split(/\r?\n/, 1)[0] ?? '';
      // Excel in Uzbek/Russian locales saves CSV with ";".
      const delimiter = head.split(';').length > head.split(',').length ? ';' : ',';
      await wb.csv.read(Readable.from([text]), { map: (v: unknown) => v, parserOptions: { delimiter } });
    } else await wb.xlsx.load(buf as ArrayBuffer);
  } catch {
    return { rows: [], errors: [], fatal: 'Faylni o‘qib bo‘lmadi. Excel (.xlsx) yoki CSV fayl yuklang' };
  }
  const ws = wb.worksheets[0];
  if (!ws) return { rows: [], errors: [], fatal: 'Faylda varaq yo‘q' };
  const col: Partial<Record<keyof ImportRow, number>> = {};
  ws.getRow(1).eachCell((c, i) => {
    const h = HEADERS.find((x) => norm(x) === norm(cellText(c.value)));
    if (h) col[KEY[h]] = i;
  });
  if (!col.full_name || !col.phone)
    return {
      rows: [],
      errors: [],
      fatal: '1-qatorda “Ism” va “Telefon” ustunlari bo‘lishi kerak. Shablonni yuklab oling',
    };

  const rows: ImportRow[] = [];
  const errors: ParsedImport['errors'] = [];
  for (let i = 2; i <= ws.rowCount; i++) {
    const r = ws.getRow(i);
    const get = (k: keyof ImportRow) => (col[k] ? cellText(r.getCell(col[k]).value) : '');
    const out: ImportRow = { row: i, full_name: get('full_name'), phone: get('phone') };
    if (!out.full_name && !out.phone && !get('product') && !get('stage')) continue; // empty line
    for (const k of ['product', 'region', 'address'] as const) if (get(k)) out[k] = get(k).slice(0, 300);
    const stageText = get('stage');
    if (stageText) {
      const st = STAGE_BY_NAME.get(norm(stageText));
      if (!st) {
        errors.push({ row: i, error: `Etap noma’lum: “${stageText}”` });
        continue;
      }
      out.stage = st;
    }
    if (col.date) {
      const d = toDate(r.getCell(col.date).value);
      if (d === null) {
        errors.push({ row: i, error: `Sana noto‘g‘ri: “${get('date')}” (masalan: 20.11.2026)` });
        continue;
      }
      if (d) out.date = d;
    }
    out.full_name = out.full_name.slice(0, 100);
    rows.push(out);
  }
  if (rows.length + errors.length === 0) return { rows, errors, fatal: 'Faylda ma’lumot yo‘q' };
  return { rows, errors };
}

function sheetWith(headers: readonly string[], widths: number[]) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'AJR CRM';
  const ws = wb.addWorksheet('Lidlar', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = headers.map((h, i) => ({ header: h, width: widths[i] ?? 16 }));
  ws.getRow(1).font = { bold: true };
  return { wb, ws };
}

export async function buildTemplate() {
  const { wb, ws } = sheetWith(HEADERS, [24, 18, 22, 16, 30, 12, 16]);
  ws.addRow(['Namuna Mijoz', '+998 90 123 45 67', 'Ajr for Kids', 'Toshkent', 'Chilonzor 5', '20.11.2026', 'Yangi']);
  ws.getRow(2).font = { italic: true, color: { argb: 'FF888888' } };
  const help = wb.addWorksheet('Yo‘riqnoma');
  help.columns = [{ width: 100 }];
  for (const line of [
    'Ism va Telefon — majburiy. Qolganlari ixtiyoriy.',
    'Telefon: +998 90 123 45 67, 90 123 45 67 yoki 998901234567.',
    'Sana: 20.11.2026 (bo‘sh bo‘lsa — bugun).',
    `Etap: ${STAGES.filter((s) => s !== 'confirmed' && s !== 'success')
      .map((s) => STAGE_LABEL[s])
      .join(', ')}. Bo‘sh bo‘lsa — Yangi. Buyurtmani kartada kiriting.`,
    'Shu telefon bilan ochiq lid bo‘lsa — qator o‘tkazib yuboriladi (dubl).',
    '2-qatordagi namunani o‘chirib, o‘z ma’lumotingizni yozing.',
  ])
    help.addRow([line]);
  return wb.xlsx.writeBuffer();
}

export interface ExportRow {
  full_name: string;
  phone_e164: string;
  product_name: string | null;
  region: string | null;
  address: string | null;
  created_at: Date;
  stage: Stage;
  source_name: string;
  owner_name: string | null;
  order_total: number | null;
  lost_reason: LostReason | null;
  loss_reason_name?: string | null;
}

const dmy = (d: Date) =>
  new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Asia/Tashkent',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(d));

/** Export: no questionnaire (health) answers — ever. */
export async function buildExport(rows: ExportRow[]) {
  const { wb, ws } = sheetWith(
    ['Ism', 'Telefon', 'Mahsulot', 'Viloyat', 'Manzil', 'Sana', 'Etap', 'Manba', 'Mas’ul', 'Summa', 'Sabab'],
    [24, 16, 22, 16, 30, 12, 16, 18, 20, 14, 18],
  );
  for (const r of rows)
    ws.addRow([
      r.full_name,
      r.phone_e164,
      r.product_name ?? '',
      r.region ?? '',
      r.address ?? '',
      dmy(r.created_at),
      STAGE_LABEL[r.stage],
      r.source_name,
      r.owner_name ?? '',
      r.order_total == null ? '' : Number(r.order_total),
      r.loss_reason_name ?? (r.lost_reason ? REASON_LABEL[r.lost_reason] : ''),
    ]);
  ws.getColumn(10).numFmt = '#,##0';
  return wb.xlsx.writeBuffer();
}

/** Salary report for the accountant: one row per operator, totals at the bottom. */
export async function buildSalary(
  rows: {
    room_name: string | null;
    operator_name: string;
    leads: number;
    orders: number;
    orders_sum: number;
    success: number;
    success_sum: number;
    refused: number;
    pay: number;
  }[],
) {
  const { wb, ws } = sheetWith(
    [
      'Xona',
      'Operator',
      'Lidlar',
      'Buyurtmalar',
      'Buyurtma summasi',
      'Muvaffaqiyatli',
      'Muvaffaqiyatli summa',
      'Rad etildi',
      'Oylik',
    ],
    [16, 24, 10, 12, 18, 14, 20, 12, 16],
  );
  ws.name = 'Oylik';
  const sum = (k: keyof (typeof rows)[number]) => rows.reduce((s, r) => s + Number(r[k]), 0);
  for (const r of rows)
    ws.addRow([
      r.room_name ?? '',
      r.operator_name,
      r.leads,
      r.orders,
      Number(r.orders_sum),
      r.success,
      Number(r.success_sum),
      r.refused,
      Number(r.pay),
    ]);
  const t = ws.addRow([
    'Jami',
    '',
    sum('leads'),
    sum('orders'),
    sum('orders_sum'),
    sum('success'),
    sum('success_sum'),
    sum('refused'),
    sum('pay'),
  ]);
  t.font = { bold: true };
  for (const c of [5, 7, 9]) ws.getColumn(c).numFmt = '#,##0';
  return wb.xlsx.writeBuffer();
}
