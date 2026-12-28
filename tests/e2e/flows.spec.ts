import ExcelJS from 'exceljs';
import {
  addTask,
  allTasks,
  nowTask,
  clientPane,
  composer,
  expect,
  login,
  newLeadCard,
  noteBox,
  PASSWORD,
  placeOrder,
  settle,
  stageForm,
  stageNow,
  step,
  talk,
  taskLines,
  test,
  writeNote,
  overCard,
} from './helpers';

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
  await expect(page.locator('[data-stat="Shu oy oyligim"]')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Telefon qilish kerak' })).toBeVisible();
  for (const item of ['Bosh ekran', 'Lidlar', 'Buyurtmalar', 'Vazifalar', 'Analitika', 'AI agent']) {
    await expect(
      page.getByRole('navigation', { name: 'Asosiy menyu' }).getByRole('link', { name: item }),
    ).toBeVisible();
  }
});

test('new lead → card page: copy phone, Ko‘tarmadi, Zakaz', async ({ page }) => {
  await login(page);
  await newLeadCard(page, 'E2E Sinov Mijoz', '97 555 12 34', 'AJR Sedana Kids');
  await expect(page).toHaveURL(/\/lid\//);
  await expect(page.getByText('+998 97 555 12 34')).toBeVisible();
  // No "Mas’ul:" row: the line under the name says who owns the lead.
  await expect(page.locator('[data-owner-tag]')).toHaveText('Yangi mijoz, mas’ul Siz');

  await page.getByRole('button', { name: 'Raqamni nusxalash' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Raqam nusxalandi' })).toBeVisible();

  await step(page, 'Ko‘tarmadi').click();
  await expect(page.getByRole('status').filter({ hasText: 'Saqlandi' })).toContainText('Ko‘tarmadi');
  await expect(talk(page).getByText(/Yangi lead → Ko‘tarmadi/)).toBeVisible();

  await step(page, 'Zakaz').click();
  await placeOrder(page, { qty: 4, total: '950000' });
  await expect(stageNow(page)).toContainText('Zakaz');
  await expect(talk(page).getByText('950 000 so‘m')).toBeVisible();
  await expect(page.getByText('AJR Sedana Kids').first()).toBeVisible();
});

test('card: Most zakaz needs a day; a note and the client’s answers are saved in place', async ({ page }) => {
  await login(page);
  await newLeadCard(page, 'E2E Most Zakaz', '97 555 98 76');

  await step(page, 'Most zakaz').click();
  await stageForm(page).getByRole('button', { name: '3 kundan keyin' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saqlandi' })).toContainText('Most zakaz');
  await expect(stageForm(page)).toHaveCount(0);

  await writeNote(page, 'Muhim: faqat kechqurun qo‘ng‘iroq qiling');
  await expect(talk(page).getByText('Muhim: faqat kechqurun qo‘ng‘iroq qiling')).toBeVisible();

  const pane = clientPane(page);
  await pane.getByRole('button', { name: 'Kiritish: Yoshi, jinsi' }).click();
  await pane.getByLabel('Yoshi, jinsi').fill('46, ayol');
  await pane.getByLabel('Yoshi, jinsi').press('Enter');
  await expect(pane.getByRole('button', { name: '46, ayol' })).toBeVisible();
  await pane.getByRole('button', { name: 'Kiritish: Muammosi' }).click();
  await pane.getByLabel('Muammosi').fill('Bo‘g‘im og‘rig‘i');
  await pane.getByLabel('Muammosi').press('Enter');
  await expect(pane.getByRole('button', { name: 'Bo‘g‘im og‘rig‘i' })).toBeVisible();
  await expect(pane.locator('[aria-busy="true"]')).toHaveCount(0);
  await page.reload();
  await expect(pane.getByText('Bo‘g‘im og‘rig‘i')).toBeVisible();
  await expect(pane.getByText('46, ayol')).toBeVisible();

  await page.goto('/vazifalar');
  await expect(page.getByRole('region', { name: 'Keyingi kunlar' }).getByText('E2E Most Zakaz')).toBeVisible();
});

test('leads: kanban and list views with a total over the whole filter', async ({ page }) => {
  await login(page);
  await page.getByRole('navigation', { name: 'Asosiy menyu' }).getByRole('link', { name: 'Lidlar' }).click();
  await expect(page.getByRole('region', { name: 'Yangi lead' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Most zakaz' })).toBeVisible();
  // Closed leads stay on the board with no time limit: both views count the same leads.
  const kanbanTotal = await page.locator('[data-board-total]').innerText();
  await page.getByRole('link', { name: 'Ro‘yxat', exact: true }).click();
  await expect(page.getByRole('columnheader', { name: 'Etap' })).toBeVisible();
  await expect(page.locator('[data-board-total]')).toHaveText(kanbanTotal);
  await page.getByRole('button', { name: 'Filtr' }).click();
  await page.getByLabel('Etap').selectOption({ label: 'Atkaz' });
  await page.getByRole('button', { name: 'Qo‘llash' }).click();
  await expect(page).toHaveURL(/etap=refused/);
  await expect(page.locator('tbody tr').first()).toContainText('Atkaz');
});

test('kanban: drag a card — Ko‘tarmadi at once, other stages ask details; the stage survives a reload', async ({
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
  await expect(page.getByRole('region', { name: 'Mijoz tarixi' }).getByText(/Instagram forma/)).toBeVisible();
  // The note box remains readily usable without taking over the history.
  await expect(noteBox(page)).toBeVisible();
  expect((await composer(page).boundingBox())!.height).toBeGreaterThanOrEqual(44);

  await page.goto('/lidlar');
  const card = page.locator('[data-lead]').filter({ hasText: 'E2E Sudrash Mijoz' });
  const column = (name: string) => page.getByRole('region', { name, exact: true });
  await expect(column('Yangi lead').locator('[data-lead]').filter({ hasText: 'E2E Sudrash Mijoz' })).toBeVisible();

  await card.dragTo(column('Ko‘tarmadi'));
  await expect(page.getByRole('status').filter({ hasText: 'Saqlandi' })).toContainText('Ko‘tarmadi');
  await expect(column('Ko‘tarmadi').getByText('E2E Sudrash Mijoz')).toBeVisible();

  // Back to "Yangi lead" is refused with a reason.
  await card.dragTo(column('Yangi lead'));
  await expect(page.getByRole('alert').filter({ hasText: 'qaytarib' })).toContainText(
    '"Yangi lead" ga qaytarib bo‘lmaydi',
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
  await expect(column('Ko‘tarmadi').getByText('E2E Sudrash Mijoz')).toHaveCount(0);

  // The stage itself is the drop target; no separate row of duplicate stage buttons.
  await card.dragTo(column('Ko‘tarmadi'));
  await expect(page.getByRole('status').filter({ hasText: 'Saqlandi' })).toContainText('Ko‘tarmadi');
  await page.reload();
  await expect(column('Ko‘tarmadi').getByText('E2E Sudrash Mijoz')).toBeVisible();

  // A plain click still opens the card.
  await card.click();
  await expect(page).toHaveURL(/\/lid\//);
  await expect(page.getByText(/Ko‘tarmadi → Qayta aloqa/)).toBeVisible();
  await expect(page.getByText(/Qayta aloqa → Ko‘tarmadi/)).toBeVisible();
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
  const note = noteBox(page);
  await composer(page).getByRole('button', { name: 'Tezkor izoh' }).click();
  await composer(page).getByRole('button', { name: 'Qimmat dedi', exact: true }).click();
  await expect(note).toHaveValue(/^Qimmat dedi/);
  await note.fill('Qimmat dedi — o‘ylab ko‘radi');
  await page.reload();
  await expect(note).toHaveValue('Qimmat dedi — o‘ylab ko‘radi');
  await note.press('Enter');
  await expect(talk(page).getByText('Qimmat dedi — o‘ylab ko‘radi', { exact: true })).toBeVisible();
  await expect(note).toHaveValue('');
  await page.reload();
  await expect(note).toHaveValue('');

  // An unsent note does not stay on the computer after "Chiqish" (the next person must not see it).
  const leadUrl = page.url();
  await note.fill('Allergiyasi bor — yuborilmagan');
  await page.goto('/');
  await page.getByRole('button', { name: /sozlamalar$/ }).click();
  await page.getByRole('menuitem', { name: 'Chiqish' }).click();
  await expect(page).toHaveURL(/\/kirish/);
  await login(page);
  await page.goto(leadUrl);
  await expect(note).toHaveValue('');

  await page.goto('/lidlar');
  const column = (name: string) => page.getByRole('region', { name, exact: true });
  const card = page.locator('[data-lead]').filter({ hasText: 'E2E Tugma Mijoz' });
  // The card shows the latest note in one line and the due time; product, source and owner are in the hover hint.
  await expect(card.locator('[data-last-note]')).toHaveText('Qimmat dedi — o‘ylab ko‘radi');
  await expect(card.locator('[data-due]')).toHaveAttribute('data-due', /overdue|today|later/);
  // The operator's board is all theirs: no "responsible person" on the cards, not even in the hint.
  await expect(card).toHaveAttribute('title', /^(?!.*Mas’ul).*Manba: /);
  await expect(page.locator('[data-kanban-board]')).not.toContainText('Dilnoza Karimova');
  // The call button is always there; the other two stay out of the way until the mouse is over the card (U33).
  await expect(card.getByRole('button', { name: /raqamini nusxalash/ })).toBeHidden();
  await overCard(card);
  await expect(card.getByRole('link', { name: /qo‘ng‘iroq qilish/ })).toHaveAttribute('href', /\+998975554422/);
  await card.getByRole('button', { name: /raqamini nusxalash/ }).click();
  await expect(card.getByRole('button', { name: 'Nusxalandi' })).toBeVisible();
  await expect(page).toHaveURL(/\/lidlar/);
  await card.getByRole('button', { name: /Ko‘tarmadi/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saqlandi' })).toContainText('Ko‘tarmadi');
  await expect(column('Ko‘tarmadi').getByText('E2E Tugma Mijoz')).toBeVisible();

  await expect(page.getByRole('button', { name: /ustunini yig‘ish/ })).toHaveCount(0);
});

test('tasks: the queue in groups, add and complete a personal task', async ({ page }) => {
  await login(page);
  await page.goto('/vazifalar');
  for (const c of ['Kechikkan', 'Bugun', 'Keyingi kunlar'])
    await expect(page.getByRole('region', { name: c })).toBeVisible();
  await page.getByRole('button', { name: 'Vazifa qo‘shish' }).click();
  const d = page.getByRole('dialog', { name: 'Yangi vazifa' });
  await d.getByLabel('Nima qilish kerak?').fill('E2E shaxsiy vazifa');
  await d.getByRole('button', { name: 'Ertaga 10:00' }).click();
  await d.getByRole('button', { name: 'Qo‘shish' }).click();
  const later = page.getByRole('region', { name: 'Keyingi kunlar' });
  // "Boshqa" keeps only what is not a call.
  await page
    .getByRole('navigation', { name: 'Vazifa turi' })
    .getByRole('link', { name: /^Boshqa/ })
    .click();
  await expect(page).toHaveURL(/boshqa=1/);
  await later.getByText('E2E shaxsiy vazifa').click();
  await expect(nowTask(page).getByRole('heading', { level: 2 })).toHaveText('E2E shaxsiy vazifa');
  await nowTask(page).getByRole('button', { name: 'Bajarildi' }).click();
  await expect(later.getByText('E2E shaxsiy vazifa')).toHaveCount(0);
});

test('analytics: one simple page for the operator, full reports a tab away for the ROP (U41)', async ({ page }) => {
  await login(page);
  await page.goto('/analitika?davr=30');
  await expect(page.locator('[data-kpis] > *')).toHaveCount(4);
  await expect(page.getByRole('heading', { name: 'Lidlar qayergacha yetdi' })).toBeVisible();
  for (const s of ['Lid keldi', 'Qo‘ng‘iroq qilindi', 'Gaplashildi', 'Zakaz bo‘ldi'])
    await expect(page.getByRole('listitem').filter({ hasText: s })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Nega olishmadi' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Qachon qo‘ng‘iroq qilgan yaxshi/ })).toBeVisible();
  // The full reports are not the operator's, by hand neither.
  await expect(page.getByRole('navigation', { name: 'Bo‘lim' })).toHaveCount(0);
  await page.goto('/analitika?davr=30&bolim=batafsil');
  await expect(page.getByRole('heading', { name: 'Manba bo‘yicha' })).toHaveCount(0);

  await login(page, 'rop');
  await page.goto('/analitika?davr=30');
  await page.getByRole('navigation', { name: 'Bo‘lim' }).getByRole('link', { name: 'Batafsil' }).click();
  await expect(page).toHaveURL(/davr=30/);
  await expect(page.getByRole('heading', { name: 'Manba bo‘yicha' })).toBeVisible();
  await expect(page.getByText('Eng yaxshi soatlar')).toBeVisible();
  await page.getByRole('link', { name: 'Sotuv %' }).click();
  await expect(page).toHaveURL(/vaqt=sotuv/);
  await expect(page).toHaveURL(/bolim=batafsil/);
  // Another period stays on the same tab.
  await page.getByRole('link', { name: '7 kun', exact: true }).click();
  await expect(page).toHaveURL(/davr=hafta/);
  await expect(page.getByRole('heading', { name: 'Manba bo‘yicha' })).toBeVisible();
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

test('webhook: an application without a phone we know is an error the sender sees, a connection test is not (18.3)', async ({
  request,
}) => {
  const send = (data: object, token = 'demo-token') =>
    request.post(`/api/inbound/demo-telegram?token=${token}`, { data });
  const lost = await send({ ism: 'Ali', telefon_raqamingiz: '+998901112233' });
  expect(lost.status()).toBe(422);
  expect(await lost.json()).toEqual({
    error: 'no phone',
    message: 'Telefon topilmadi. Telefon maydonini "phone" deb nomlang.',
    fields: ['ism', 'telefon_raqamingiz'],
  });
  const empty = await send({ name: 'Ali', phone: '' });
  expect([empty.status(), (await empty.json()).message]).toEqual([422, 'Telefon maydoni bo‘sh keldi.']);
  // A site that sends JSON as plain text: a lead, not a "connection test".
  const plain = await request.post('/api/inbound/demo-telegram?token=demo-token', {
    data: JSON.stringify({ name: 'Matn Mijoz', phone: '+998933219870' }),
    headers: { 'content-type': 'text/plain' },
  });
  expect(await plain.json()).toEqual({ ok: true, status: 'created' });
  // Kept for the ROP all the same, so Telegram is not asked to send it for ever.
  const abroad = await send({
    update_id: 77,
    message: { contact: { phone_number: '+79161234567', first_name: 'Chet el' } },
  });
  expect([abroad.status(), await abroad.json()]).toEqual([200, { ok: true, status: 'kept' }]);
  const long = await send({ name: 'x'.repeat(130), phone: '+998933219871' });
  expect(await long.json()).toEqual({ ok: true, status: 'created' });
  // Without the token nothing is told about the fields.
  expect(await (await send({ ism: 'Ali' }, 'wrong')).json()).toEqual({ error: 'unauthorized' });
  for (const test of [{}, { test: 'test' }, { update_id: 5, message: { text: '/start' } }]) {
    const r = await send(test);
    expect([r.status(), await r.json()]).toEqual([200, { ok: true, status: 'test' }]);
  }
});

test('webhook: the same application sent again changes nothing, a new one is written on the card (18.5)', async ({
  page,
  request,
}) => {
  const phone = '+998933219877';
  const send = (lead_id: string, note: string, formname = 'Sedana') =>
    request.post('/api/inbound/demo-telegram?token=demo-token', {
      data: { name: 'Takror Mijoz', phone, lead_id, note, formname },
    });
  expect(await (await send('fb-1', 'Birinchi ariza')).json()).toMatchObject({ status: 'created' });
  expect(await (await send('fb-1', 'O‘sha ariza')).json()).toEqual({ ok: true, status: 'duplicate' });
  expect(await (await send('fb-2', 'Yangi ariza')).json()).toEqual({ ok: true, status: 'duplicate' });
  // The same answers in another form, a moment later: another application.
  await send('fb-3', 'Yangi ariza', 'Kids');
  await login(page, 'admin');
  await page.goto('/lidlar?view=list&q=933219877');
  await page.locator('a[href^="/lid/"]:visible').first().click();
  await expect(page.getByRole('heading', { name: 'Takror Mijoz' })).toBeVisible();
  await expect(page.getByText('Qayta ariza qoldirdi: “Yangi ariza”')).toHaveCount(2);
  await expect(page.getByText('O‘sha ariza')).toHaveCount(0);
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
  const price = page.getByLabel('AJR Sedana Kids: bir dona narxi (so‘m)');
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
  await expect(page.locator('[data-stat="Xona rejasi"]')).toBeVisible();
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
  // The line under the name says there is nobody yet; the name in it opens the choice at once.
  const pane = clientPane(page);
  const tag = pane.locator('[data-owner-tag]');
  await expect(tag).toContainText('mas’ul yo‘q');
  await tag.getByRole('button', { name: 'yo‘q' }).click();
  await pane.getByRole('radio', { name: /^Kamola Nazarova/ }).click();
  await pane.getByLabel('Sababi').fill('E2E navbat');
  await pane.getByRole('button', { name: 'Almashtirish' }).click();
  await expect(tag).toContainText('mas’ul Kamola');
  const change = talk(page).locator('[data-change="owner"]').last();
  await expect(change).toContainText(/Siz mas’ulni o‘zgartirdingiz.*→ .*Kamola.*E2E navbat/);

  // The operator now sees the lead; the other operator does not.
  await login(page, 'operator2');
  await page.goto(`/lidlar?view=list&q=${encodeURIComponent(name)}`);
  await expect(page.locator('tbody tr').first()).toContainText(name);
  await login(page, 'operator');
  await page.goto(`/lidlar?view=list&q=${encodeURIComponent(name)}`);
  await expect(page.getByText('Lid topilmadi')).toBeVisible();
});

test('D8: profile from the operator menu, top bar search, no "Keyingi lid"', async ({ page }) => {
  await login(page);
  await expect(page.getByRole('link', { name: 'Keyingi lid' })).toHaveCount(0);
  expect((await page.request.get('/keyingi')).status()).toBe(404);

  // Top bar: search opens the Ctrl+K dialog ("Xabarlar" and the panel itself: panel-board.spec.ts).
  await page.getByRole('button', { name: 'Qidirish (Ctrl K)' }).click();
  await expect(page.getByRole('dialog', { name: 'Lid qidirish' })).toBeVisible();
  await page.keyboard.press('Escape');

  // My name at the bottom of the panel opens my settings, the profile is the first of them.
  await page.getByRole('button', { name: /^Dilnoza Karimova/ }).click();
  await page.getByRole('menuitem', { name: 'Mening profilim' }).click();
  await expect(page).toHaveURL(/\/profil$/);
  await expect(page.getByRole('heading', { name: 'Dilnoza Karimova' })).toBeVisible();
  for (const t of ['Ma’lumotlarim', 'Shu oy natijam', 'Reytingdagi o‘rnim'])
    await expect(page.getByRole('heading', { name: t })).toBeVisible();
  await expect(page.getByText('Mening oyligim:')).toBeVisible();
  // Prices and settings are not the profile's any more (U41).
  for (const t of ['Mahsulotlar va narxlar', 'Sozlamalar'])
    await expect(page.getByRole('heading', { name: t })).toHaveCount(0);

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
    // The notice stays from the first change, so the closed dialog is what shows that this one is saved.
    await expect(d).toHaveCount(0);
    await expect(page.getByText('Parol almashtirildi.')).toBeVisible();
  }
});

test('D8: rating — today and this month, by orders, no pay', async ({ page }) => {
  await login(page);
  await page.getByRole('link', { name: 'Reyting' }).click();
  await expect(page).toHaveURL(/tab=reyting/);
  // U34: the month comes first, today is one press away.
  await expect(page.getByRole('heading', { name: '1-xona reytingi' })).toBeVisible();
  const table = page.getByRole('table', { name: 'Operatorlar reytingi' });
  const me = table.locator('[aria-current="true"]');
  await expect(me).toContainText('Dilnoza Karimova');
  await expect(me).toContainText('Siz');
  await expect(table.getByRole('columnheader', { name: 'Oy rejasi' })).toBeVisible();
  await page.getByRole('link', { name: 'Bugun', exact: true }).click();
  await expect(page).toHaveURL(/davr=bugun/);
  await expect(table.getByRole('columnheader', { name: 'Oy rejasi' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Shu oy', exact: true }).click();
  await expect(table.getByRole('columnheader', { name: 'Oy rejasi' })).toBeVisible();
  const rows = table.locator('[data-rank]');
  expect(await rows.count()).toBe(2);
  const orders = await rows.locator('[role="cell"]:nth-child(3)').allInnerTexts();
  const n = orders.map((t) => parseInt(t, 10));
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

  // Tanlash: close two Ko‘tarmadi leads as Atkaz.
  await page.goto('/lidlar?view=list&etap=no_answer');
  const total = Number((await page.locator('[data-board-total]').innerText()).match(/\d+/)![0]);
  await page.getByRole('button', { name: 'Tanlash' }).click();
  await expect(page).toHaveURL(/tanlash=1/);
  const boxes = page.getByRole('checkbox', { name: /^Tanlash:/ });
  await boxes.nth(0).check();
  await boxes.nth(1).check();
  const bar = page.getByRole('region', { name: 'Tanlangan lidlar' });
  await expect(bar).toContainText('2 ta tanlandi');
  await bar.getByLabel('Yopish sababi').selectOption({ label: 'Atkaz — Qimmat' });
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
  await page.getByLabel(/Excel fayl/).setInputFiles(file);
  await page.getByRole('button', { name: 'Tekshirish' }).click();
  await expect(page.getByText('Tekshiruv natijasi (saqlanmadi)')).toBeVisible();
  await expect(page.getByText('Telefon noto‘g‘ri')).toBeVisible();
  await page.getByRole('button', { name: 'Import qilish' }).click();
  await expect(page.getByRole('status').filter({ hasText: '2 ta lid qo‘shildi' })).toBeVisible();
  await page.goto('/lidlar?view=list&q=Excel');
  await expect(page.locator('[data-board-total]')).toHaveText('2 ta');
});

test('telephony: MicroSIP link on the card; PBX result marks Ko‘tarmadi and shows in history', async ({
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
  await expect(users.getByText('ichki raqam 101')).toBeVisible();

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
  await expect(page.getByRole('link', { name: /^SIP orqali qo‘ng‘iroq/ })).toHaveAttribute('href', 'sip:+998974445566');

  const r = await request.post('/api/telephony', {
    headers: { 'x-ajr-token': token },
    form: { uniqueid: 'e2e-call-1', src: '101', dst: '974445566', disposition: 'NO ANSWER', billsec: '0' },
  });
  expect(r.status()).toBe(200);
  expect(await r.json()).toMatchObject({ ok: true, auto_no_answer: true });
  await page.reload();
  await expect(
    talk(page)
      .getByText(/ko‘tarmadi/i)
      .first(),
  ).toBeVisible();
  await expect(stageNow(page)).toContainText('Ko‘tarmadi');
  await expect(stageNow(page)).toHaveAttribute('title', /1\/5 urinish/);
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

test('customer card fits a phone: the client, then the talk; the details are one tab away', async ({ page }) => {
  await login(page);
  await page.goto('/lidlar');
  await page
    .getByRole('button', { name: /kartani ochish/ })
    .first()
    .click();
  await expect(talk(page)).toBeVisible();
  const info = page.getByRole('heading', { name: /^Salomatligi/ }).locator('visible=true');
  for (const width of [390, 320, 1440]) {
    await page.setViewportSize({ width, height: 840 });
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over, `${width}px`).toBeLessThanOrEqual(1);
    if (width > 1000) await expect(info).toBeVisible();
    else {
      expect((await clientPane(page).boundingBox())!.y).toBeLessThan((await talk(page).boundingBox())!.y);
      await expect(info).toHaveCount(0);
      await page.getByRole('button', { name: 'Ma’lumot', exact: true }).click();
      await expect(info).toBeVisible();
      await page.getByRole('button', { name: 'Umumiy chat', exact: true }).click();
    }
  }
});

test('long message history scrolls independently without moving the note box', async ({ page }) => {
  await login(page);
  await newLeadCard(page, 'E2E Uzun yozishmalar', '97 555 42 86');
  const history = talk(page);
  for (let n = 1; n <= 7; n++) {
    await writeNote(page, `Izoh raqami ${n}: ` + 'uzun sinov matni '.repeat(42));
    await expect(history.getByText(new RegExp(`Izoh raqami ${n}`))).toBeVisible();
  }

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 840 });
    await noteBox(page).scrollIntoViewIfNeeded();
    // The newest note is in sight without scrolling the talk.
    await expect(history.getByText(/Izoh raqami 7/)).toBeInViewport();
    const before = (await noteBox(page).boundingBox())!.y;
    const pageBefore = await page.evaluate(() => window.scrollY);
    await history.evaluate((el) => {
      el.scrollTop = -el.scrollHeight;
    });
    expect(await history.evaluate((el) => el.scrollTop)).toBeLessThan(0);
    await expect(history.getByText(/Izoh raqami 1/)).toBeInViewport();
    expect(Math.abs((await noteBox(page).boundingBox())!.y - before)).toBeLessThan(2);
    expect(await page.evaluate(() => window.scrollY)).toBe(pageBefore);
    // Writing brings the talk back to its end.
    await writeNote(page, `Yana yozdim ${width}`);
    await expect(history.getByText(`Yana yozdim ${width}`)).toBeInViewport();
    await history.getByText(/Izoh raqami 7/).scrollIntoViewIfNeeded();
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
  await page.goto('/lidlar');
  const boards = page.getByRole('navigation', { name: 'Lidlar yoki Baza' });
  await boards.getByRole('link', { name: 'Baza' }).click();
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
  // The full number, everywhere (decision 2026-11-30).
  await expect(table.getByRole('cell', { name: /\+998 \d\d \d{3} \d\d \d\d/ }).first()).toBeVisible();
  const first = table.locator('tbody tr').first().getByRole('link').first();
  const name = (await first.innerText()).trim();
  await page.getByRole('searchbox', { name: 'Bazada qidirish' }).fill(name);
  await page.getByRole('button', { name: 'Qidirish', exact: true }).click();
  await table.getByRole('link', { name, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Murojaatlar tarixi' })).toBeVisible();
  const history = page.locator('main ul');
  await history.getByRole('link').first().click();
  const oldUrl = page.url();
  await page.getByRole('link', { name: 'Eski xaridorlarga qaytish' }).click();
  await expect(page.getByRole('heading', { name: 'Murojaatlar tarixi' })).toBeVisible();
  await page.getByRole('button', { name: 'Qayta sotuvni boshlash' }).click();
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  await expect(page).not.toHaveURL(oldUrl);
  await page.getByRole('link', { name: 'Bazaga qaytish' }).click();
  await page.getByPlaceholder('Ism yoki telefon').fill(name);
  await page.getByPlaceholder('Ism yoki telefon').press('Enter');
  await expect(page.getByText(name, { exact: true }).last()).toBeVisible();
});

test('desktop manual Baza card is not listed under new Lidlar', async ({ page }) => {
  await login(page);
  await page.goto('/lidlar');
  const boards = page.getByRole('navigation', { name: 'Lidlar yoki Baza' });
  await boards.getByRole('link', { name: 'Baza' }).click();
  await page.getByRole('button', { name: 'Bazaga mijoz qo‘shish' }).click();
  const dialog = page.getByRole('dialog', { name: 'Bazaga mijoz qo‘shish' });
  await dialog.getByLabel('Mijoz ismi').fill('Eski mijoz E2E');
  await dialog.getByLabel('Telefon').fill('97 555 30 20');
  await dialog.getByRole('button', { name: 'Bazaga qo‘shish' }).click();
  await expect(page.getByRole('heading', { name: 'Eski mijoz E2E' })).toBeVisible();
  // The card is full screen (no sidebar): go back first.
  await page.getByRole('link', { name: 'Bazaga qaytish' }).click();
  await boards.getByRole('link', { name: 'Lidlar' }).click();
  // Baza has the same search box: type only after Lidlar has replaced it.
  await expect(page).toHaveURL(/\/lidlar$/);
  const search = page.getByPlaceholder('Ism yoki telefon');
  await search.fill('Eski mijoz E2E');
  await search.press('Enter');
  await expect(page).toHaveURL(/q=Eski\+mijoz\+E2E/);
  await expect(page.locator('[data-board-total]')).toHaveText('0 ta');
  // (The panel still has it under "Oxirgi ochilganlar".)
  await expect(page.locator('main').getByText('Eski mijoz E2E', { exact: true })).toHaveCount(0);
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
  await step(page, 'Qayta aloqa').click();
  await stageForm(page).getByRole('button', { name: 'Ertaga 10:00' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saqlandi' })).toContainText('Qayta aloqa');
  await step(stale, 'Ko‘tarmadi').click();
  await expect(stale.locator('[data-toast]').filter({ hasText: 'Kartadagi etap o‘zgargan' })).toBeVisible();
  await expect(stageNow(stale)).toContainText('Qayta aloqa');
  await page.reload();
  await expect(page.getByText(/Yangi lead → Qayta aloqa/)).toBeVisible();
  await expect(page.getByText(/Qayta aloqa → Ko‘tarmadi/)).toHaveCount(0);
});

test('desktop short viewport keeps the note box visible and scrolls the two card panes independently', async ({
  page,
}) => {
  // The reported browser window is 1360×728 including its address bar.
  await page.setViewportSize({ width: 1360, height: 648 });
  await login(page);
  await newLeadCard(page, 'E2E Ish oynasi', '97 555 48 24');
  const save = page.getByRole('button', { name: 'Izohni saqlash' });
  await expect(save).toBeInViewport({ ratio: 1 });
  const position = (await save.boundingBox())!.y;
  const still = async () => {
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    expect(Math.abs((await save.boundingBox())!.y - position)).toBeLessThan(2);
    await expect(save).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: 'Buyurtma urish' })).toBeInViewport({ ratio: 1 });
  };

  // The client's details are longer than this window: they scroll inside their own panel.
  await page.getByRole('button', { name: /^Qo‘shimcha/ }).click();
  const last = clientPane(page).getByRole('heading', { name: 'Savdo' });
  await expect(last).not.toBeInViewport();
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
  await still();

  const history = talk(page);
  for (let n = 1; n <= 6; n++) {
    await writeNote(page, `Izoh ${n}: ` + 'uzun sinov matni '.repeat(42));
    await expect(history.getByText(new RegExp(`Izoh ${n}`))).toHaveCount(1);
  }
  await history.focus();
  await page.keyboard.press('Home');
  await expect.poll(() => history.evaluate((el) => el.scrollTop)).toBeLessThan(0);
  await still();
});

test('desktop card keeps the latest note readable, with themed scrollbars at common sizes', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 648 });
  await login(page);
  await newLeadCard(page, 'E2E Keng ekran', '97 555 50 26');
  const history = talk(page);
  for (let n = 1; n <= 5; n++) {
    await writeNote(page, `Eski yozuv ${n}: ` + 'sinov matni '.repeat(55));
    await expect(history.getByText(new RegExp('Eski yozuv ' + n))).toHaveCount(1);
  }
  await history.focus();
  await page.keyboard.press('Home');
  await expect.poll(() => history.evaluate((el) => el.scrollTop)).toBeLessThan(0);
  await writeNote(page, 'Eng oxirgi izoh');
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
      await expect(page.getByRole('button', { name: 'Izohni saqlash' })).toBeInViewport({ ratio: 1 });
      await expect(history.getByText('Eng oxirgi izoh')).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      expect(await history.evaluate((el) => getComputedStyle(el).scrollbarWidth)).toBe('thin');
      colors.push(await history.evaluate((el) => getComputedStyle(el).scrollbarColor));
    }
  }
  expect(new Set(colors).size).toBe(2);
});

test('desktop card: one row on top, tasks right above the note box, everything by keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 648 });
  await login(page);
  await newLeadCard(page, 'E2E Ixcham karta', '97 555 61 62');
  const history = talk(page);
  const note = noteBox(page);
  const save = page.getByRole('button', { name: 'Izohni saqlash' });
  await expect(stageNow(page)).toContainText('Yangi lead');
  expect((await note.boundingBox())!.height).toBeLessThanOrEqual(56);

  // The open task is a compact line right above the note box (not a band at the top).
  const line = taskLines(page).first();
  const box = (await line.boundingBox())!;
  const above = (await history.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(above.y + above.height - 2);
  expect(box.y + box.height).toBeLessThanOrEqual((await composer(page).boundingBox())!.y + 2);
  expect(box.height).toBeLessThanOrEqual(48);
  await expect(page.getByRole('link', { name: /^SIP orqali qo‘ng‘iroq/ })).toHaveAttribute('href', /\+998975556162/);

  // Another time for the task: chosen in its place, no window.
  await line.getByRole('button', { name: 'Vazifani ko‘chirish' }).click();
  const move = page.getByRole('form', { name: /^Vazifani ko‘chirish/ });
  await expect(move).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await move.getByRole('button').first().press('Escape');
  await expect(move).toHaveCount(0);

  // "Vazifa" puts a short form in the place of the note box and Esc brings the note back.
  await composer(page).getByRole('button', { name: 'Vazifa', exact: true }).click();
  await expect(page.getByLabel('Vazifa', { exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(note).toBeFocused();

  // One filter button instead of a row of tabs; the keyboard works in its menu.
  const filter = page.getByRole('button', { name: /^Nimani ko‘rsatish/ });
  await filter.press('Enter');
  const all = page.getByRole('menuitemradio', { name: /^Hammasi/ });
  await expect(all).toBeFocused();
  await all.press('ArrowDown');
  const notes = page.getByRole('menuitemradio', { name: /^Izohlar/ });
  await expect(notes).toBeFocused();
  await notes.press('Enter');
  await expect(filter).toHaveAccessibleName('Nimani ko‘rsatish: Izohlar');
  await expect(filter).toBeFocused();
  await expect(history.getByText(/Lid keldi/)).toHaveCount(0);

  // An empty note is not saved: the box says what is missing.
  await save.click();
  await expect(page.getByRole('status').filter({ hasText: 'Avval izoh yozing' })).toBeVisible();
  await writeNote(page, 'Ixcham panelda klaviatura sinovi');
  await expect(page.getByRole('status').filter({ hasText: 'Izoh saqlandi' })).toBeVisible();
  await expect(note).toBeFocused();
  await expect(history.getByText('Ixcham panelda klaviatura sinovi')).toBeVisible();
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
  await page.getByRole('link', { name: 'Lidlarga qaytish' }).click();
  await expect(page).toHaveURL(/navbat=kechikkan/);
  await expect(table).toBeVisible();

  // The other board opens in the same view (a list stays a list), without the filters of this one.
  await page.getByRole('navigation', { name: 'Lidlar yoki Baza' }).getByRole('link', { name: 'Baza' }).click();
  await expect(page).toHaveURL(/\/baza\?view=list$/);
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
  const toolbar = page.locator('[data-strip]');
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
  expect((await toolbar.boundingBox())!.height).toBeLessThanOrEqual(64);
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

  // No hover() here: while the lane still moves, Playwright may scroll the card into view and shift the board itself.
  await page.mouse.wheel(0, -160);
  await expect.poll(() => cards.evaluate((el) => el.scrollTop)).toBe(0);
  const card = await column.locator('[data-lead]').first().boundingBox();
  expect(await board.evaluate((el) => el.scrollLeft)).toBe(0);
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

test('customer card keeps short notes compact, folds the extra answers and shows the whole number', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1360, height: 648 });
  await login(page);
  await newLeadCard(page, 'E2E Ixcham izoh', '97 555 72 91');
  // Less important answers are folded.
  const more = page.getByRole('button', { name: /^Qo‘shimcha/ }).locator('visible=true');
  await expect(page.getByText('Oldin nima ichgan').locator('visible=true')).toHaveCount(0);
  await more.press('Enter');
  await expect(page.getByText('Oldin nima ichgan').locator('visible=true')).toBeVisible();

  await writeNote(page, 'Qayta yozing');
  const message = talk(page).getByText('Qayta yozing', { exact: true });
  await expect(message).toBeInViewport();
  const row = (await talk(page).locator('[data-note-bubble]').filter({ hasText: 'Qayta yozing' }).boundingBox())!;
  expect(row.height).toBeLessThan(56);

  const phone = page.locator('[data-phone]');
  await expect(phone).toHaveText('+998 97 555 72 91');
  for (const width of [1360, 1024, 390, 320]) {
    await page.setViewportSize({ width, height: 648 });
    await expect
      .poll(() => phone.evaluate((el) => el.scrollWidth - el.clientWidth), { message: `Phone fits at ${width}px` })
      .toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
  }
});

test('customer card keeps all notes in one column and marks mine with their own colour', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 648 });
  await login(page);
  await newLeadCard(page, 'E2E Izoh yo‘nalishi', '97 555 73 92');
  const cardURL = page.url();
  const row = (text: string) => talk(page).locator('[data-note-bubble]').filter({ hasText: text });
  const noteA = row('Birinchi xodim izohi');
  const noteB = row('Ikkinchi xodim izohi');
  await writeNote(page, 'Birinchi xodim izohi');
  await expect(noteA).toHaveAttribute('data-note-bubble', 'own');

  await login(page, 'rop');
  await page.goto(cardURL);
  await writeNote(page, 'Ikkinchi xodim izohi');
  await expect(noteA).toHaveAttribute('data-note-bubble', 'other');
  await expect(noteB).toHaveAttribute('data-note-bubble', 'own');

  await login(page);
  await page.goto(cardURL);
  await expect(noteA).toHaveAttribute('data-note-bubble', 'own');
  await expect(noteA.getByText('Siz', { exact: true })).toBeVisible();
  await expect(noteB).toHaveAttribute('data-note-bubble', 'other');
  await expect(noteB.locator('[data-note-author]')).toContainText('Bobur');
  await expect(noteB.getByText('ROP', { exact: true })).toBeVisible();
  const a = (await noteA.boundingBox())!;
  const b = (await noteB.boundingBox())!;
  expect(a.x).toBe(b.x);
  expect(a.width).toBe(b.width);
  const colour = (l: typeof noteA) => l.locator('[data-note-author]').evaluate((el) => getComputedStyle(el).color);
  expect(await colour(noteA)).not.toBe(await colour(noteB));
});

test('lead card: results from the stage row, keys 1, 2, N, T, C, and a task from the note box', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await newLeadCard(page, 'E2E Tez natija', '97 555 81 82');
  const history = talk(page);

  await page.keyboard.press('c');
  await expect(page.getByRole('status').filter({ hasText: 'Raqam nusxalandi' })).toBeVisible();

  // Ko‘tarmadi: saved at once.
  await step(page, 'Ko‘tarmadi').click();
  await expect(page.getByRole('status').filter({ hasText: 'Saqlandi' })).toContainText('Ko‘tarmadi');
  await expect(history.getByText(/Yangi lead → Ko‘tarmadi/)).toBeVisible();
  await expect(stageNow(page)).toHaveAttribute('title', /1\/5 urinish/);

  // Key 2 asks for the time of the next call; one press answers it.
  await page.keyboard.press('2');
  await expect(stageForm(page)).toContainText('Mijoz qaysi vaqtni aytdi?');
  await stageForm(page).getByRole('button', { name: 'Ertaga 10:00' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saqlandi' })).toContainText('Qayta aloqa');
  await expect(history.getByText(/Ko‘tarmadi → Qayta aloqa/)).toBeVisible();
  await expect(taskLines(page).first()).toContainText('ertaga 10:00');
  await expect(stageNow(page)).toContainText('Qayta aloqa');

  // No shortcut window; each button names its key.
  await page.keyboard.press('?');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(step(page, 'Ko‘tarmadi')).toHaveAttribute('aria-keyshortcuts', '1');
  await expect(step(page, 'Qayta aloqa')).toHaveAttribute('aria-keyshortcuts', '2');
  await page.keyboard.press('1');
  await expect(history.getByText(/Qayta aloqa → Ko‘tarmadi/)).toBeVisible();

  // T: a task with a ready time; Enter saves it.
  await page.keyboard.press('t');
  const task = page.getByLabel('Vazifa', { exact: true });
  await expect(task).toBeFocused();
  await page.getByRole('form', { name: 'Yangi vazifa' }).getByRole('button', { name: '+3 kun' }).click();
  await task.fill('Narx ro‘yxatini yuborish');
  await task.press('Enter');
  await expect(page.getByRole('status').filter({ hasText: 'Vazifa qo‘yildi' })).toBeVisible();
  const price = taskLines(page).filter({ hasText: 'Narx ro‘yxatini yuborish' });
  await allTasks(page, price);
  await expect(price).toHaveAttribute('data-due', 'later');

  // N: back to the note box.
  await page.locator('body').click({ position: { x: 3, y: 3 } });
  await page.keyboard.press('n');
  await expect(noteBox(page)).toBeFocused();
  await writeNote(page, 'Tez natija izohi');
  await expect(history.getByText('Tez natija izohi')).toBeVisible();
});

test('lead card: J and K move through the working list', async ({ page }) => {
  await login(page);
  await page.goto('/lidlar');
  await page
    .getByRole('button', { name: /kartani ochish/ })
    .first()
    .click();
  await expect(talk(page)).toBeVisible();
  const first = new URL(page.url()).pathname;
  const next = page.getByRole('link', { name: 'Keyingi lid' });
  await expect(next).toHaveAttribute('aria-keyshortcuts', 'J');
  const href = (await next.getAttribute('href'))!;
  await page.keyboard.press('j');
  await expect.poll(() => new URL(page.url()).pathname).toBe(href.split('?')[0]);
  await expect(page.getByRole('link', { name: 'Oldingi lid' })).toBeVisible();
  await page.keyboard.press('k');
  await expect.poll(() => new URL(page.url()).pathname).toBe(first);
});

test('lead card opens full screen: no sidebar or top bar, only the way back', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await login(page);
  await newLeadCard(page, 'E2E Toliq ekran', '97 555 91 92');

  await expect(page.getByRole('complementary', { name: 'Yon panel' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Xabarlar/ })).toHaveCount(0);
  // The shell's left padding (sidebar room) slides away in 200 ms when the card opens: measure after it.
  await expect.poll(async () => (await clientPane(page).boundingBox())!.x).toBeLessThan(24);
  const history = (await talk(page).boundingBox())!;
  expect(1920 - (history.x + history.width)).toBeLessThan(40);
  const box = (await composer(page).boundingBox())!;
  expect(box.y + box.height).toBeGreaterThan(1080 - 80);

  await page.getByRole('link', { name: 'Lidlarga qaytish' }).click();
  await expect(page).toHaveURL(/\/lidlar/);
  await expect(page.getByRole('complementary', { name: 'Yon panel' })).toBeVisible();
});

test('Kanban column counts match the cards; ROP still sees who is responsible', async ({ page }) => {
  await login(page);
  await page.goto('/lidlar');
  const columns = page.locator('[data-kanban-board] [data-stage]');
  await expect(columns).toHaveCount(9);
  let total = 0;
  for (const col of await columns.all()) {
    const count = Number(await col.locator('[data-count]').innerText());
    const cards = await col.locator('[data-lead]').count();
    const more = col.locator('[data-more]');
    expect(cards).toBeLessThanOrEqual(count);
    if (cards < count) {
      await expect(more).toHaveText(`Yana ${count - cards} ta`);
      await expect(more).toHaveAttribute('href', new RegExp(`view=list.*etap=${await col.getAttribute('data-stage')}`));
    } else await expect(more).toHaveCount(0);
    total += count;
  }
  await expect(page.locator('[data-board-total]')).toHaveText(`${total} ta`);

  await login(page, 'rop');
  await page.goto('/lidlar');
  // Not on the face of the card (U33: one calm look), but in its hint and in its name for a screen reader.
  const cards = page.locator('[data-kanban-board] [data-lead]');
  await expect(cards.first()).toBeVisible();
  const hints = await cards.evaluateAll((els) => els.map((el) => el.getAttribute('title')!));
  for (const h of hints) expect(h).toMatch(/^Mas’ul: \S/);
  await expect(cards.first().getByRole('button', { name: /Mas’ul: / })).toBeAttached();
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
test('V7 lead card: a task line above the note box, red when late, closed with its circle', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await newLeadCard(page, 'E2E Vazifa yopish', '97 555 93 01');
  const tasks = taskLines(page);

  // The first call of a new lead is due now; red once it is late, calm until then (U31).
  await expect(tasks).toHaveCount(1);
  await expect(tasks.first()).toHaveAttribute('data-due', /^(overdue|later)$/);

  await addTask(page, 'Hujjatni yuborish');
  const mine = tasks.filter({ hasText: 'Hujjatni yuborish' });
  await allTasks(page, mine);
  await expect(mine).toHaveAttribute('data-due', 'later');
  await expect(mine).toContainText('ertaga 10:00');

  // Closing it: the line goes, the talk keeps the words, the call task stays. The stage is not asked.
  await mine.getByRole('button', { name: 'Vazifani yopish' }).click();
  const form = page.getByRole('form', { name: 'Vazifani yopish: Hujjatni yuborish' });
  await expect(form.getByLabel('Vazifa izohi')).toBeFocused();
  await form.getByLabel('Vazifa izohi').fill('Telegramdan yubordim');
  await form.getByRole('button', { name: 'Yopish', exact: true }).click();
  await expect(mine).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'Vazifa yopildi' })).toBeVisible();
  await expect(talk(page).getByText(/Telegramdan yubordim/)).toBeVisible();
  await expect(tasks).toHaveCount(1);
  await page.reload();
  await expect(tasks).toHaveCount(1);

  // A call: it closes with the next call; the stage is changed only in the top row.
  await tasks.first().getByRole('button', { name: 'Vazifani yopish' }).click();
  const call = page.getByRole('form', { name: /^Vazifani yopish/ });
  await expect(call.getByText('Keyingi qo‘ng‘iroq')).toBeVisible();
  await call.getByRole('button', { name: 'Ertaga' }).click();
  await call.getByRole('button', { name: 'Yopish', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Vazifa yopildi. Keyingisi' })).toBeVisible();
  await expect(stageNow(page)).toContainText('Yangi lead');
  await expect(tasks.first()).toContainText('ertaga 10:00');
});

test('V7 lead card: quick notes open and close, and an operator keeps own ones', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await newLeadCard(page, 'E2E Tayyor izoh', '97 555 93 02');
  const url = page.url();
  const trigger = composer(page).getByRole('button', { name: 'Tezkor izoh' });
  const phrase = (t: string) => composer(page).getByRole('button', { name: t, exact: true });
  const mine = 'Ertalab 9 dan keyin qo‘ng‘iroq qiling';
  const list = page.getByRole('dialog', { name: 'Tezkor izohlar' });

  await trigger.click();
  await expect(phrase('Qimmat dedi')).toBeVisible();
  await trigger.click();
  await expect(phrase('Qimmat dedi')).toHaveCount(0);

  // "Sozlash": my own phrase, used like the built-in ones.
  await trigger.click();
  await phrase('Sozlash').click();
  await list.getByLabel('Yangi tezkor izoh').fill(mine);
  await list.getByRole('button', { name: 'Qo‘shish' }).click();
  await expect(list.getByText(mine)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(list).toHaveCount(0);
  await page.reload();
  await trigger.click();
  await phrase(mine).click();
  await expect(noteBox(page)).toHaveValue(new RegExp(`^${mine}`));
  await noteBox(page).fill('');

  // Only I see it.
  await login(page, 'operator2');
  await newLeadCard(page, 'E2E Tayyor izoh 2', '97 555 93 03');
  await trigger.click();
  await expect(phrase('Qimmat dedi')).toBeVisible();
  await expect(phrase(mine)).toHaveCount(0);

  // And I can delete it.
  await login(page);
  await page.goto(url);
  await trigger.click();
  await phrase('Sozlash').click();
  await list.getByRole('button', { name: `O‘chirish: ${mine}` }).click();
  await expect(list.getByText(mine)).toHaveCount(0);
  await page.reload();
  await trigger.click();
  await expect(phrase('Qimmat dedi')).toBeVisible();
  await expect(phrase(mine)).toHaveCount(0);
});

test('V7 lead card: the client pane resizes between 20% and 30% and remembers it', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await newLeadCard(page, 'E2E Ajratgich', '97 555 93 04');
  const split = page.getByRole('separator', { name: 'Panel kengligi' });
  const grid = page.locator('[data-card-split]');
  const client = clientPane(page);
  const share = async () => {
    const g = (await grid.boundingBox())!;
    const c = (await client.boundingBox())!;
    return (c.width / g.width) * 100;
  };
  await expect(split).toHaveAttribute('aria-valuemin', '20');
  await expect(split).toHaveAttribute('aria-valuemax', '30');

  // The shell's left padding (sidebar room) slides away in 200 ms when the card opens: measure after it.
  await expect.poll(async () => (await grid.boundingBox())!.x).toBeLessThan(24);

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

test('V7 lead card: the owner stands under the name; the admin hands the client over from there', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await newLeadCard(page, 'E2E Mening lidim', '97 555 93 05');
  const url = page.url();
  const tag = page.locator('[data-owner-tag]');
  await expect(tag).toHaveText('Yangi mijoz, mas’ul Siz');
  // An operator cannot give a client away.
  await expect(tag.getByRole('button')).toHaveCount(0);

  await login(page, 'admin');
  await page.goto(url);
  await tag.getByRole('button', { name: 'Dilnoza' }).click();
  await page.getByRole('button', { name: 'Almashtirish' }).click();
  await page.getByRole('radio', { name: /Kamola/ }).click();
  await page.getByLabel('Sababi').fill('E2E almashtirish');
  await page.getByRole('button', { name: 'Almashtirish' }).click();
  await expect(tag).toContainText('Kamola');
  // Who worked with the client before stays in the list.
  if (!(await page.getByRole('heading', { name: 'Mas’ul xodim' }).isVisible())) await tag.getByRole('button').click();
  await expect(clientPane(page)).toContainText('Dilnoza');
  await expect(
    talk(page)
      .getByText(/Kamola/)
      .first(),
  ).toBeVisible();
});

test('V7 lead card: one place for the stage; nothing cut on any screen', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await newLeadCard(page, 'E2E Natija bloki', '97 555 93 06');
  await expect(page.locator('[data-workspace-header="card"]')).toHaveCount(1);
  for (const label of ['Ko‘tarmadi', 'Maslahatlashadi', 'Qayta aloqa', 'Most zakaz', 'Zakaz', 'Atkaz', 'Spam'])
    await expect(step(page, label)).toBeEnabled();
  await step(page, 'Ko‘tarmadi').click();
  await expect(stageNow(page)).toContainText('Ko‘tarmadi');

  // The stage is whole on every screen.
  for (const width of [1920, 1366, 1280, 1024, 390]) {
    await page.setViewportSize({ width, height: 768 });
    const cut = await stageNow(page).evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(cut, `cut at ${width}px`).toBeLessThanOrEqual(1);
    await expect(stageNow(page)).toBeInViewport({ ratio: 0.95 });
  }
});
