import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { buildExport, buildTemplate, HEADERS, parseImport } from './xlsx';

async function sheet(rows: unknown[][]) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Lidlar');
  for (const r of rows) ws.addRow(r);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

describe('Excel import', () => {
  it('reads the template columns in any order, maps stage labels and dates, reports bad rows', async () => {
    const buf = await sheet([
      ['Telefon', 'Ism', 'Etap', 'Sana', 'Mahsulot', 'Viloyat', 'Manzil'],
      ['90 123 45 67', 'Ali Valiyev', 'Atkaz', new Date(Date.UTC(2026, 10, 20)), 'Kids', 'Toshkent', 'Chilonzor'],
      ['+998 93 111 22 33', 'Vali', 'Qayta aloqa', '21.11.2026', '', '', ''],
      ['', '', '', '', '', '', ''],
      ['12', 'Yomon', 'nimadir', '', '', '', ''],
    ]);
    const r = await parseImport(buf);
    expect(r.errors).toEqual([{ row: 5, error: 'Etap noma’lum: “nimadir”' }]);
    expect(r.rows).toEqual([
      {
        row: 2,
        full_name: 'Ali Valiyev',
        phone: '90 123 45 67',
        stage: 'refused',
        date: '2026-11-20',
        product: 'Kids',
        region: 'Toshkent',
        address: 'Chilonzor',
      },
      { row: 3, full_name: 'Vali', phone: '+998 93 111 22 33', stage: 'callback', date: '2026-11-21' },
    ]);
  });

  it('reads CSV with ; or , and keeps phones and dates as text', async () => {
    const semi = '\uFEFFIsm;Telefon;Sana;Etap\r\nAli Valiyev;+998901234567;20.11.2026;Atkaz\r\n"Vali; aka";931112233;;\r\n';
    const r = await parseImport(Buffer.from(semi, 'utf8'), 'csv');
    expect(r.errors).toEqual([]);
    expect(r.rows).toEqual([
      { row: 2, full_name: 'Ali Valiyev', phone: '+998901234567', date: '2026-11-20', stage: 'refused' },
      { row: 3, full_name: 'Vali; aka', phone: '931112233' },
    ]);
    const comma = await parseImport(Buffer.from('Ism,Telefon\nSobir,90 123 45 67\n', 'utf8'), 'csv');
    expect(comma.rows).toEqual([{ row: 2, full_name: 'Sobir', phone: '90 123 45 67' }]);
  });

  it('refuses a file without the Ism / Telefon columns', async () => {
    const r = await parseImport(
      await sheet([
        ['Name', 'Phone'],
        ['A', '901234567'],
      ]),
    );
    expect(r.fatal).toMatch(/Ism/);
  });

  it('template has the agreed headers; export has no questionnaire columns', async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await buildTemplate()) as unknown as ArrayBuffer);
    expect((wb.worksheets[0]!.getRow(1).values as unknown[]).slice(1)).toEqual([...HEADERS]);
    const ex = new ExcelJS.Workbook();
    await ex.xlsx.load(
      (await buildExport([
        {
          full_name: 'A',
          phone_e164: '+998901234567',
          product_name: null,
          region: null,
          address: null,
          created_at: new Date('2026-11-20T05:00:00Z'),
          stage: 'new',
          source_name: 'Sayt',
          owner_name: null,
          order_total: null,
          lost_reason: null,
        },
      ])) as unknown as ArrayBuffer,
    );
    const head = (ex.worksheets[0]!.getRow(1).values as unknown[]).slice(1).join(',');
    expect(head).toBe('Ism,Telefon,Mahsulot,Viloyat,Manzil,Sana,Etap,Manba,Mas’ul,Summa,Sabab');
    expect((ex.worksheets[0]!.getRow(2).values as unknown[]).slice(1, 8)).toEqual([
      'A',
      '+998901234567',
      '',
      '',
      '',
      '20.11.2026',
      'Yangi lead',
    ]);
  });
});
