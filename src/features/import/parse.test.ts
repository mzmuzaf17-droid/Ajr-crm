import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decodeText, mapRows, parseCsv, readTable, readXlsx } from './parse';

/** Minimal valid .xlsx (stored with deflate) built in the test: shared strings + one sheet. */
function xlsx(rows: (string | number)[][]): Buffer {
  const strings: string[] = [];
  const cell = (v: string | number, r: number, c: number) => {
    const ref = `${String.fromCharCode(65 + c)}${r + 1}`;
    if (typeof v === 'number') return `<c r="${ref}"><v>${v}</v></c>`;
    strings.push(v);
    return `<c r="${ref}" t="s"><v>${strings.length - 1}</v></c>`;
  };
  const sheet = `<?xml version="1.0"?><worksheet><sheetData>${rows.map((row, r) => `<row r="${r + 1}">${row.map((v, c) => cell(v, r, c)).join('')}</row>`).join('')}</sheetData></worksheet>`;
  const sst = `<?xml version="1.0"?><sst>${strings.map((s) => `<si><t>${s.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</t></si>`).join('')}</sst>`;
  const files: [string, string][] = [
    ['xl/workbook.xml', '<workbook><sheets><sheet name="A" sheetId="1" r:id="rId1"/></sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'],
    ['xl/sharedStrings.xml', sst],
    ['xl/worksheets/sheet1.xml', sheet],
  ];
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of files) {
    const raw = Buffer.from(text);
    const data = deflateRawSync(raw);
    const n = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(n.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(n.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, n, data);
    centrals.push(central, n);
    offset += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

describe('import file reading (S20, AC-120, AC-122)', () => {
  it('decodes UTF-8 with BOM and UTF-16LE (Facebook export)', () => {
    expect(decodeText(Buffer.from('﻿Ism,Telefon', 'utf8'))).toBe('Ism,Telefon');
    expect(decodeText(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('id\tfull_name', 'utf16le')]))).toBe('id\tfull_name');
  });

  it('parses CSV with ; , or tab and quoted fields', () => {
    expect(parseCsv('Ism;Telefon\n"Ali; Vali";901234567\n')).toEqual([['Ism', 'Telefon'], ['Ali; Vali', '901234567']]);
    expect(parseCsv('a,b\r\n"x ""y""",2')).toEqual([['a', 'b'], ['x "y"', '2']]);
    expect(parseCsv('a\tb\nc\td')).toEqual([['a', 'b'], ['c', 'd']]);
    expect(parseCsv('a,b\n\n1,2\n')).toEqual([['a', 'b'], ['1', '2']]);
  });

  it('reads the first sheet of an .xlsx', () => {
    const t = readXlsx(xlsx([['Ism', 'Telefon', 'Izoh'], ['Dilshod', 901234567, 'kechqurun'], ['Aziza & Co', '+998 93 111 22 33', '']]));
    expect(t).toEqual([
      ['Ism', 'Telefon', 'Izoh'],
      ['Dilshod', '901234567', 'kechqurun'],
      ['Aziza & Co', '+998 93 111 22 33', ''],
    ]);
  });

  it('picks the reader by file name', () => {
    expect(readTable('a.csv', Buffer.from('Ism,Telefon\nA,1'))).toEqual([['Ism', 'Telefon'], ['A', '1']]);
    expect(() => readTable('a.pdf', Buffer.from('x'))).toThrow(/CSV yoki XLSX/);
  });

  it('maps our columns; extra columns become answers; missing name or phone is an error row', () => {
    const r = mapRows([
      ['F.I.SH.', 'Telefon raqam', 'Mahsulot', 'Viloyat', 'Izoh', 'Yoshi'],
      ['Dilshod', '90 123 45 67', 'Qora Sedana', 'Toshkent', 'kechqurun', '45'],
      ['', '901112233', '', '', '', ''],
      ['Aziz', '', '', '', '', ''],
    ]);
    expect(r.rows).toEqual([
      { row: 2, name: 'Dilshod', phone: '90 123 45 67', product: 'Qora Sedana', externalId: null, utm: {}, answers: { Viloyat: 'Toshkent', Izoh: 'kechqurun', Yoshi: '45' } },
    ]);
    expect(r.errors).toEqual([
      { row: 3, reason: 'Ism yo‘q' },
      { row: 4, reason: 'Telefon yo‘q' },
    ]);
  });

  it('understands a Facebook lead form export as is', () => {
    const r = mapRows([
      ['id', 'created_time', 'ad_name', 'adset_name', 'campaign_name', 'form_name', 'platform', 'is_organic', 'full_name', 'phone_number', 'qaysi_mahsulot_kerak?', 'lead_status'],
      ['l:123', '2026-11-29T10:00:00+0500', 'Reklama 1', 'Toplam', 'Sedana noyabr', 'Forma', 'ig', 'false', 'Malika', 'p:+998901234567', 'Qora Sedana', 'CREATED'],
    ]);
    expect(r.errors).toEqual([]);
    expect(r.rows[0]).toEqual({
      row: 2,
      name: 'Malika',
      phone: '+998901234567',
      product: null,
      externalId: 'l:123',
      utm: { utm_source: 'ig', utm_campaign: 'Sedana noyabr', utm_content: 'Reklama 1', utm_term: 'Toplam' },
      answers: { 'qaysi_mahsulot_kerak?': 'Qora Sedana', form_name: 'Forma' },
    });
  });

  it('rejects a file without name and phone columns or with too many rows', () => {
    expect(() => mapRows([['a', 'b'], ['1', '2']])).toThrow(/Ism va Telefon/);
    expect(() => mapRows([['Ism', 'Telefon'], ...Array.from({ length: 5001 }, () => ['a', '1'])])).toThrow(/5000/);
  });
});
