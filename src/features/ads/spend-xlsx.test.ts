import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { buildSpendTemplate, parseSpend } from './spend-xlsx';

async function sheet(rows: unknown[][]) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Xarajat');
  for (const r of rows) ws.addRow(r);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

describe('ad spend from Excel (B4.6)', () => {
  it('reads dates and sums however they are written, columns in any order', async () => {
    const r = await parseSpend(
      await sheet([
        ['Summa', 'Sana', 'Manba'],
        [250000, new Date(Date.UTC(2026, 11, 1)), 'Facebook'],
        ['1 500 000 so‘m', '02.12.2026', 'Facebook'],
        ['1.500.000', '2026-12-03', ' Instagram '],
        [0, '04.12.2026', 'Instagram'],
        [{ formula: '12650.4*10', result: 126504 }, '05.12.2026', 'Instagram'],
        [1000.6, '06.12.2026', 'Instagram'],
        ['', '', ''],
      ]),
    );
    expect(r.fatal).toBeUndefined();
    expect(r.errors).toEqual([]);
    expect(r.rows).toEqual([
      { row: 2, source: 'Facebook', day: '2026-12-01', amount: 250000 },
      { row: 3, source: 'Facebook', day: '2026-12-02', amount: 1500000 },
      { row: 4, source: 'Instagram', day: '2026-12-03', amount: 1500000 },
      { row: 5, source: 'Instagram', day: '2026-12-04', amount: 0 },
      { row: 6, source: 'Instagram', day: '2026-12-05', amount: 126504 },
      { row: 7, source: 'Instagram', day: '2026-12-06', amount: 1001 },
    ]);
  });

  it('names what is wrong in each row and does not guess', async () => {
    const r = await parseSpend(
      await sheet([
        ['Sana', 'Manba', 'Summa'],
        ['', 'Facebook', 1],
        ['31.02.2026', 'Facebook', 1],
        ['01.12.2026', '', 1],
        ['01.12.2026', 'Facebook', ''],
        ['01.12.2026', 'Facebook', '$25'],
        ['01.12.2026', 'Facebook', '12,5'],
        ['01.12.2026', 'Facebook', -5],
        ['01.12.2026', 'Facebook', { formula: 'A1/0', result: { error: '#DIV/0!' } }],
      ]),
    );
    expect(r.rows).toEqual([]);
    expect(r.errors.map((e) => e.row)).toEqual([2, 3, 4, 5, 6, 7, 8, 9]);
    expect(r.errors[0]!.error).toContain('Sana yozilmagan');
    expect(r.errors[1]!.error).toContain('31.02.2026');
    expect(r.errors[2]!.error).toContain('Manba yozilmagan');
    expect(r.errors[3]!.error).toContain('0 yozing');
    expect(r.errors[4]!.error).toContain('$25');
  });

  it('refuses a file without the columns, an empty one and a file that is not Excel', async () => {
    expect(
      (
        await parseSpend(
          await sheet([
            ['Sana', 'Summa'],
            ['01.12.2026', 1],
          ]),
        )
      ).fatal,
    ).toContain('Manba');
    expect((await parseSpend(await sheet([['Sana', 'Manba', 'Summa']]))).fatal).toContain('yo‘q');
    expect((await parseSpend(Buffer.from('salom'))).fatal).toContain('.xlsx');
  });

  it('money that is not clearly so‘m of one day is refused, not written', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Xarajat');
    ws.addRow(['Sana', 'Manba', 'Summa, so‘m']);
    for (const d of ['20.11.2026', '21.11.2026', '22.11.2026']) ws.addRow([d, 'Facebook', null]);
    // One sum for three days: each of them would get the whole of it.
    ws.getCell('C2').value = 3000000;
    ws.mergeCells('C2:C4');
    ws.addRow(['23.11.2026', 'Facebook', 25.4]).getCell(3).numFmt = '"$"#,##0.00';
    ws.addRow(['23.11.2026', 'Facebook', 25]).getCell(3).numFmt = '[$€-2] #,##0';
    ws.addRow(['24.11.2026', 'Facebook', 70000]).getCell(3).numFmt = '#,##0 [$soʻm-443]';
    ws.addRow(['2026-11-01 - 2026-11-30', 'Facebook', 30000000]);
    const r = await parseSpend(Buffer.from(await wb.xlsx.writeBuffer()));
    expect(r.rows.map((x) => x.row)).toEqual([7]);
    expect(r.errors.map((x) => x.row)).toEqual([2, 3, 4, 5, 6, 8]);
    expect(r.errors[0]!.error).toContain('birlashtirilgan');
    expect(r.errors[3]!.error).toContain('so‘mda emas');
  });

  it('two sum columns, or one in dollars: the file does not tell which is right', async () => {
    const row = ['20.11.2026', 'Facebook', 1200000, 100];
    expect((await parseSpend(await sheet([['Sana', 'Manba', 'Summa', 'Summa ($)'], row]))).fatal).toBeTruthy();
    expect((await parseSpend(await sheet([['Sana', 'Manba', 'Summa', 'Summa'], row]))).fatal).toBeTruthy();
    expect((await parseSpend(await sheet([['Sana', 'Manba', 'Summa ($)'], row]))).fatal).toBeTruthy();
    expect((await parseSpend(await sheet([['Sana', 'Manba', 'Summa USD'], row]))).fatal).toBeTruthy();
  });

  it('a date typed without dots is named by its row', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Xarajat');
    ws.addRow(['Sana', 'Manba', 'Summa']);
    for (const n of [20112026, 998901234567]) ws.addRow([n, 'Facebook', 1]).getCell(1).numFmt = 'dd.mm.yyyy';
    ws.addRow(['01.01.0000', 'Facebook', 1]);
    const r = await parseSpend(Buffer.from(await wb.xlsx.writeBuffer()));
    expect(r.rows).toEqual([]);
    expect(r.errors.map((x) => x.row)).toEqual([2, 3, 4]);
  });

  it('the template has no sample row that could be loaded as real money, and lists the sources', async () => {
    const buf = Buffer.from((await buildSpendTemplate(['Facebook', 'Instagram'])) as ArrayBuffer);
    expect((await parseSpend(buf)).fatal).toContain('yo‘q');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    expect(wb.getWorksheet('Manbalar')!.getColumn(1).values).toEqual([undefined, 'Facebook', 'Instagram']);
    expect(wb.worksheets[0]!.getCell('B2').dataValidation).toMatchObject({ type: 'list' });
  });
});
