import { inflateRawSync } from 'node:zlib';

/**
 * Lead import files (S20; AC-120, AC-122). Pure and dependency-free: CSV (comma, semicolon or tab;
 * UTF-8 or UTF-16 as Facebook exports it) and the first sheet of an .xlsx (a zip of XML files).
 */

export const MAX_ROWS = 5000;
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_INFLATED = 40 * 1024 * 1024; // zip-bomb guard per entry

export function decodeText(buf: Buffer): string {
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.subarray(2).toString('utf16le');
  if (buf[0] === 0xfe && buf[1] === 0xff) {
    const le = Buffer.from(buf.subarray(2));
    for (let i = 0; i + 1 < le.length; i += 2) [le[i], le[i + 1]] = [le[i + 1]!, le[i]!];
    return le.toString('utf16le');
  }
  const s = buf.toString('utf8');
  return s.charCodeAt(0) === 0xfeff ? s.slice(1) : s;
}

export function parseCsv(text: string): string[][] {
  const firstLine = text.slice(0, text.search(/\r?\n|$/));
  const count = (ch: string) => firstLine.split(ch).length - 1;
  const sep = [',', ';', '\t'].sort((a, b) => count(b) - count(a))[0]!;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

/** Files of a zip archive by name (only what an .xlsx needs). */
function unzip(buf: Buffer, wanted: (name: string) => boolean): Map<string, string> {
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error('XLSX fayl buzilgan');
  const count = buf.readUInt16LE(end + 10);
  let p = buf.readUInt32LE(end + 16);
  const out = new Map<string, string>();
  for (let k = 0; k < count && k < 2000; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('XLSX fayl buzilgan');
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const rawSize = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extra = buf.readUInt16LE(p + 30);
    const comment = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8');
    p += 46 + nameLen + extra + comment;
    if (!wanted(name)) continue;
    if (rawSize > MAX_INFLATED) throw new Error('XLSX fayl juda katta');
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + size);
    const raw = method === 0 ? data : inflateRawSync(data, { maxOutputLength: MAX_INFLATED });
    out.set(name, raw.toString('utf8'));
  }
  return out;
}

function unescapeXml(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) => {
    if (e[0] === '#')
      return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
    return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e.toLowerCase()]!;
  });
}

const texts = (xml: string) => [...xml.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) => unescapeXml(m[1]!)).join('');

function colIndex(ref: string): number {
  let n = 0;
  for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export function readXlsx(buf: Buffer): string[][] {
  const files = unzip(buf, (n) => (n.startsWith('xl/') && n.endsWith('.xml')) || n.endsWith('.rels'));
  const shared = [...(files.get('xl/sharedStrings.xml') ?? '').matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((m) =>
    texts(m[1]!),
  );
  const rid = /<sheet\b[^>]*r:id="([^"]+)"/.exec(files.get('xl/workbook.xml') ?? '')?.[1];
  const rels = files.get('xl/_rels/workbook.xml.rels') ?? '';
  const target = rid
    ? (new RegExp(`<Relationship\\b[^>]*Id="${rid}"[^>]*Target="([^"]+)"`).exec(rels)?.[1] ??
      new RegExp(`<Relationship\\b[^>]*Target="([^"]+)"[^>]*Id="${rid}"`).exec(rels)?.[1])
    : undefined;
  const path = target ? (target.startsWith('/') ? target.slice(1) : `xl/${target}`) : 'xl/worksheets/sheet1.xml';
  const sheet = files.get(path) ?? files.get('xl/worksheets/sheet1.xml');
  if (!sheet) throw new Error('XLSX faylda varaq topilmadi');
  const rows: string[][] = [];
  for (const m of sheet.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const row: string[] = [];
    for (const c of m[1]!.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1]!;
      const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1];
      const type = /\bt="(\w+)"/.exec(attrs)?.[1];
      const body = c[2] ?? '';
      const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      let value = '';
      if (type === 's') value = shared[Number(v)] ?? '';
      else if (type === 'inlineStr') value = texts(body);
      else if (v !== undefined) {
        value = unescapeXml(v);
        if (/^-?\d+(\.\d+)?e[+-]?\d+$/i.test(value))
          value = Number(value).toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 0 });
      }
      const at = ref ? colIndex(ref) : row.length;
      while (row.length < at) row.push('');
      row[at] = value;
    }
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

