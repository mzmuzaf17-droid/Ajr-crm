import ExcelJS from 'exceljs';
import type { Page } from '@playwright/test';
import { expect, login, PASSWORD, settle, test } from './helpers';

test('login: wrong password is refused, then the dashboard opens', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/kirish/);
  await page.getByLabel('Login').fill('operator');
  await page.getByLabel('Parol').fill('notogri-parol');
  await page.getByRole('button', { name: 'Kirish' }).click();
  await expect(page.getByText('Login yoki parol noto‘g‘ri')).toBeVisible();
  await page.getByLabel('Parol').fill(PASSWORD);
  await page.getByRole('button', { name: 'Kirish' }).click();
  await expect(page.getByRole('heading', { name: /Salom/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Mening rejam' })).toBeVisible();
  await expect(page.getByText('sotish kerak')).toBeVisible();
  await expect(page.getByText('Mening oyligim')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Qo‘ng‘iroq vazifalari' })).toBeVisible();
  for (const item of ['Dashboard', 'Lidlar', 'Vazifalar', 'Analitika', 'AI agent']) {
    await expect(
      page.getByRole('navigation', { name: 'Asosiy menyu' }).getByRole('link', { name: item }),
    ).toBeVisible();
  }
});

test('new lead → card page: copy phone, Aloqa o‘rnatilmadi, Zakaz', async ({ page }) => {
  await login(page);
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByLabel('Mijoz ismi').fill('E2E Sinov Mijoz');
  await dialog.getByLabel('Telefon').fill('97 555 12 34');
  await dialog.getByLabel('Mahsulot').selectOption({ label: 'Ajr for Kids' });
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).click();

  await expect(page).toHaveURL(/\/lid\//);
  await expect(page.getByRole('heading', { name: 'E2E Sinov Mijoz' })).toBeVisible();
  await expect(page.getByText('+998 97 555 12 34')).toBeVisible();
  // V7-9: no "Mas’ul:" row; the operator sees a tag next to the name instead.
  await expect(page.getByText('Mas’ul:', { exact: true })).toHaveCount(0);
  await expect(page.locator('[data-owner-tag]')).toHaveText('Siz yaratgan');

  await page.getByRole('button', { name: 'Raqamni nusxalash' }).click();
  await expect(page.getByText(/Raqam nusxalandi/)).toBeVisible();

  await page.getByRole('button', { name: /O‘zgartirish/ }).click();
  await page.getByRole('option', { name: /Aloqa o‘rnatilmadi/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saqlandi' })).toContainText('Aloqa o‘rnatilmadi');
  await expect(page.getByText(/Yangi → Aloqa o‘rnatilmadi/)).toBeVisible();

  await page.getByRole('button', { name: /O‘zgartirish/ }).click();
  await page.getByRole('option', { name: /^Buyurtma/ }).click();
  await page.getByRole('button', { name: 'Ko‘paytirish' }).click();
  await page.getByRole('button', { name: 'Ko‘paytirish' }).click();
  await page.getByRole('button', { name: 'Ko‘paytirish' }).click();
  await page.getByLabel(/Jami summa \(4 dona\)/).fill('950000');
  await page.getByLabel('Manzil').fill('Toshkent, Chilonzor');
  await page.getByRole('button', { name: 'Buyurtma berish' }).click();
  await expect(page.getByText('Kurs kunlarini yozing (1–365)')).toBeVisible();
  await page.getByLabel('Kurs kunlari').fill('30');
  await page.getByRole('button', { name: 'Buyurtma berish' }).click();
  await expect(page.getByText('950 000 so‘m').first()).toBeVisible();
  await expect(page.getByText('Ajr for Kids').first()).toBeVisible();
});

test('card: Keyinroq oladi needs a date; notes can be pinned; questionnaire saves', async ({ page }) => {
  await login(page);
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByLabel('Mijoz ismi').fill('E2E Most Zakaz');
  await dialog.getByLabel('Telefon').fill('97 555 98 76');
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).click();
  await expect(page.getByRole('heading', { name: 'E2E Most Zakaz' })).toBeVisible();

  await page.getByRole('button', { name: /O‘zgartirish/ }).click();
  await page.getByRole('option', { name: /Keyinroq oladi/ }).click();
  await page.getByLabel('Nima uchun keyinroq? (masalan: pensiyadan keyin)').fill('Pensiyadan keyin oladi');
  await page.getByRole('button', { name: 'Saqlash', exact: true }).first().click();
  await expect(page.getByRole('status').filter({ hasText: 'Saqlandi' })).toContainText('Keyinroq oladi');

  await page.getByLabel('Ichki izoh').fill('Muhim: faqat kechqurun qo‘ng‘iroq qiling');
  await page.getByRole('button', { name: 'Saqlash', exact: true }).last().click();
  await expect(page.getByText('Muhim: faqat kechqurun qo‘ng‘iroq qiling')).toBeVisible();
  await page.getByRole('button', { name: 'Izohni ajratib qo‘yish', exact: true }).click();
  await expect(page.getByLabel('Pinlangan')).toBeVisible();

  await page.getByRole('button', { name: 'Tahrirlash' }).click();
  const d = page.getByRole('dialog', { name: 'Mijoz ma’lumoti' });
  await d.getByLabel('Yoshi').fill('46');
  await d.getByLabel('Asosiy muammo').fill('Bo‘g‘im og‘rig‘i');
  await d.getByRole('button', { name: 'Saqlash' }).click();
  await expect(page.getByText('Bo‘g‘im og‘rig‘i')).toBeVisible();

  await page.goto('/vazifalar');
  await expect(page.getByRole('region', { name: 'Keyingi' }).getByText('E2E Most Zakaz')).toBeVisible();
});

test('card: "Rad etildi" takes a reason from the admin list; "Boshqa" needs a note', async ({ page }) => {
  await login(page);
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByLabel('Mijoz ismi').fill('E2E Rad Sabab');
  await dialog.getByLabel('Telefon').fill('97 555 98 77');
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).click();
  await expect(page.getByRole('heading', { name: 'E2E Rad Sabab' })).toBeVisible();

  await page.getByRole('button', { name: /O‘zgartirish/ }).click();
  const list = page.getByRole('listbox', { name: 'Etapni tanlash' });
  await expect(list.getByRole('option', { name: /Spam/ })).toHaveCount(0);
  await list.getByRole('option', { name: /Rad etildi/ }).click();
  for (const r of ['Qimmat', 'Ishonmadi', 'Boshqa joydan oldi', 'Kerak emas', 'Javob bermadi', 'Boshqa'])
    await expect(page.getByRole('button', { name: r, exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Boshqa', exact: true }).click();
  await page.getByRole('button', { name: 'Saqlash', exact: true }).first().click();
  await expect(page.getByRole('alert').filter({ hasText: 'izoh yozing' })).toBeVisible();
  await page.getByRole('button', { name: 'Javob bermadi', exact: true }).click();
  await page.getByRole('button', { name: 'Saqlash', exact: true }).first().click();
  await expect(page.getByRole('status').filter({ hasText: 'Saqlandi' })).toContainText('Rad etildi');
  await expect(page.getByText('Yopilish sababi: Javob bermadi')).toBeVisible();
});

test('leads: kanban and list views with a total over the whole filter', async ({ page }) => {
  await login(page);
  await page.getByRole('navigation', { name: 'Asosiy menyu' }).getByRole('link', { name: 'Lidlar' }).click();
  await expect(page.getByRole('region', { name: 'Yangi' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Keyinroq oladi' })).toBeVisible();
  // Closed leads stay on the board with no time limit: both views count the same leads.
  const kanbanTotal = await page.locator('[data-board-total]').innerText();
  await page.getByRole('link', { name: 'Ro‘yxat' }).click();
  await expect(page.getByRole('columnheader', { name: 'Etap' })).toBeVisible();
  await expect(page.locator('[data-board-total]')).toHaveText(kanbanTotal);
  await page.getByRole('button', { name: 'Filtr' }).click();
  await page.getByLabel('Etap').selectOption({ label: 'Rad etildi' });
  await page.getByRole('button', { name: 'Qo‘llash' }).click();
  await expect(page).toHaveURL(/etap=refused/);
  await expect(page.locator('tbody tr').first()).toContainText('Rad etildi');
});

test('kanban: drag a card — Aloqa o‘rnatilmadi at once, other stages ask details; the stage survives a reload', async ({
  page,
}) => {
  await login(page);
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByLabel('Mijoz ismi').fill('E2E Sudrash Mijoz');
  await dialog.getByLabel('Telefon').fill('97 555 44 21');
  await dialog.getByLabel('Manba').selectOption({ label: 'Instagram forma' });
  await dialog.getByLabel('Viloyat (ixtiyoriy)').fill('Farg‘ona');
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).click();
  await expect(page).toHaveURL(/\/lid\//);
  await expect(page.getByText(/Instagram forma/).first()).toBeVisible();
  // The note box remains readily usable without taking over the history.
  const note = page.getByLabel('Ichki izoh');
  await expect(note).toBeVisible();
  expect((await note.boundingBox())!.height).toBeGreaterThanOrEqual(44);

  await page.goto('/lidlar');
  const card = page.locator('[data-lead]').filter({ hasText: 'E2E Sudrash Mijoz' });
  const column = (name: string) => page.getByRole('region', { name, exact: true });
  await expect(column('Yangi').locator('[data-lead]').filter({ hasText: 'E2E Sudrash Mijoz' })).toBeVisible();

  await card.dragTo(column('Aloqa o‘rnatilmadi'));
  await expect(page.getByRole('status').filter({ hasText: 'Saqlandi' })).toContainText('Aloqa o‘rnatilmadi');
  await expect(column('Aloqa o‘rnatilmadi').getByText('E2E Sudrash Mijoz')).toBeVisible();

  // Back to "Yangi" is refused with a reason.
  await card.dragTo(column('Yangi'));
  await expect(page.getByRole('alert').filter({ hasText: 'qaytarib' })).toContainText(
    '"Yangi" ga qaytarib bo‘lmaydi',
  );

  // "Qayta aloqa" asks for the time first (form on the board, no page change).
  await card.dragTo(column('Qayta aloqa'));
  const form = page.getByRole('dialog', { name: 'E2E Sudrash Mijoz → Qayta aloqa' });
  await expect(form.getByText('Mijoz aytgan vaqt')).toBeVisible();
  await form.getByRole('button', { name: 'Saqlash' }).click();
  await expect(form).toBeHidden();
  await expect(column('Qayta aloqa').getByText('E2E Sudrash Mijoz')).toBeVisible();

  await page.reload();
  await expect(column('Qayta aloqa').getByText('E2E Sudrash Mijoz')).toBeVisible();
  await expect(column('Aloqa o‘rnatilmadi').getByText('E2E Sudrash Mijoz')).toHaveCount(0);

  // The stage itself is the drop target; no separate row of duplicate stage buttons.
  await card.dragTo(column('Aloqa o‘rnatilmadi'));
  await expect(page.getByRole('status').filter({ hasText: 'Saqlandi' })).toContainText('Aloqa o‘rnatilmadi');
  await page.reload();
  await expect(column('Aloqa o‘rnatilmadi').getByText('E2E Sudrash Mijoz')).toBeVisible();

  // A plain click still opens the card.
  await card.click();
  await expect(page).toHaveURL(/\/lid\//);
  await expect(page.getByText(/Aloqa o‘rnatilmadi → Qayta aloqa/)).toBeVisible();
  await expect(page.getByText(/Qayta aloqa → Aloqa o‘rnatilmadi/)).toBeVisible();
});

test('kanban: card buttons, note draft and ready phrases', async ({ page }) => {
  await login(page);
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByLabel('Mijoz ismi').fill('E2E Tugma Mijoz');
  await dialog.getByLabel('Telefon').fill('97 555 44 22');
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).click();
  await expect(page).toHaveURL(/\/lid\//);

  // Ready phrase + typed text survive a reload as a draft, and are cleared once saved.
  const note = page.getByLabel('Ichki izoh');
  await page.getByRole('button', { name: 'Tayyor izoh' }).click();
  await page.getByRole('menu', { name: 'Tayyor izohlar' }).getByRole('menuitem', { name: 'Qimmat dedi' }).click();
  await expect(note).toHaveValue('Qimmat dedi');
  await note.press('End');
  await note.pressSequentially(' — o‘ylab ko‘radi');
  await page.reload();
  await expect(note).toHaveValue('Qimmat dedi — o‘ylab ko‘radi');
  await expect(page.getByText('Yozilmay qolgan izoh tiklandi')).toBeVisible();
  await note.press('Control+Enter');
  const saved = page
    .getByRole('region', { name: 'Mijoz tarixi' })
    .getByText('Qimmat dedi — o‘ylab ko‘radi', { exact: true });
  await expect(saved.last()).toBeVisible();
  await expect(note).toHaveValue('');
  await page.reload();
  await expect(note).toHaveValue('');

  // An unsent note does not stay on the computer after "Chiqish" (the next person must not see it).
  const leadUrl = page.url();
  await note.fill('Allergiyasi bor — yuborilmagan');
  await page.goto('/profil');
  await page.getByRole('button', { name: 'Chiqish' }).click();
  await expect(page).toHaveURL(/\/kirish/);
  await login(page);
  await page.goto(leadUrl);
  await expect(note).toHaveValue('');

  await page.goto('/lidlar');
  const column = (name: string) => page.getByRole('region', { name, exact: true });
  const card = page.locator('[data-lead]').filter({ hasText: 'E2E Tugma Mijoz' });
  // The card shows the latest note in one line and the due time; product and source are in the hover hint.
  await expect(card.locator('[data-last-note]')).toHaveText('Qimmat dedi — o‘ylab ko‘radi');
  await expect(card.locator('[data-due]')).toHaveAttribute('data-due', /overdue|today|later/);
  // The operator's board is all theirs: no "responsible person" on the cards.
  await expect(card.locator('[data-owner]')).toHaveCount(0);
  await expect(page.locator('[data-kanban-board] [data-owner]')).toHaveCount(0);
  await expect(page.locator('[data-kanban-board]')).not.toContainText('Dilnoza Karimova');
  // Quick buttons stay out of the way until the mouse is over the card.
  await expect(card.getByRole('link', { name: /qo‘ng‘iroq qilish/ })).toBeHidden();
  await card.hover();
  await expect(card.getByRole('link', { name: /qo‘ng‘iroq qilish/ })).toHaveAttribute('href', /\+998975554422/);
  await card.getByRole('button', { name: /raqamini nusxalash/ }).click();
  await expect(card.getByRole('button', { name: 'Nusxalandi' })).toBeVisible();
  await expect(page).toHaveURL(/\/lidlar/);
  await card.getByRole('button', { name: /Aloqa o‘rnatilmadi/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saqlandi' })).toContainText('Aloqa o‘rnatilmadi');
  await expect(column('Aloqa o‘rnatilmadi').getByText('E2E Tugma Mijoz')).toBeVisible();

  await expect(page.getByRole('button', { name: /ustunini yig‘ish/ })).toHaveCount(0);
});

test('tasks: three columns, add and complete a personal task', async ({ page }) => {
  await login(page);
  await page.goto('/vazifalar');
  for (const c of ['Muddati o‘tgan', 'Bugun', 'Keyingi'])
    await expect(page.getByRole('region', { name: c })).toBeVisible();
  await page.getByRole('button', { name: 'Vazifa qo‘shish' }).click();
  const d = page.getByRole('dialog', { name: 'Yangi vazifa' });
  await d.getByLabel('Nima qilish kerak?').fill('E2E shaxsiy vazifa');
  await d.getByRole('button', { name: 'Ertaga 10:00' }).click();
  await d.getByRole('button', { name: 'Qo‘shish' }).click();
  const later = page.getByRole('region', { name: 'Keyingi' });
  await expect(later.getByText('E2E shaxsiy vazifa')).toBeVisible();
  await later.getByRole('button', { name: /Bajarildi: E2E shaxsiy vazifa/ }).click();
  await expect(later.getByText('E2E shaxsiy vazifa')).toHaveCount(0);
});

test('analytics: funnel from lead to order', async ({ page }) => {
  await login(page);
  await page.goto('/analitika?davr=30');
  await expect(page.getByRole('heading', { name: 'Voronka: mijozdan buyurtmagacha' })).toBeVisible();
  for (const s of ['1. Lid keldi', '2. Qo‘ng‘iroq qilindi', '3. Bog‘lanildi (gaplashdik)', '4. Buyurtma tasdiqlandi'])
    await expect(page.getByText(s)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Manba bo‘yicha' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Eng yaxshi qo‘ng‘iroq vaqti/ })).toBeVisible();
  await expect(page.getByText('Eng yaxshi soatlar')).toBeVisible();
  await page.getByRole('link', { name: 'Sotuv %' }).click();
  await expect(page).toHaveURL(/vaqt=sotuv/);
  await expect(page).toHaveURL(/davr=30/);
});

test('webhook: token required; a valid form creates a lead', async ({ request }) => {
  const bad = await request.post('/api/inbound/demo-telegram', {
    data: { name: 'X', phone: '901234567' },
    headers: { 'x-ajr-token': 'wrong' },
  });
  expect(bad.status()).toBe(401);
  const ok = await request.post('/api/inbound/demo-telegram?token=demo-token', {
    data: { message: { contact: { phone_number: '+998933219876', first_name: 'Telegram', last_name: 'Mijoz' } } },
  });
  expect(ok.status()).toBe(200);
  expect(await ok.json()).toMatchObject({ ok: true, status: 'created' });
  const again = await request.post('/api/inbound/demo-telegram?token=demo-token', {
    form: { name: 'Telegram Mijoz', phone: '93 321 98 76' },
  });
  expect(await again.json()).toMatchObject({ status: 'duplicate' });
});

test('settings: admin only', async ({ page }) => {
  await login(page);
  await page.goto('/sozlamalar');
  await expect(page).toHaveURL(/\/$/);
  await login(page, 'admin');
  await page.goto('/sozlamalar');
  await expect(page.getByRole('heading', { name: 'Foydalanuvchilar' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Oylik qoidasi' })).toBeVisible();

  // One "Saqlash" for every edit; money inputs are grouped as typed.
  const price = page.getByLabel('Ajr for Kids: bir dona narxi (so‘m)');
  const bonus = page.getByLabel('Bonus miqdori (so‘m)');
  await expect(bonus).toHaveValue('1 000 000');
  await price.fill('410000');
  await expect(price).toHaveValue('410 000');
  await bonus.fill('1500000');
  const bar = page.getByRole('region', { name: 'Saqlanmagan o‘zgarishlar' });
  await expect(bar).toContainText('2 ta o‘zgarish saqlanmagan');
  await bar.getByRole('button', { name: 'Saqlash' }).click();
  await expect(bar).toHaveCount(0);
  await page.reload();
  await expect(price).toHaveValue('410 000');
  await expect(bonus).toHaveValue('1 500 000');
  // Back to the demo values; "Bekor qilish" drops an unsaved edit.
  await price.fill('400000');
  await bonus.fill('1000000');
  await page.getByLabel('Mahsulot nomi').first().fill('');
  await bar.getByRole('button', { name: 'Saqlash' }).click();
  await expect(bar.getByRole('alert')).toContainText('Nomi bo‘sh bo‘lmasin');
  await bar.getByRole('button', { name: 'Bekor qilish' }).click();
  await expect(bar).toHaveCount(0);
  await price.fill('400000');
  await bonus.fill('1000000');
  await bar.getByRole('button', { name: 'Saqlash' }).click();
  await expect(bar).toHaveCount(0);
  await page.reload();
  await expect(price).toHaveValue('400 000');
  await expect(bonus).toHaveValue('1 000 000');
});

test('ROP: room plan, workdays and assigning an unassigned lead', async ({ page }) => {
  await login(page, 'rop');
  await expect(page.getByRole('heading', { name: /Xona rejasi/ })).toBeVisible();
  await page.getByRole('navigation', { name: 'Asosiy menyu' }).getByRole('link', { name: 'Xona' }).click();
  const plan = page.getByLabel('Kamola Nazarova: shu oy rejasi');
  await plan.fill('27 000 000');
  await plan.locator('..').getByRole('button', { name: 'Saqlash' }).click();
  await expect(page.getByRole('status')).toHaveText('Reja saqlandi');
  await expect(plan).toHaveValue('27 000 000');

  await page.goto('/lidlar?view=list&masul=none');
  const first = page.locator('tbody tr').first().getByRole('link');
  const name = await first.innerText();
  await first.click();
  // V7-9: the owner tag next to the name says there is none and opens the choice.
  const tag = page.getByRole('button', { name: /^Mas’ul: yo‘q/ });
  await expect(tag).toHaveText('Mas’ul yo‘q');
  await tag.click();
  await page.getByLabel('Operatorni tanlang').selectOption({ label: 'Kamola Nazarova' });
  await expect(page.getByRole('button', { name: /^Mas’ul: Kamola Nazarova/ })).toHaveText('Kamola Nazarova');
  await expect(page.getByText(/Mas’ul: Kamola Nazarova/)).toBeVisible();

  // The operator now sees the lead; the other operator does not.
  await login(page, 'operator2');
  await page.goto(`/lidlar?view=list&q=${encodeURIComponent(name)}`);
  await expect(page.locator('tbody tr').first()).toContainText(name);
  await login(page, 'operator');
  await page.goto(`/lidlar?view=list&q=${encodeURIComponent(name)}`);
  await expect(page.getByText('Lid topilmadi')).toBeVisible();
});

test('D8: profile in the sidebar, top bar search and bell, no "Keyingi lid"', async ({ page }) => {
  await login(page);
  await expect(page.getByRole('link', { name: 'Keyingi lid' })).toHaveCount(0);
  expect((await page.request.get('/keyingi')).status()).toBe(404);

  // Top bar: search opens the Ctrl+K dialog; the bell lists what waits.
  await page.getByRole('button', { name: 'Qidirish (Ctrl K)' }).click();
  await expect(page.getByRole('dialog', { name: 'Lid qidirish' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Bildirishnomalar/ }).click();
  await expect(page.getByRole('dialog', { name: 'Bildirishnomalar' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Bildirishnomalar' })).toHaveCount(0);

  // The name at the top of the sidebar opens the profile.
  await page
    .getByRole('link', { name: /Dilnoza Karimova/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/profil$/);
  await expect(page.getByRole('heading', { name: 'Dilnoza Karimova' })).toBeVisible();
  for (const t of ['Asosiy ma’lumot', 'Shu oy natijam', 'Reytingdagi o‘rnim', 'Mahsulotlar va narxlar', 'Sozlamalar'])
    await expect(page.getByRole('heading', { name: t })).toBeVisible();
  await expect(page.getByText('Mening oyligim:')).toBeVisible();
  await expect(page.getByText('Ajr for Kids')).toBeVisible();

  // Password change from the profile returns to the profile (then back to the demo password).
  const steps: [string, string][] = [
    [PASSWORD, 'yangi-parol-123'],
    ['yangi-parol-123', PASSWORD],
  ];
  for (const [from, to] of steps) {
    await page.getByRole('button', { name: 'Parolni almashtirish' }).click();
    const d = page.getByRole('dialog', { name: 'Parolni almashtirish' });
    await d.getByLabel('Hozirgi parol').fill(from);
    await d.getByLabel('Yangi parol', { exact: true }).fill(to);
    await d.getByLabel('Yangi parolni takrorlang').fill(to);
    await d.getByRole('button', { name: 'Saqlash' }).click();
    await expect(page.getByText('Parol almashtirildi.')).toBeVisible();
  }

  // Sidebar: a narrow rail by default, opens over the page on hover, can be kept open (remembered).
  const side = page.getByRole('complementary', { name: 'Yon panel' });
  const width = async () => (await side.boundingBox())!.width;
  await page.mouse.move(900, 500);
  await expect.poll(width).toBeLessThan(100);
  const mainLeft = (await page.locator('main').boundingBox())!.x;
  await side.hover();
  await expect.poll(width).toBeGreaterThan(200);
  expect((await page.locator('main').boundingBox())!.x).toBe(mainLeft); // the page does not move
  await page.mouse.move(900, 500);
  await expect.poll(width).toBeLessThan(100);

  await side.hover();
  await page.getByRole('button', { name: 'Panelni ochiq qoldirish' }).click();
  await page.mouse.move(900, 500);
  await page.reload();
  await expect.poll(width).toBeGreaterThan(200);
  await page.getByRole('button', { name: 'Panelni yig‘ish' }).click();
  await page.mouse.move(900, 500);
  await expect.poll(width).toBeLessThan(100);
});

test('D8: rating — today and this month, by orders, no pay', async ({ page }) => {
  await login(page);
  await page.getByRole('link', { name: 'Reyting' }).click();
  await expect(page).toHaveURL(/tab=reyting/);
  await expect(page.getByRole('heading', { name: 'Bugungi reyting' })).toBeVisible();
  const me = page.locator('tr[aria-current="true"]');
  await expect(me).toContainText('Dilnoza Karimova');
  await expect(me).toContainText('(siz)');
  await page.getByRole('link', { name: 'Shu oy' }).click();
  await expect(page.getByRole('heading', { name: 'Shu oy reytingi' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Reja' })).toBeVisible();
  const rows = page.locator('tbody tr');
  expect(await rows.count()).toBe(2);
  const orders = await rows.locator('td:nth-child(3)').allInnerTexts();
  const n = orders.map((t) => Number(t.replace(/\D/g, '')));
  expect(n[0]).toBeGreaterThanOrEqual(n[1]!);
  await expect(page.getByText(/oylig/i)).toHaveCount(0);
});

test('Lidlar panel: Ctrl+K search, Sabablar, Tanlash closes several leads', async ({ page }) => {
  await login(page);
  await page.goto('/lidlar?view=list');
  // Ctrl+K: find by name, Enter opens the card.
  const first = (await page.locator('tbody tr').first().getByRole('link').innerText()).trim();
  await page.keyboard.press('Control+k');
  const dlg = page.getByRole('dialog', { name: 'Lid qidirish' });
  await dlg.getByRole('combobox').fill(first.slice(0, 6));
  await expect(dlg.getByRole('option').first()).toBeVisible();
  await dlg.getByRole('combobox').press('Enter');
  await expect(page).toHaveURL(/\/lid\//);

  // Sabablar: filter by a lost reason.
  await page.goto('/lidlar?view=list');
  const filters = page.getByRole('dialog', { name: 'Filtr' });
  await page.getByRole('button', { name: 'Filtr', exact: true }).click();
  await filters.locator('summary').filter({ hasText: 'Sabablar' }).click();
  const reason = filters.getByRole('group', { name: 'Sabablar' }).getByRole('button').first();
  const label = (await reason.locator('span').first().innerText()).trim();
  await reason.click();
  await expect(page).toHaveURL(/sabab=/);
  await page.getByRole('button', { name: 'Filtr', exact: true }).click();
  await expect(filters.getByRole('button', { name: `Olib tashlash: ${label}` })).toBeVisible();

  // Tanlash: close two Aloqa o‘rnatilmadi leads as Rad etildi.
  await page.goto('/lidlar?view=list&etap=no_answer');
  const total = Number((await page.locator('[data-board-total]').innerText()).match(/\d+/)![0]);
  await page.getByRole('button', { name: 'Tanlash' }).click();
  await expect(page).toHaveURL(/tanlash=1/);
  const boxes = page.getByRole('checkbox', { name: /^Tanlash:/ });
  await boxes.nth(0).check();
  await boxes.nth(1).check();
  const bar = page.getByRole('region', { name: 'Tanlangan lidlar' });
  await expect(bar).toContainText('2 ta tanlandi');
  await bar.getByLabel('Yopish sababi').selectOption({ label: 'Rad etildi — Qimmat' });
  await bar.getByRole('button', { name: '2 ta lidni yopish' }).click();
  await bar.getByRole('button', { name: 'Ha, 2 ta lidni yopish' }).click();
  await expect(page.getByRole('status').filter({ hasText: '2 ta lid yopildi' })).toBeVisible();
  await expect(page.locator('[data-board-total]')).toHaveText(`${total - 2} ta`);
});

test('ROP: Tanlash gives several leads to an operator', async ({ page }) => {
  await login(page, 'rop');
  await page.goto('/lidlar?view=list&masul=none&tanlash=1');
  await page.getByRole('checkbox', { name: 'Sahifadagi hammasini tanlash' }).check();
  const bar = page.getByRole('region', { name: 'Tanlangan lidlar' });
  await bar.getByLabel('Operatorga berish').selectOption({ label: 'Dilnoza Karimova' });
  await expect(page.getByRole('status').filter({ hasText: /ta lid Dilnoza Karimovaga berildi/ })).toBeVisible();
  await expect(page.getByText('Lid topilmadi')).toBeVisible();
});

test('Excel: ROP checks then imports a file; export only for ROP / admin', async ({ page }) => {
  await login(page);
  expect((await page.request.get('/api/eksport')).status()).toBe(403);

  await login(page, 'rop');
  const exp = await page.request.get('/api/eksport?etap=new');
  expect(exp.status()).toBe(200);
  expect(exp.headers()['content-type']).toContain('spreadsheetml');
  expect((await page.request.get('/api/shablon')).status()).toBe(200);

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Lidlar');
  ws.addRow(['Ism', 'Telefon', 'Mahsulot', 'Viloyat', 'Manzil', 'Sana', 'Etap']);
  ws.addRow(['Excel Birinchi', '90 765 43 21', 'Kids', 'Buxoro', '', '15.11.2026', 'Yangi lead']);
  ws.addRow(['Excel Ikkinchi', '90 765 43 22', '', '', '', '', 'Atkaz']);
  ws.addRow(['Yomon', '12', '', '', '', '', '']);
  const file = {
    name: 'lidlar.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(await wb.xlsx.writeBuffer()),
  };

  await page.goto('/lidlar');
  await page.getByRole('button', { name: 'Filtr', exact: true }).click();
  await page.getByRole('link', { name: 'Import' }).click();
  await page.getByLabel(/Excel yoki CSV fayl/).setInputFiles(file);
  await page.getByRole('button', { name: 'Tekshirish' }).click();
  await expect(page.getByText('Tekshiruv natijasi (saqlanmadi)')).toBeVisible();
  await expect(page.getByText('Telefon noto‘g‘ri')).toBeVisible();
  await page.getByRole('button', { name: 'Import qilish' }).click();
  await expect(page.getByRole('status').filter({ hasText: '2 ta lid qo‘shildi' })).toBeVisible();
  await page.goto('/lidlar?view=list&q=Excel');
  await expect(page.locator('[data-board-total]')).toHaveText('2 ta');

  // CSV (Excel "Save as CSV" with ;) goes the same way.
  await page.goto('/lidlar/import');
  await page.getByLabel(/Excel yoki CSV fayl/).setInputFiles({
    name: 'lidlar.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('Ism;Telefon;Etap\r\nCSV Mijoz;90 765 43 23;Yangi lead\r\n', 'utf8'),
  });
  await page.getByRole('button', { name: 'Import qilish' }).click();
  await expect(page.getByRole('status').filter({ hasText: '1 ta lid qo‘shildi' })).toBeVisible();
});

test('telephony: MicroSIP link on the card; PBX result marks Aloqa o‘rnatilmadi and shows in history', async ({
  page,
  request,
}) => {
  await login(page, 'admin');
  await page.goto('/sozlamalar');
  const tel = page.locator('section').filter({ hasText: 'Telefoniya (MicroSIP' });
  await tel.getByRole('button', { name: /Token yaratish|Yangi token/ }).click();
  const tokenCode = tel.getByText('Token (X-Ajr-Token yoki ?token=):').locator('..').locator('code');
  await expect(tokenCode).toBeVisible();
  const token = (await tokenCode.innerText()).trim();

  const users = page.locator('section').filter({ hasText: 'Foydalanuvchilar' });
  await users.locator('li', { hasText: 'Dilnoza Karimova' }).getByRole('button', { name: 'Tahrirlash' }).click();
  await page.getByLabel('Ichki raqam (MicroSIP)').fill('101');
  await page.getByRole('dialog').getByRole('button', { name: 'Saqlash' }).click();
  await expect(users.getByText('☎ 101')).toBeVisible();

  expect(
    (await request.post('/api/telephony', { data: { call_id: 'x' }, headers: { 'x-ajr-token': 'wrong' } })).status(),
  ).toBe(401);

  await login(page);
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByLabel('Mijoz ismi').fill('E2E Telefon Mijoz');
  await dialog.getByLabel('Telefon').fill('97 444 55 66');
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).click();
  await expect(page.getByRole('heading', { name: 'E2E Telefon Mijoz' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Qo‘ng‘iroq qilish' })).toHaveAttribute('href', 'sip:+998974445566');

  const r = await request.post('/api/telephony', {
    headers: { 'x-ajr-token': token },
    form: { uniqueid: 'e2e-call-1', src: '101', dst: '974445566', disposition: 'NO ANSWER', billsec: '0' },
  });
  expect(r.status()).toBe(200);
  expect(await r.json()).toMatchObject({ ok: true, auto_no_answer: true });
  await page.reload();
  await expect(page.getByText(/Chiquvchi qo‘ng‘iroq · javob bermadi/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Aloqa o‘rnatilmadi.*1\/5 urinish.*O‘zgartirish/ })).toBeVisible();
});

test('task cannot silently reuse an old time after the time input is cleared', async ({ page }) => {
  await login(page);
  await page.goto('/vazifalar');
  await page.getByRole('button', { name: 'Vazifa qo‘shish' }).click();
  const dialog = page.getByRole('dialog', { name: 'Yangi vazifa' });
  await dialog.getByLabel('Nima qilish kerak?').fill('E2E Sana talab qilinadi');
  await dialog.getByLabel('Vaqt', { exact: true }).fill('');
  await dialog.getByRole('button', { name: 'Qo‘shish' }).click();
  await expect(dialog.getByText('Sana va vaqtni tanlang')).toBeVisible();
  await dialog.getByRole('button', { name: 'Ertaga 10:00' }).click();
  await dialog.getByRole('button', { name: 'Qo‘shish' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('E2E Sana talab qilinadi')).toBeVisible();
});

test('customer card fits a mobile viewport and keeps the activity before secondary details', async ({ page }) => {
  await login(page);
  await page.goto('/lidlar');
  await page
    .getByRole('button', { name: /kartani ochish/ })
    .first()
    .click();
  await expect(page.getByRole('region', { name: 'Mijoz faoliyati' })).toBeVisible();
  for (const width of [390, 320, 1440]) {
    await page.setViewportSize({ width, height: 840 });
    const result = await page.evaluate(() => {
      const activity = document.querySelector('[aria-label="Mijoz faoliyati"]')!.getBoundingClientRect();
      const order = Array.from(document.querySelectorAll('main h2'))
        .find((e) => e.textContent === 'Buyurtma')!
        .getBoundingClientRect();
      return {
        viewport: document.documentElement.clientWidth,
        page: document.documentElement.scrollWidth,
        activity: activity.top,
        order: order.top,
      };
    });
    expect(result.page).toBeLessThanOrEqual(result.viewport + 1);
    if (width < 1000) expect(result.activity).toBeLessThan(result.order);
  }
});

test('long message history scrolls independently without moving the note box', async ({ page }) => {
  await login(page);
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByLabel('Mijoz ismi').fill('E2E Uzun yozishmalar');
  await dialog.getByLabel('Telefon').fill('97 555 42 86');
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).click();
  await expect(page.getByRole('heading', { name: 'E2E Uzun yozishmalar' })).toBeVisible();

  const note = page.getByLabel('Ichki izoh');
  const history = page.getByRole('region', { name: 'Mijoz tarixi' });
  for (let n = 1; n <= 7; n++) {
    await note.fill(`Izoh raqami ${n}\n` + 'uzun sinov matni '.repeat(42));
    await page.getByRole('button', { name: 'Saqlash', exact: true }).last().click();
    await expect(history.getByText(new RegExp(`Izoh raqami ${n}`))).toBeVisible();
    await expect(note).toHaveValue('');
  }

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 840 });
    await note.scrollIntoViewIfNeeded();
    const before = (await note.boundingBox())!.y;
    const pageBefore = await page.evaluate(() => window.scrollY);
    await history.evaluate((el) => {
      el.scrollTop = 0;
    });
    const latest = page.getByRole('button', { name: 'Oxirgi yozuvga' });
    await expect(latest).toBeVisible();
    await latest.click();
    await expect(history.getByText('Izoh raqami 7', { exact: false })).toBeInViewport();
    await expect(latest).toHaveCount(0);
    expect(await history.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    expect(Math.abs((await note.boundingBox())!.y - before)).toBeLessThan(2);
    expect(await page.evaluate(() => window.scrollY)).toBe(pageBefore);
  }
});

test('desktop dialog keeps keyboard focus and does not scroll the background', async ({ page }) => {
  await login(page);
  await page.setViewportSize({ width: 1280, height: 650 });
  await page.goto('/lidlar');
  const trigger = page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first();
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).focus();
  await page.keyboard.press('Tab');
  expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflowY)).toBe('hidden');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflowY)).not.toBe('hidden');
});

test('desktop Baza has its own Kanban and reactivates old buyers without changing their original deal', async ({
  page,
}) => {
  await login(page);
  const menu = page.getByRole('navigation', { name: 'Asosiy menyu' });
  const nav = page.getByRole('navigation', { name: 'Lid navigatsiyasi' });
  await menu.getByRole('link', { name: 'Baza', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Baza', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Kanban', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('button', { name: 'Bazaga mijoz qo‘shish' })).toBeVisible();
  await page.getByRole('button', { name: 'Filtr', exact: true }).click();
  await page.getByRole('link', { name: 'Eski xaridorlar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Eski xaridorlar' })).toBeVisible();
  await page.getByRole('link', { name: '6+ oy', exact: true }).click();
  await expect(page.getByRole('link', { name: '6+ oy', exact: true })).toHaveAttribute('aria-current', 'page');
  await page.getByRole('link', { name: 'Hammasi', exact: true }).click();
  const table = page.getByRole('table');
  await expect(table.getByRole('columnheader', { name: 'Oxirgi xarid' })).toBeVisible();
  await expect(table.getByRole('cell', { name: /\*\*\*/ }).first()).toBeVisible();
  const first = table.locator('tbody tr').first().getByRole('link');
  const name = (await first.innerText()).trim();
  await page.getByRole('searchbox', { name: 'Bazada qidirish' }).fill(name);
  await page.getByRole('button', { name: 'Qidirish', exact: true }).click();
  await table.getByRole('link', { name, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Murojaatlar tarixi' })).toBeVisible();
  const history = page.locator('main ul');
  await history.getByRole('link').first().click();
  const oldUrl = page.url();
  await nav.getByRole('link', { name: 'Eski xaridorlar' }).click();
  await expect(page.getByRole('heading', { name: 'Murojaatlar tarixi' })).toBeVisible();
  await page.getByRole('button', { name: 'Qayta sotuvni boshlash' }).click();
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  await expect(page).not.toHaveURL(oldUrl);
  await nav.getByRole('link', { name: 'Baza', exact: true }).click();
  await page.getByPlaceholder('Ism yoki telefon').fill(name);
  await page.getByPlaceholder('Ism yoki telefon').press('Enter');
  await expect(page.getByText(name, { exact: true }).last()).toBeVisible();
});

test('desktop manual Baza card is not listed under new Lidlar', async ({ page }) => {
  await login(page);
  const menu = page.getByRole('navigation', { name: 'Asosiy menyu' });
  await menu.getByRole('link', { name: 'Baza', exact: true }).click();
  await page.getByRole('button', { name: 'Bazaga mijoz qo‘shish' }).click();
  const dialog = page.getByRole('dialog', { name: 'Bazaga mijoz qo‘shish' });
  await dialog.getByLabel('Mijoz ismi').fill('Eski mijoz E2E');
  await dialog.getByLabel('Telefon').fill('97 555 30 20');
  await dialog.getByRole('button', { name: 'Bazaga qo‘shish' }).click();
  await expect(page.getByRole('heading', { name: 'Eski mijoz E2E' })).toBeVisible();
  // The card is full screen (no sidebar): go back first.
  await page
    .getByRole('navigation', { name: 'Lid navigatsiyasi' })
    .getByRole('link', { name: 'Baza', exact: true })
    .click();
  await menu.locator('a[href="/lidlar"]').click();
  const search = page.getByPlaceholder('Ism yoki telefon');
  await search.fill('Eski mijoz E2E');
  await search.press('Enter');
  await expect(page).toHaveURL(/q=Eski\+mijoz\+E2E/);
  await expect(page.locator('[data-board-total]')).toHaveText('0 ta');
  await expect(page.getByText('Eski mijoz E2E', { exact: true })).toHaveCount(0);
});

test('desktop stale lead tab cannot overwrite a newer callback', async ({ page, context }) => {
  await login(page);
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByLabel('Mijoz ismi').fill('Ikki oyna sinovi');
  await dialog.getByLabel('Telefon').fill('97 555 40 91');
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).click();
  await expect(page.getByRole('heading', { name: 'Ikki oyna sinovi' })).toBeVisible();
  const stale = await context.newPage();
  await stale.goto(page.url());
  await expect(stale.getByRole('heading', { name: 'Ikki oyna sinovi' })).toBeVisible();
  await page.getByRole('button', { name: /O‘zgartirish/ }).click();
  await page.getByRole('option', { name: /^Qayta aloqa/ }).click();
  await page.getByRole('button', { name: 'Saqlash', exact: true }).first().click();
  await expect(page.getByRole('status').filter({ hasText: 'Saqlandi' })).toContainText('Qayta aloqa');
  await stale.getByRole('button', { name: /O‘zgartirish/ }).click();
  await stale.getByRole('option', { name: /Aloqa o‘rnatilmadi/ }).click();
  await expect(stale.getByRole('alert').filter({ hasText: 'Kartadagi etap o‘zgargan' })).toBeVisible();
  await expect(
    stale.getByRole('button', { name: /Qayta aloqa.*O‘zgartirish|O‘zgartirish.*Qayta aloqa/ }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Yangi → Qayta aloqa/)).toBeVisible();
  await expect(page.getByText(/Qayta aloqa → Aloqa o‘rnatilmadi/)).toHaveCount(0);
});

test('desktop short viewport keeps Save visible and scrolls the two card panes independently', async ({ page }) => {
  // The reported browser window is 1360×728 including its address bar.
  await page.setViewportSize({ width: 1360, height: 648 });
  await login(page);
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByLabel('Mijoz ismi').fill('E2E Ish oynasi');
  await dialog.getByLabel('Telefon').fill('97 555 48 24');
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).click();
  await expect(page.getByRole('heading', { name: 'E2E Ish oynasi' })).toBeVisible();
  // A compact card can fit without scrolling; fill both panes to test independent overflow.
  await page.getByRole('button', { name: 'Tahrirlash' }).click();
  const profile = page.getByRole('dialog', { name: 'Mijoz ma’lumoti' });
  await profile.getByLabel('Manzil').fill('Toshkent shahri, Chilonzor tumani, test hududi');
  await profile.locator('#ci-for_whom').fill('Sinov mijoz uchun');
  await profile.locator('#ci-problem').fill('Anketa sinovi. '.repeat(18).trim());
  await profile.locator('#ci-previous_product').fill('Sinov yozuvi');
  await profile.locator('#ci-chronic').fill('Qayd etilmagan');
  await profile.locator('#ci-allergy').fill('Qayd etilmagan');
  await profile.getByRole('button', { name: 'Saqlash' }).click();
  await expect(profile).toBeHidden();

  const save = page.getByRole('button', { name: 'Saqlash', exact: true }).last();
  await expect(save).toBeInViewport({ ratio: 1 });
  const position = (await save.boundingBox())!.y;
  const scrollY = await page.evaluate(() => window.scrollY);
  const left = page.getByRole('region', { name: 'Mijoz tafsilotlari' });
  await expect.poll(() => left.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(0);
  await left.focus();
  await page.keyboard.press('End');
  await expect.poll(() => left.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollY);
  expect(Math.abs((await save.boundingBox())!.y - position)).toBeLessThan(2);

  const history = page.getByRole('region', { name: 'Mijoz tarixi' });
  const note = page.getByLabel('Ichki izoh');
  for (let n = 1; n <= 6; n++) {
    await note.fill(`Izoh ${n}\n` + 'uzun sinov matni '.repeat(42));
    await save.click();
    await expect(note).toHaveValue('');
    await expect(history.getByText(new RegExp(`Izoh ${n}`))).toHaveCount(1);
  }
  await history.focus();
  await page.keyboard.press('End');
  await expect.poll(() => history.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollY);
  expect(Math.abs((await save.boundingBox())!.y - position)).toBeLessThan(2);
  await expect(save).toBeInViewport({ ratio: 1 });
});

test('desktop card keeps the latest note readable, with themed scrollbars at common sizes', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 648 });
  await login(page);
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByLabel('Mijoz ismi').fill('E2E Keng ekran');
  await dialog.getByLabel('Telefon').fill('97 555 50 26');
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).click();
  const history = page.getByRole('region', { name: 'Mijoz tarixi' });
  const details = page.getByRole('region', { name: 'Mijoz tafsilotlari' });
  const note = page.getByLabel('Ichki izoh');
  const save = page.getByRole('button', { name: 'Saqlash', exact: true }).last();
  for (let n = 1; n <= 5; n++) {
    await note.fill('Eski yozuv ' + n + '\n' + 'sinov matni '.repeat(55));
    await save.click();
    await expect(note).toHaveValue('');
    await expect(history.getByText(new RegExp('Eski yozuv ' + n))).toHaveCount(1);
  }
  await history.focus();
  await page.keyboard.press('Home');
  await expect.poll(() => history.evaluate((el) => el.scrollTop)).toBe(0);
  await note.fill('Eng oxirgi izoh');
  await save.click();
  await expect(note).toHaveValue('');
  await expect(history.getByText('Eng oxirgi izoh')).toBeInViewport({ ratio: 1 });

  const colors: string[] = [];
  for (const theme of ['dark', 'light']) {
    await page.evaluate((t) => localStorage.setItem('theme', t), theme);
    for (const [width, height] of [
      [1024, 600],
      [1360, 648],
      [1440, 900],
      [1920, 1080],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.reload();
      await expect(page.locator('html')).toHaveClass(new RegExp(theme));
      await expect(save).toBeInViewport({ ratio: 1 });
      await expect(history.getByText('Eng oxirgi izoh')).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      expect(await details.evaluate((el) => getComputedStyle(el).scrollbarWidth)).toBe('thin');
      expect(await history.evaluate((el) => getComputedStyle(el).scrollbarWidth)).toBe('thin');
      colors.push(await history.evaluate((el) => getComputedStyle(el).scrollbarColor));
    }
  }
  expect(new Set(colors).size).toBe(2);
});

test('desktop card puts controls high, keeps the composer inline and exposes the compact stage picker', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1360, height: 648 });
  await login(page);
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByLabel('Mijoz ismi').fill('E2E Ixcham karta');
  await dialog.getByLabel('Telefon').fill('97 555 61 62');
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).click();
  await expect(page.getByRole('heading', { name: 'E2E Ixcham karta' })).toBeVisible();
  const top = page.getByRole('navigation', { name: 'Lid navigatsiyasi' });
  const tabs = page.getByRole('tablist', { name: 'Faoliyat filtri' });
  const task = page.getByRole('region', { name: 'Vazifalar' });
  const history = page.getByRole('region', { name: 'Mijoz tarixi' });
  const stage = page.getByRole('button', { name: /Yangi.*O‘zgartirish/ });
  const composer = page.getByRole('form', { name: 'Izoh va vazifa' });
  const note = page.getByLabel('Ichki izoh');
  const save = page.getByRole('button', { name: 'Saqlash', exact: true }).last();
  await expect(top.locator('xpath=ancestor::header')).toHaveCount(1);
  expect((await top.boundingBox())!.y).toBeLessThanOrEqual(20);
  expect((await page.locator('[data-workspace-header="card"]').boundingBox())!.height).toBeLessThanOrEqual(50);
  expect((await tabs.boundingBox())!.y).toBeLessThanOrEqual(84);
  expect((await stage.boundingBox())!.height).toBeLessThanOrEqual(40);
  // V7-10: the stage colour edges the whole stage + results block.
  expect(await stage.evaluate((el) => getComputedStyle(el.closest('[data-stage-block]')!).borderLeftWidth)).toBe('3px');
  expect((await note.boundingBox())!.height).toBeLessThanOrEqual(56);
  expect(Math.abs((await save.boundingBox())!.y - (await note.boundingBox())!.y)).toBeLessThan(10);
  // V7-5: the open task is a compact line right above the note box (not a band at the top).
  await expect(page.getByRole('region', { name: 'Keyingi qadam' })).toHaveCount(0);
  const taskBox = (await task.boundingBox())!;
  const historyBox = (await history.boundingBox())!;
  expect(taskBox.y).toBeGreaterThanOrEqual(historyBox.y + historyBox.height - 2);
  expect(taskBox.y + taskBox.height).toBeLessThanOrEqual((await composer.boundingBox())!.y + 2);
  expect(taskBox.height).toBeLessThanOrEqual(48);
  await expect(page.getByRole('link', { name: 'Qo‘ng‘iroq qilish' })).toHaveAttribute('href', /\+998975556162/);
  await task.getByRole('button', { name: 'Vaqtini o‘zgartirish' }).click();
  const move = page.getByRole('dialog', { name: 'Vazifa vaqti' });
  await expect(move).toBeVisible();
  await move.getByRole('button', { name: 'Bekor qilish' }).click();
  await expect(move).toHaveCount(0);
  // "Ichki izoh" label row → "Vazifa qo‘yish": the composer switches to a task inline (no dialog).
  await expect(composer.getByText('Ichki izoh', { exact: true })).toHaveCount(0);
  await composer.getByRole('button', { name: 'Vazifa qo‘yish' }).click();
  await expect(composer.getByLabel('Vazifa matni')).toBeFocused();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await composer.getByRole('button', { name: 'Bekor qilish' }).click();
  await expect(note).toBeVisible();
  const all = tabs.getByRole('tab', { name: 'Hammasi' });
  await all.focus();
  await all.press('ArrowRight');
  const notes = tabs.getByRole('tab', { name: 'Izohlar' });
  await expect(notes).toBeFocused();
  await expect(notes).toHaveAttribute('aria-selected', 'true');
  await expect(history.getByText('Birinchi ichki izohni pastda yozing.')).toBeVisible();
  await stage.click();
  await expect(page.getByRole('option', { name: /Qo‘ng‘iroq|Qayta aloqa/ }).first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(save).toBeDisabled();
  const templates = page.getByRole('button', { name: 'Tayyor izoh' });
  await templates.click();
  const menu = page.getByRole('menu', { name: 'Tayyor izohlar' });
  const choices = menu.getByRole('menuitem');
  await expect(choices.first()).toBeFocused();
  await choices.first().press('ArrowDown');
  await expect(choices.nth(1)).toBeFocused();
  await choices.nth(1).press('Escape');
  await expect(templates).toBeFocused();
  await expect(menu).toHaveCount(0);
  await note.fill('Ixcham panelda klaviatura sinovi');
  await note.press('Control+Enter');
  await expect(note).toHaveValue('');
  await expect(page.getByRole('status').filter({ hasText: 'Izoh saqlandi' })).toBeVisible();
  await expect(note).toBeFocused();
  await expect(save).toBeDisabled();
  await expect(
    page.getByRole('region', { name: 'Mijoz tarixi' }).getByText('Ixcham panelda klaviatura sinovi'),
  ).toBeVisible();
});

test('Ish navbati keeps Baza and new leads separate and preserves the working list on return', async ({ page }) => {
  await login(page);
  const menu = page.getByRole('navigation', { name: 'Asosiy menyu' });
  await menu.locator('a[href="/lidlar"]').click();
  const nav = page.getByRole('navigation', { name: 'Ish navbati' });
  const openQueue = async () => {
    await page.getByRole('button', { name: 'Filtr', exact: true }).click();
    const summary = page.getByRole('dialog', { name: 'Filtr' }).locator('summary').filter({ hasText: 'Ish navbati' });
    if (!(await nav.isVisible())) await summary.click();
    await expect(nav).toBeVisible();
  };
  await openQueue();
  await expect(nav.getByRole('link', { name: /^Biriktirilmagan/ })).toHaveCount(0);
  await nav.getByRole('link', { name: /^Kechikkan/ }).click();
  await expect(page).toHaveURL(/navbat=kechikkan/);
  await openQueue();
  await expect(nav.getByRole('link', { name: /^Kechikkan/ })).toHaveAttribute('aria-current', 'page');
  await page.keyboard.press('Escape');
  const table = page.getByRole('table');
  const overdue = table.locator('tbody tr').first().getByRole('link');
  const overdueHref = (await overdue.getAttribute('href'))!.split('?')[0];
  await overdue.click();
  const cardNav = page.getByRole('navigation', { name: 'Lid navigatsiyasi' });
  await cardNav.getByRole('link', { name: 'Lidlar' }).click();
  await expect(page).toHaveURL(/navbat=kechikkan/);
  await expect(table).toBeVisible();

  await menu.getByRole('link', { name: 'Baza', exact: true }).click();
  await expect(page).toHaveURL(/\/baza$/);
  await openQueue();
  await nav.getByRole('link', { name: /^Kechikkan/ }).click();
  await expect(page).toHaveURL(/\/baza\?[^#]*navbat=kechikkan/);
  await expect(page.locator('[data-board-total]')).toBeVisible();
  const bazaLinks = await table
    .locator('tbody tr a')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href')?.split('?')[0]));
  expect(bazaLinks).not.toContain(overdueHref);

  await login(page, 'rop');
  await menu.locator('a[href="/lidlar"]').click();
  await openQueue();
  await nav.getByRole('link', { name: /^Biriktirilmagan/ }).click();
  await expect(page).toHaveURL(/navbat=biriktirilmagan/);
  await openQueue();
  await expect(nav.getByRole('link', { name: /^Biriktirilmagan/ })).toHaveAttribute('aria-current', 'page');
});

test('compact Kanban shows more stages and cards in a short desktop window without losing actions', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1360, height: 648 });
  await login(page);
  await page.goto('/lidlar');
  const board = page.locator('[data-kanban-board]');
  const toolbar = page.locator('.ajr-kanban-toolbar');
  const stage = board.locator('[data-stage="no_answer"]');
  const first = stage.locator('[data-lead]').first();
  const initial = await board.evaluate((el) => {
    const container = el.getBoundingClientRect();
    const full = Array.from(el.querySelectorAll('[data-stage]')).filter((child) => {
      const r = child.getBoundingClientRect();
      return r.left >= container.left && r.right <= container.right + 1;
    }).length;
    return { top: container.top, full };
  });
  expect(initial.top).toBeLessThanOrEqual(105);
  expect(initial.full).toBeGreaterThanOrEqual(4);
  expect((await toolbar.boundingBox())!.height).toBeLessThanOrEqual(52);
  expect((await first.boundingBox())!.height).toBeLessThanOrEqual(138);
  await expect(stage.locator('[data-lead]').nth(2)).toBeInViewport({ ratio: 0.8 });
  await first.hover();
  await expect(first.getByRole('link', { name: /qo‘ng‘iroq qilish/ })).toBeVisible();
  await expect(first.getByRole('button', { name: /raqamini nusxalash/ })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Ish navbati' })).toHaveCount(0);
  await expect(toolbar.locator('xpath=ancestor::header')).toHaveCount(1);
  await page.getByRole('button', { name: 'Filtr', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Filtr' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Filtr' })).toHaveCount(0);
  await page.evaluate(() => localStorage.setItem('theme', 'light'));
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/light/);
  expect(await stage.locator('header').evaluate((el) => getComputedStyle(el).backgroundImage)).toContain('gradient');
  for (const width of [320, 390, 1024, 1360]) {
    await page.setViewportSize({ width, height: 648 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
  }
});

test('Kanban pans with right drag; vertical wheel only scrolls cards, not stages', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 648 });
  await login(page);
  await page.goto('/lidlar');
  const board = page.getByRole('region', { name: 'Kanban ustunlari' });
  const column = board.locator('[data-stage="no_answer"]');
  await expect(column).toBeVisible();
  const x = await column.locator('header').boundingBox();
  const cards = column.locator('[data-stage-list]');
  await page.mouse.move(x!.x + 80, x!.y + 16);
  await page.mouse.wheel(0, 360);
  await page.waitForTimeout(120);
  expect(await board.evaluate((el) => el.scrollLeft)).toBe(0);
  await cards.hover({ position: { x: 80, y: 90 } });
  await page.mouse.wheel(0, 160);
  await expect.poll(() => cards.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  expect(await board.evaluate((el) => el.scrollLeft)).toBe(0);

  await column.locator('[data-lead]').first().hover();
  const card = await column.locator('[data-lead]').first().boundingBox();
  const startX = card!.x + card!.width / 2;
  const startY = card!.y + card!.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(startX - 240, startY, { steps: 10 });
  await expect(board).toHaveAttribute('data-panning', '');
  await page.mouse.up({ button: 'right' });
  await expect(board).not.toHaveAttribute('data-panning', '');
  await expect.poll(() => board.evaluate((el) => el.scrollLeft)).toBeGreaterThan(200);
  await expect(page.locator('[data-ghost]')).toHaveCount(0);
  await expect(page).toHaveURL(/\/lidlar$/);
  await board.focus();
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => board.evaluate((el) => el.scrollLeft)).toBe(0);
});

test('customer card keeps short notes compact and reveals missing details on demand', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 648 });
  await login(page);
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByLabel('Mijoz ismi').fill('E2E Ixcham izoh');
  await dialog.getByLabel('Telefon').fill('97 555 72 91');
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).click();
  await expect(page.getByRole('heading', { name: 'E2E Ixcham izoh' })).toBeVisible();
  const disclosure = page.locator('details').filter({ hasText: 'Kiritilmagan ma’lumotlar' });
  const list = disclosure.getByRole('list');
  await expect(list).toBeHidden();
  await disclosure.locator('summary').press('Enter');
  await expect(list.getByText('Viloyat', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'To‘ldirish', exact: true }).click();
  const edit = page.getByRole('dialog', { name: 'Mijoz ma’lumoti' });
  await expect(edit.getByLabel('Viloyat, tuman')).toBeVisible();
  await edit.getByRole('button', { name: 'Bekor qilish' }).click();
  await expect(edit).toHaveCount(0);

  const note = page.getByLabel('Ichki izoh');
  await note.fill('Qayta yozing');
  await note.press('Control+Enter');
  const history = page.getByRole('region', { name: 'Mijoz tarixi' });
  const message = history.getByText('Qayta yozing', { exact: true });
  await expect(message).toBeInViewport();
  const bubble = await message.evaluate((el) => {
    const r = el.parentElement!.getBoundingClientRect();
    return { width: r.width, x: r.x };
  });
  const pane = (await history.boundingBox())!;
  expect(bubble.width).toBeLessThan(pane.width * 0.6);
  expect(bubble.x - pane.x).toBeLessThan(84);

  const phone = page.getByText('+998 97 555 72 91', { exact: true });
  const call = page.getByRole('link', { name: 'Qo‘ng‘iroq qilish' });
  await expect(call.getByText('Qo‘ng‘iroq')).toBeVisible();
  for (const width of [1360, 1024, 390, 320]) {
    await page.setViewportSize({ width, height: 648 });
    await expect
      .poll(() => phone.evaluate((el) => el.scrollWidth - el.clientWidth), { message: `Phone fits at ${width}px` })
      .toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
  }
});

test('customer card shows my notes on the left and a coworker’s notes on the right', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 648 });
  await login(page);
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByLabel('Mijoz ismi').fill('E2E Izoh yo‘nalishi');
  await dialog.getByLabel('Telefon').fill('97 555 73 92');
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).click();
  await expect(page.getByRole('heading', { name: 'E2E Izoh yo‘nalishi' })).toBeVisible();
  const cardURL = page.url();
  const note = page.getByLabel('Ichki izoh');
  const history = page.getByRole('region', { name: 'Mijoz tarixi' });
  const secondFromA = history.locator('[data-note-bubble]').filter({ hasText: 'Xuddi shu daqiqadagi izoh' });
  const noteA = history.locator('[data-note-bubble]').filter({ hasText: 'Birinchi xodim izohi' });
  const noteB = history.locator('[data-note-bubble]').filter({ hasText: 'Ikkinchi xodim izohi' });
  await note.fill('Birinchi xodim izohi');
  await note.press('Control+Enter');
  await expect(noteA).toHaveAttribute('data-note-bubble', 'self');
  await note.fill('Xuddi shu daqiqadagi izoh');
  await note.press('Control+Enter');
  await expect(secondFromA).toBeVisible();
  await expect(noteA.locator('[data-note-time]')).toHaveCount(1);
  await expect(secondFromA.locator('[data-note-time]')).toHaveCount(0);
  await expect(secondFromA).toHaveAttribute('title', /^\d{2}:\d{2}$/);
  await expect(secondFromA.getByRole('button', { name: 'Izohni ajratib qo‘yish' })).toBeVisible();

  await login(page, 'rop');
  await page.goto(cardURL);
  await note.fill('Ikkinchi xodim izohi');
  await note.press('Control+Enter');
  await expect(noteA).toHaveAttribute('data-note-bubble', 'other');
  await expect(noteB).toHaveAttribute('data-note-bubble', 'self');

  await login(page);
  await page.goto(cardURL);
  await expect(noteA).toHaveAttribute('data-note-bubble', 'self');
  await expect(noteA.getByText('Siz', { exact: true })).toBeVisible();
  await expect(noteB).toHaveAttribute('data-note-bubble', 'other');
  await expect(noteB.locator('[data-note-time]')).toHaveCount(1);
  await expect(noteB.getByText('Siz', { exact: true })).toHaveCount(0);
  const frame = (await history.boundingBox())!;
  const left = (await noteA.boundingBox())!;
  const right = (await noteB.boundingBox())!;
  expect(left.x - frame.x).toBeLessThan(84);
  expect(frame.x + frame.width - (right.x + right.width)).toBeLessThan(84);

  const nav = page.getByRole('navigation', { name: 'Lid navigatsiyasi' });
  await expect(nav.getByRole('link', { name: 'Lidlar', exact: true })).toBeVisible();
  expect((await nav.boundingBox())!.width).toBeLessThan(195);
  expect((await page.locator('[data-workspace-header="card"]').boundingBox())!.height).toBeLessThanOrEqual(46);
});

test('lead card: results from the stage picker, keys 1 and 2, and a task from the composer', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByLabel('Mijoz ismi').fill('E2E Tez natija');
  await dialog.getByLabel('Telefon').fill('97 555 81 82');
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).click();
  await expect(page.getByRole('heading', { name: 'E2E Tez natija' })).toBeVisible();
  const stage = page.locator('[data-stage-trigger]');
  const history = page.getByRole('region', { name: 'Mijoz tarixi' });
  // V7 follow-up: no separate "Qo‘ng‘iroq natijasi" buttons — the stage picker is the only place.
  await expect(page.getByRole('group', { name: 'Qo‘ng‘iroq natijasi' })).toHaveCount(0);
  for (const [width, height] of [
    [1920, 1080],
    [1366, 768],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(stage).toBeInViewport({ ratio: 1 });
  }

  // C copies the number and the copy is written to the history.
  await page.keyboard.press('c');
  await expect(history.getByText(/Raqam nusxalandi/)).toBeVisible();

  // Aloqa o‘rnatilmadi from the picker: saved at once.
  await stage.click();
  await page.getByRole('listbox', { name: 'Etapni tanlash' }).getByRole('option', { name: /Aloqa o‘rnatilmadi/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saqlandi' })).toContainText('Aloqa o‘rnatilmadi');
  await expect(history.getByText(/Yangi → Aloqa o‘rnatilmadi/)).toBeVisible();
  await expect(stage).toContainText('1/5 urinish');

  // Key 2 opens the Qayta aloqa form (default: ertaga 10:00).
  await page.keyboard.press('2');
  await page.getByRole('button', { name: 'Saqlash', exact: true }).first().click();
  await expect(page.getByRole('status').filter({ hasText: 'Saqlandi' })).toContainText('Qayta aloqa');
  await expect(history.getByText(/Aloqa o‘rnatilmadi → Qayta aloqa · keyingi: ertaga 10:00/)).toBeVisible();
  await expect(page.getByRole('region', { name: 'Vazifalar' })).toContainText('ertaga 10:00');
  await expect(stage).toContainText('Qayta aloqa');

  // V7-6: no shortcut window and no "?" button; the keys still work and are named in the button hints.
  await expect(page.getByRole('button', { name: 'Tezkor tugmalar' })).toHaveCount(0);
  await page.keyboard.press('?');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(stage).toHaveAttribute('aria-keyshortcuts', '1 2');
  await expect(stage).toHaveAttribute('title', /1 — Aloqa o‘rnatilmadi/);
  await page.keyboard.press('1');
  await expect(history.getByText(/Qayta aloqa → Aloqa o‘rnatilmadi/)).toBeVisible();
  await expect(stage).toContainText('Aloqa o‘rnatilmadi');

  // T opens the composer in "Vazifa": type, quick time, text, Ctrl+Enter.
  await page.keyboard.press('t');
  const taskText = page.getByLabel('Vazifa matni');
  await expect(taskText).toBeFocused();
  await page.getByLabel('Vazifa turi').selectOption({ label: 'Xabar yozish' });
  await page.getByRole('group', { name: 'Vazifa vaqti' }).getByRole('button', { name: 'Ertaga 10:00' }).click();
  await taskText.fill('Narx ro‘yxatini yuborish');
  await taskText.press('Control+Enter');
  await expect(page.getByRole('status').filter({ hasText: 'Vazifa qo‘shildi' })).toBeVisible();
  await expect(taskText).toHaveValue('');
  await expect(history.getByText(/Vazifa: Xabar yozish — Narx ro‘yxatini yuborish · ertaga 10:00/)).toBeVisible();

  // "Boshqa" needs text; "Bekor qilish" brings the note box back (focused).
  await page.getByLabel('Vazifa turi').selectOption({ label: 'Boshqa' });
  await expect(page.getByRole('button', { name: 'Saqlash', exact: true }).last()).toBeDisabled();
  await page.getByRole('form', { name: 'Izoh va vazifa' }).getByRole('button', { name: 'Bekor qilish' }).click();
  const note = page.getByLabel('Ichki izoh');
  await expect(note).toBeFocused();
  await note.fill('Tez natija izohi');
  await note.press('Control+Enter');
  await expect(history.getByText('Tez natija izohi')).toBeVisible();
});

test('lead card: J and K move through the working list', async ({ page }) => {
  await login(page);
  await page.goto('/lidlar');
  await page
    .getByRole('button', { name: /kartani ochish/ })
    .first()
    .click();
  await expect(page.getByRole('region', { name: 'Mijoz faoliyati' })).toBeVisible();
  const first = new URL(page.url()).pathname;
  const next = page.getByRole('link', { name: 'Ro‘yxatda keyingi' });
  await expect(next).toHaveAttribute('aria-keyshortcuts', 'J');
  const href = (await next.getAttribute('href'))!;
  await page.keyboard.press('j');
  await expect.poll(() => new URL(page.url()).pathname).toBe(href.split('?')[0]);
  await expect(page.getByRole('link', { name: 'Ro‘yxatda oldingi' })).toBeVisible();
  await page.keyboard.press('k');
  await expect.poll(() => new URL(page.url()).pathname).toBe(first);
});

test('lead card opens full screen: no sidebar or top bar, only the way back', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await login(page);
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByLabel('Mijoz ismi').fill('E2E Toliq ekran');
  await dialog.getByLabel('Telefon').fill('97 555 91 92');
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).click();
  await expect(page.getByRole('heading', { name: 'E2E Toliq ekran' })).toBeVisible();

  await expect(page.getByRole('complementary', { name: 'Yon panel' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Bildirishnomalar/ })).toHaveCount(0);
  const header = page.locator('[data-workspace-header="card"]');
  expect((await header.boundingBox())!.height).toBeLessThanOrEqual(46);
  const client = (await page.getByRole('region', { name: 'Mijoz tafsilotlari' }).boundingBox())!;
  const history = (await page.getByRole('region', { name: 'Mijoz tarixi' }).boundingBox())!;
  expect(client.x).toBeLessThan(24);
  // The browser keeps room for the scrollbar on the right (scrollbar-gutter: stable).
  expect(1920 - (history.x + history.width)).toBeLessThan(40);
  const note = (await page.getByLabel('Ichki izoh').boundingBox())!;
  expect(note.y + note.height).toBeGreaterThan(1080 - 80);

  await page
    .getByRole('navigation', { name: 'Lid navigatsiyasi' })
    .getByRole('link', { name: 'Lidlar', exact: true })
    .click();
  await expect(page).toHaveURL(/\/lidlar/);
  await expect(page.getByRole('complementary', { name: 'Yon panel' })).toBeVisible();
});

test('Kanban column counts match the cards; ROP still sees who is responsible', async ({ page }) => {
  await login(page);
  await page.goto('/lidlar');
  const columns = page.locator('[data-kanban-board] [data-stage]');
  await expect(columns).toHaveCount(8);
  let total = 0;
  for (const col of await columns.all()) {
    const count = Number(await col.locator('[data-count]').innerText());
    const cards = await col.locator('[data-lead]').count();
    const more = col.locator('[data-more]');
    expect(cards).toBeLessThanOrEqual(count);
    if (cards < count) {
      await expect(more).toHaveText(`yana ${count - cards} ta — ro‘yxatda ko‘rish`);
      await expect(more).toHaveAttribute('href', new RegExp(`view=list.*etap=${await col.getAttribute('data-stage')}`));
    } else await expect(more).toHaveCount(0);
    total += count;
  }
  await expect(page.locator('[data-board-total]')).toHaveText(`${total} ta`);

  await login(page, 'rop');
  await page.goto('/lidlar');
  const owned = page.locator('[data-kanban-board] [data-lead] [data-owner]');
  await expect(owned.first()).toBeVisible();
  expect(await owned.count()).toBe(await page.locator('[data-kanban-board] [data-lead]').count());
});

test('Kanban cards show the full phone with the due time on its own row; the board scroll bar stays on screen', async ({
  playwright,
  baseURL,
}) => {
  // Headless Chromium hides scroll bars by default; this browser shows them, so the board's bar can be measured.
  const browser = await playwright.chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] });
  try {
    const context = await browser.newContext({ baseURL, locale: 'uz-UZ', timezoneId: 'Asia/Tashkent' });
    const page = await context.newPage();
    await login(page);
    for (const [width, height] of [
      [1366, 768],
      [1920, 1080],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.goto('/lidlar');
      await settle(page);
      const board = page.locator('[data-kanban-board]');
      await expect(board.locator('[data-lead]').first()).toBeVisible();
      const m = await board.evaluate((el: HTMLElement) => {
        const r = el.getBoundingClientRect();
        return {
          bottom: r.bottom,
          bar: el.offsetHeight - el.clientHeight,
          overflow: el.scrollWidth > el.clientWidth,
          page: document.documentElement.scrollHeight,
        };
      });
      expect(m.overflow).toBe(true);
      // A thick bar at the very bottom of the board, inside the window (no page scroll needed to reach it).
      expect(m.bar).toBeGreaterThanOrEqual(10);
      expect(m.bottom).toBeLessThanOrEqual(height);
      expect(m.page).toBeLessThanOrEqual(height);

      const cards = await board.locator('[data-lead]').evaluateAll((els) =>
        els.map((card) => {
          const c = card.getBoundingClientRect();
          const phone = card.querySelector<HTMLElement>('[data-phone]')!;
          const p = phone.getBoundingClientRect();
          const due = card.querySelector<HTMLElement>('[data-due]')?.getBoundingClientRect();
          return {
            text: phone.textContent,
            clipped: phone.scrollWidth > phone.clientWidth,
            phoneInside: p.right <= c.right - 8,
            dueInside: !due || due.right <= c.right - 6,
            dueBelowPhone: !due || due.top >= p.bottom,
          };
        }),
      );
      expect(cards.length).toBeGreaterThan(5);
      for (const c of cards) {
        expect(c.text).toMatch(/^\+998 \d\d \d{3} \d\d \d\d$/);
        expect(c).toMatchObject({ clipped: false, phoneInside: true, dueInside: true, dueBelowPhone: true });
      }
    }
  } finally {
    await browser.close();
  }
});

