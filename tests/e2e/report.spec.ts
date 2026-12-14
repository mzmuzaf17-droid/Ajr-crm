// MVP step 10 (docs/loyiha.md 17): month report per operator with pay; the accountant downloads Excel.
import ExcelJS from 'exceljs';
import { expect, login, test } from './helpers';

test('accountant opens the report and downloads the Excel file', async ({ page }) => {
  await login(page, 'buxgalter');
  await page.getByRole('link', { name: 'Hisobot' }).click();
  await expect(page.getByRole('heading', { name: 'Hisobot' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Oylik (10 %)' })).toBeVisible();
  await expect(page.locator('tfoot')).toContainText('Jami');

  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByText('Excel yuklab olish').click()]);
  expect(dl.suggestedFilename()).toMatch(/^oylik-\d{4}-\d{2}\.xlsx$/);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(await dl.path());
  const ws = wb.getWorksheet('Oylik')!;
  expect(ws.getRow(1).getCell(9).value).toBe('Oylik');
  expect(ws.lastRow!.getCell(1).value).toBe('Jami');
});

test('an operator has no report', async ({ page }) => {
  await login(page);
  await expect(page.getByRole('link', { name: 'Hisobot' })).toHaveCount(0);
  const res = await page.request.get('/api/hisobot');
  expect(res.status()).toBe(403);
});