export function readTable(fileName: string, buf: Buffer): string[][] {
  if (buf.length > MAX_FILE_BYTES) throw new Error('Fayl 5 MB dan katta');
  const ext = fileName.toLowerCase().split('.').pop();
  if (ext === 'csv' || ext === 'txt') return parseCsv(decodeText(buf));
  if (ext === 'xlsx') return readXlsx(buf);
  throw new Error('Faqat CSV yoki XLSX fayl yuklang');
}

export interface ImportRow {
  /** Line number in the file (header = 1). */
  row: number;
  name: string;
  phone: string;
  product: string | null;
  externalId: string | null;
  utm: Record<string, string>;
  answers: Record<string, string>;
}

const norm = (h: string) =>
  h
    .toLowerCase()
    .replace(/['‘’ʼ`.]/g, '')
    .replace(/[\s_-]+/g, '');
const NAME = ['ism', 'fish', 'fio', 'name', 'fullname', 'ismfamiliya', 'mijoz', 'klient'];
const PHONE = ['telefon', 'telefonraqam', 'telefonraqami', 'phone', 'phonenumber', 'tel', 'raqam', 'nomer', 'mobile'];
const PRODUCT = ['mahsulot', 'product', 'yonalish'];
const EXTERNAL = ['id', 'leadid'];
// Facebook lead export: these go to UTM; the rest of its service columns are dropped.
const FB_UTM: Record<string, string> = {
  platform: 'utm_source',
  campaignname: 'utm_campaign',
  adname: 'utm_content',
  adsetname: 'utm_term',
};
const FB_DROP = new Set(['createdtime', 'adid', 'adsetid', 'campaignid', 'formid', 'isorganic', 'leadstatus']);

export function mapRows(table: string[][]): { rows: ImportRow[]; errors: { row: number; reason: string }[] } {
  const [header = [], ...body] = table;
  const keys = header.map((h) => norm(h));
  const find = (list: string[]) => keys.findIndex((k) => list.includes(k));
  const iName = find(NAME);
  const iPhone = find(PHONE);
  if (iName < 0 || iPhone < 0) throw new Error('Faylda Ism va Telefon ustunlari bo‘lishi kerak');
  if (body.length > MAX_ROWS) throw new Error(`Bir faylda ko‘pi bilan ${MAX_ROWS} qator bo‘lsin`);
  const iProduct = find(PRODUCT);
  const iExternal = find(EXTERNAL);
  const rows: ImportRow[] = [];
  const errors: { row: number; reason: string }[] = [];
  body.forEach((cells, i) => {
    const row = i + 2;
    const get = (j: number) => (j >= 0 ? (cells[j] ?? '').trim() : '');
    if (cells.every((c) => c.trim() === '')) return;
    const name = get(iName).slice(0, 120);
    const phone = get(iPhone).replace(/^p:/, '').slice(0, 40);
    if (!name) return void errors.push({ row, reason: 'Ism yo‘q' });
    if (!phone) return void errors.push({ row, reason: 'Telefon yo‘q' });
    const utm: Record<string, string> = {};
    const answers: Record<string, string> = {};
    header.forEach((h, j) => {
      if ([iName, iPhone, iProduct, iExternal].includes(j)) return;
      const k = keys[j]!;
      const v = get(j);
      if (!v || FB_DROP.has(k)) return;
      if (FB_UTM[k]) utm[FB_UTM[k]] = v.slice(0, 200);
      else if (Object.keys(answers).length < 50) answers[h.trim().slice(0, 100)] = v.slice(0, 1000);
    });
    rows.push({
      row,
      name,
      phone,
      product: get(iProduct).slice(0, 120) || null,
      externalId: get(iExternal).slice(0, 100) || null,
      utm,
      answers,
    });
  });
  return { rows, errors };
}