/** V7 (docs/loyiha.md 16): lead card fixes 3–10. */
async function newLeadCard(page: Page, name: string, phone: string) {
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByLabel('Mijoz ismi').fill(name);
  await dialog.getByLabel('Telefon').fill(phone);
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
}

test('V7 lead card: a task line above the note box, coloured by due time, closes with "Bajarildi"', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await newLeadCard(page, 'E2E Vazifa yopish', '97 555 93 01');
  const tasks = page.getByRole('region', { name: 'Vazifalar' });
  const history = page.getByRole('region', { name: 'Mijoz tarixi' });
  const composer = page.getByRole('form', { name: 'Izoh va vazifa' });

  // The first call of a new lead is due now: red (overdue) or orange (today), never grey.
  const call = tasks.locator('[data-task]').first();
  await expect(call).toHaveAttribute('data-due', /^(overdue|today)$/);

  await composer.getByRole('button', { name: 'Vazifa qo‘yish' }).click();
  await composer.getByLabel('Vazifa turi').selectOption({ label: 'Boshqa' });
  await composer.getByRole('group', { name: 'Vazifa vaqti' }).getByRole('button', { name: 'Ertaga 10:00' }).click();
  await composer.getByLabel('Vazifa matni').fill('Hujjatni yuborish');
  await composer.getByLabel('Vazifa matni').press('Control+Enter');
  const mine = tasks.locator('[data-task]').filter({ hasText: 'Hujjatni yuborish' });
  await expect(mine).toHaveAttribute('data-due', 'later');
  const chip = mine.locator('time');
  await expect(chip).toHaveText(/ertaga 10:00/);
  expect(await chip.evaluate((el) => el.className)).toContain('text-subtle');
  const callChip = await call.locator('time').evaluate((el) => el.className);
  expect(callChip).toMatch(/text-danger|text-warning/);

  // Closing it: the line goes, the history says so, the call task stays.
  await mine.getByRole('button', { name: 'Bajarildi' }).click();
  await expect(mine).toHaveCount(0);
  await expect(history.getByText(/Vazifa bajarildi: Hujjatni yuborish/)).toBeVisible();
  await expect(tasks.locator('[data-task]')).toHaveCount(1);
  await page.reload();
  await expect(tasks.locator('[data-task]').filter({ hasText: 'Hujjatni yuborish' })).toHaveCount(0);

  // A call task closes with the call result: "Bajarildi" points to the stage picker.
  await tasks.locator('[data-task]').first().getByRole('button', { name: 'Bajarildi' }).click();
  await expect(tasks.getByRole('status')).toContainText('natija');
  await expect(page.locator('[data-stage-trigger]')).toBeFocused();
});

test('V7 lead card: "Tayyor izoh" toggles closed, and an operator keeps own ready notes', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await newLeadCard(page, 'E2E Tayyor izoh', '97 555 93 02');
  const url = page.url();
  const trigger = page.getByRole('button', { name: 'Tayyor izoh' });
  const menu = page.getByRole('menu', { name: 'Tayyor izohlar' });
  const note = page.getByLabel('Ichki izoh');
  const mine = 'Ertalab 9 dan keyin qo‘ng‘iroq qiling';

  // Second click on the button closes; Esc closes and gives focus back; a click outside closes.
  await trigger.click();
  await expect(menu).toBeVisible();
  await trigger.click();
  await expect(menu).toHaveCount(0);
  await trigger.click();
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.getByRole('region', { name: 'Mijoz tarixi' }).click({ position: { x: 20, y: 20 } });
  await expect(menu).toHaveCount(0);

  // "+ Qo‘shish": my own phrase, used like the built-in ones.
  await trigger.click();
  await menu.getByRole('menuitem', { name: 'Qo‘shish' }).click();
  const input = page.getByLabel('Yangi tayyor izoh');
  await expect(input).toBeFocused();
  await input.fill(mine);
  await input.press('Enter');
  await expect(menu.getByRole('menuitem', { name: mine, exact: true })).toBeVisible();
  await page.reload();
  await trigger.click();
  await menu.getByRole('menuitem', { name: mine, exact: true }).click();
  await expect(note).toHaveValue(mine);
  await expect(menu).toHaveCount(0);
  await note.fill('');

  // Only I see it.
  await login(page, 'operator2');
  await newLeadCard(page, 'E2E Tayyor izoh 2', '97 555 93 03');
  await trigger.click();
  await expect(menu.getByRole('menuitem', { name: 'Qimmat dedi' })).toBeVisible();
  await expect(menu.getByText(mine)).toHaveCount(0);

  // And I can delete it.
  await login(page);
  await page.goto(url);
  await trigger.click();
  await menu.getByRole('menuitem', { name: `O‘chirish: ${mine}` }).click();
  await expect(menu.getByText(mine)).toHaveCount(0);
  await page.reload();
  await trigger.click();
  await expect(menu.getByText(mine)).toHaveCount(0);
  await expect(menu.getByRole('menuitem', { name: 'Qimmat dedi' })).toBeVisible();
});

test('V7 lead card: the client pane resizes between 20% and 30% and remembers it', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await newLeadCard(page, 'E2E Ajratgich', '97 555 93 04');
  const split = page.getByRole('separator', { name: 'Panel kengligi' });
  const grid = page.locator('[data-card-split]');
  const client = page.getByRole('region', { name: 'Mijoz tafsilotlari' });
  const share = async () => {
    const g = (await grid.boundingBox())!;
    const c = (await client.boundingBox())!;
    return (c.width / g.width) * 100;
  };
  await expect(split).toHaveAttribute('aria-valuemin', '20');
  await expect(split).toHaveAttribute('aria-valuemax', '30');

  // Keyboard: ← narrows by 1%, never below 20%.
  await split.focus();
  for (let n = 0; n < 15; n++) await page.keyboard.press('ArrowLeft');
  await expect(split).toHaveAttribute('aria-valuenow', '20');
  expect(Math.abs((await share()) - 20)).toBeLessThan(1.5);
  await page.keyboard.press('ArrowRight');
  await expect(split).toHaveAttribute('aria-valuenow', '21');

  // Mouse: dragging far to the right stops at 30%.
  const s = (await split.boundingBox())!;
  await page.mouse.move(s.x + s.width / 2, s.y + 100);
  await page.mouse.down();
  await page.mouse.move(s.x + 900, s.y + 100, { steps: 8 });
  await page.mouse.up();
  await expect(split).toHaveAttribute('aria-valuenow', '30');
  expect(Math.abs((await share()) - 30)).toBeLessThan(1.5);

  // Remembered after a reload (server-rendered width, no jump).
  await split.focus();
  for (let n = 0; n < 6; n++) await page.keyboard.press('ArrowLeft');
  await expect(split).toHaveAttribute('aria-valuenow', '24');
  await page.reload();
  await expect(split).toHaveAttribute('aria-valuenow', '24');
  expect(Math.abs((await share()) - 24)).toBeLessThan(1.5);

  // Phones have no splitter (one column).
  await page.setViewportSize({ width: 390, height: 840 });
  await expect(split).toBeHidden();
});

test('V7 lead card: owner tag instead of the "Mas’ul" row; admin reassigns from the tag', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  // A lead from the list (came from a form, not one of the leads these tests add) was given to me.
  await page.goto('/lidlar?view=list&etap=no_answer');
  await page
    .locator('table tbody tr')
    .filter({ hasNotText: /E2E|sinov/i })
    .first()
    .getByRole('link')
    .first()
    .click();
  await expect(page).toHaveURL(/\/lid\//);
  await expect(page.locator('[data-owner-tag]')).toHaveText('Sizga biriktirilgan');
  await expect(page.getByText('Mas’ul:', { exact: true })).toHaveCount(0);
  await expect(page.locator('[data-owner-tag]').getByRole('button')).toHaveCount(0);

  // A lead I added myself.
  await page.goto('/lidlar');
  await newLeadCard(page, 'E2E Mening lidim', '97 555 93 05');
  const url = page.url();
  await expect(page.locator('[data-owner-tag]')).toHaveText('Siz yaratgan');

  // Admin: the tag is the operator's name and opens the reassign choice.
  await login(page, 'admin');
  await page.goto(url);
  const tag = page.getByRole('button', { name: /Mas’ul: Dilnoza Karimova/ });
  await expect(tag).toHaveText('Dilnoza Karimova');
  await tag.click();
  await page.getByLabel('Operatorni tanlang').selectOption({ label: 'Kamola Nazarova' });
  await expect(page.getByRole('button', { name: /Mas’ul: Kamola Nazarova/ })).toBeVisible();
  await expect(page.getByLabel('Operatorni tanlang')).toHaveCount(0);
  await expect(page.getByText('Mas’ul:', { exact: true })).toHaveCount(0);
});

test('V7 lead card: one stage block with the picker; nothing cut at 1366×768', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await newLeadCard(page, 'E2E Natija bloki', '97 555 93 06');
  const block = page.locator('[data-stage-block]');
  const stage = block.locator('[data-stage-trigger]');
  await expect(block).toHaveCount(1);
  await expect(block.getByRole('button', { name: /Yangi.*O‘zgartirish/ })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Qo‘ng‘iroq natijasi' })).toHaveCount(0);

  // Every result is in the picker.
  await stage.click();
  const list = page.getByRole('listbox', { name: 'Etapni tanlash' });
  for (const label of ['Aloqa o‘rnatilmadi', 'Qaror qabul qilmoqda', 'Qayta aloqa', 'Keyinroq oladi', 'Buyurtma', 'Rad etildi'])
    await expect(list.getByRole('option', { name: new RegExp(label) })).toBeVisible();
  await list.getByRole('option', { name: /Aloqa o‘rnatilmadi/ }).click();
  await expect(block.getByRole('button', { name: /Aloqa o‘rnatilmadi.*1\/5 urinish.*O‘zgartirish/ })).toBeVisible();

  // The header is not cut at any pane width.
  const split = page.getByRole('separator', { name: 'Panel kengligi' });
  for (const key of ['Home', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'End'] as const) {
    await split.focus();
    await page.keyboard.press(key);
    const now = Number(await split.getAttribute('aria-valuenow'));
    const cut = await stage.evaluate((el) =>
      [el, ...Array.from(el.querySelectorAll('span:not(.sr-only)'))]
        .filter((e) => e.scrollWidth > e.clientWidth + 1)
        .map((e) => e.textContent),
    );
    expect(cut, `cut at ${now}%`).toEqual([]);
    await expect(stage).toBeInViewport({ ratio: 1 });
  }
  await expect(split).toHaveAttribute('aria-valuenow', '30');
});
