import type { Page } from '@playwright/test';
import {
  addTask,
  allTasks,
  cardTab,
  clientPane,
  composer,
  expect,
  login,
  newLeadCard,
  noteBox,
  orderRow,
  orderWindow,
  placeOrder,
  stageForm,
  stageNow,
  step,
  talk,
  taskLines,
  test,
  writeNote,
} from './helpers';

/** docs/loyiha.md, "UX tuzatish 8 (2026-12-23)": U31, the customer card as in the approved picture. */

const header = (page: Page) => page.locator('[data-workspace-header="card"]');
const boxOf = async (l: ReturnType<Page['locator']>) => (await l.boundingBox())!;
const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const toast = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text });

/** The filled demo card. */
async function demoCard(page: Page) {
  await page.goto('/lidlar?view=list&q=0123');
  await page.locator('a[href^="/lid/"]:visible').first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Madina Karimova' })).toBeVisible();
}

test('U36 top row: seven stages with signs, Atkaz and Spam on one line; the way back stands in the client panel', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await page.goto('/lidlar?view=list&etap=callback');
  await page.locator('tbody tr').first().getByRole('link').first().click();
  const steps = page.getByRole('group', { name: 'Etaplar' }).getByRole('button');
  await expect(steps).toHaveCount(7);
  for (const [i, name] of [
    'Yangi lead',
    'Ko‘tarmadi',
    'Maslahatlashadi',
    'Qayta aloqa',
    'Most zakaz',
    'Zakaz',
    'Uspeshka',
  ].entries())
    await expect(steps.nth(i)).toContainText(name);
  await expect(stageNow(page)).toHaveCount(1);
  await expect(stageNow(page)).toContainText(/Qayta aloqa\s*\d+ (daq|soat|kun)/);

  for (const width of [1920, 1440, 1366]) {
    await page.setViewportSize({ width, height: 768 });
    const pane = clientPane(page);
    for (const l of [
      pane.getByRole('link', { name: 'Lidlarga qaytish' }),
      pane.getByRole('button', { name: /^Chat/ }),
      pane.getByRole('link', { name: 'Keyingi lid' }),
    ])
      await expect(l).toBeInViewport({ ratio: 1 });
    const row = [steps.first(), steps.last(), step(page, 'Atkaz'), step(page, 'Spam')];
    const middles: number[] = [];
    let x = -1;
    for (const l of row) {
      await expect(l).toBeInViewport({ ratio: 1 });
      const b = await boxOf(l);
      middles.push(Math.round(b.y + b.height / 2));
      expect(b.x, `order at ${width}px`).toBeGreaterThan(x);
      x = b.x;
    }
    expect(Math.max(...middles) - Math.min(...middles), `one line at ${width}px`).toBeLessThanOrEqual(2);
    expect((await boxOf(header(page))).height).toBeLessThanOrEqual(72);
    // Nothing is hidden behind a sideways scroll, and no stage name is cut.
    const cut = await page
      .getByRole('group', { name: 'Etaplar' })
      .evaluate(
        (el) =>
          [el, ...Array.from(el.querySelectorAll('button'))].filter((e) => e.scrollWidth > e.clientWidth + 1).length,
      );
    expect(cut, `cut at ${width}px`).toBe(0);
  }

  // A small window still shows every stage, with the name under the sign.
  await page.setViewportSize({ width: 860, height: 720 });
  for (let i = 0; i < 7; i++) await expect(steps.nth(i)).toBeInViewport({ ratio: 1 });
  // Uspeshka is not connected yet: it says so and changes nothing.
  await steps.last().click();
  await expect(toast(page, 'Uspeshkani logistika belgilaydi')).toBeVisible();
  await expect(stageNow(page)).toContainText('Qayta aloqa');
});

test('U31 a stage asks its question in one row under the stages; Esc closes it; one press saves', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await newLeadCard(page, 'E2E Sardor Birinchi', '97 004 31 01');
  await expect(stageNow(page)).toContainText('Yangi lead');

  const call = step(page, 'Qayta aloqa');
  await call.click();
  await expect(stageForm(page)).toBeInViewport({ ratio: 1 });
  expect((await boxOf(stageForm(page))).y).toBeGreaterThan((await boxOf(call)).y);
  await page.keyboard.press('Escape');
  await expect(stageForm(page)).toHaveCount(0);
  await expect(call).toBeFocused();

  await call.click();
  await stageForm(page).getByRole('button', { name: 'Ertaga 10:00' }).click();
  await expect(stageForm(page)).toHaveCount(0);
  await expect(stageNow(page)).toContainText('Qayta aloqa');
  // The stage already passed keeps its time and cannot be picked again.
  await expect(step(page, 'Yangi lead')).toContainText(/daq/);
  await expect(step(page, 'Yangi lead')).toBeDisabled();

  // Another time: a day and an hour, then "Saqlash". Without them it says what is missing.
  await step(page, 'Most zakaz').click();
  await stageForm(page).getByRole('button', { name: 'Boshqa kun' }).click();
  await stageForm(page).getByRole('button', { name: 'Saqlash' }).click();
  await expect(toast(page, 'Kun va soatni tanlang')).toBeVisible();
  await stageForm(page).getByRole('button', { name: 'Bekor qilish' }).click();

  // Atkaz: the reasons stand in the same row; "Boshqa" needs its words.
  await step(page, 'Atkaz').click();
  await expect(stageForm(page)).toContainText('Nega olmadi?');
  await stageForm(page).getByRole('button', { name: 'Boshqa', exact: true }).click();
  await stageForm(page).getByRole('button', { name: 'Saqlash' }).click();
  await expect(toast(page, 'Sababini yozing')).toBeVisible();
  await stageForm(page).getByLabel('Sababi').fill('Ko‘chib ketadi');
  await stageForm(page).getByLabel('Sababi').press('Enter');
  await expect(stageNow(page)).toContainText('Atkaz');
  await expect(talk(page).getByText(/→ Atkaz/)).toBeVisible();
});

test('U32 order window: products, prices and the sum; the order shows under "Zakazlar"', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await newLeadCard(page, 'E2E Sardor Ikkinchi', '97 004 31 02');
  await cardTab(page, 'Zakazlar').click();
  await expect(page.getByText('Hali zakaz yo‘q').locator('visible=true').first()).toBeVisible();
  await cardTab(page, 'Umumiy chat').click();

  const open = clientPane(page).getByRole('button', { name: 'Buyurtma urish' });
  await expect(open).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('b');
  const w = orderWindow(page);
  const total = w.getByTestId('order-total');
  await expect(total).toHaveValue('');
  // The window listens to Esc from the moment it has the focus.
  await expect.poll(() => w.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(w).toHaveCount(0);
  await open.click();

  // It says what is missing, one thing at a time.
  await w.getByRole('button', { name: 'Buyurtmani saqlash' }).click();
  await expect(w.getByRole('alert')).toHaveText('Avval mahsulot tanlang');
  await w.getByRole('button', { name: 'Qo‘shish: AJR Sedana Women' }).click();
  for (let n = 1; n < 4; n++) await w.getByRole('button', { name: 'Ko‘paytirish' }).click();
  // B2.3: a lead gets the Lead table; another table is one press away.
  const format = w.getByRole('group', { name: 'Narx turi' });
  await expect(format.getByRole('button', { name: 'Lead' })).toHaveAttribute('aria-pressed', 'true');
  await expect(total).toHaveValue('1 200 000');
  await format.getByRole('button', { name: 'Standard' }).click();
  await expect(total).toHaveValue('1 000 000');
  await format.getByRole('button', { name: 'Baza' }).click();
  await expect(total).toHaveValue('950 000');
  // The pieces of all products count together, and their prices make up the sum.
  await w.getByRole('button', { name: 'Qo‘shish: AJR Sedana Kids' }).click();
  await expect(total).toHaveValue('1 150 000');
  await expect(w.getByLabel('Narxi: AJR Sedana Women')).toHaveValue('920 000');
  await expect(w.getByLabel('Narxi: AJR Sedana Kids')).toHaveValue('230 000');
  // By hand: the price of one product, or the whole sum; the table stays one press away.
  await w.getByLabel('Narxi: AJR Sedana Kids').fill('300000');
  await expect(total).toHaveValue('1 220 000');
  await expect(w.getByText('Baza narxidan 70 000 so‘m qimmat')).toBeVisible();
  await w.getByRole('button', { name: 'Narx jadvalida 1 150 000 so‘m' }).click();
  await expect(total).toHaveValue('1 150 000');
  await total.fill('1100000');
  await expect(w.getByLabel('Narxi: AJR Sedana Women')).toHaveValue('880 000');
  await expect(w.getByLabel('Narxi: AJR Sedana Kids')).toHaveValue('220 000');
  await expect(w.getByText('Baza narxidan 50 000 so‘m arzon')).toBeVisible();
  await w.getByRole('button', { name: 'Buyurtmani saqlash' }).click();
  await expect(w.getByRole('alert')).toHaveText('Manzilni yozing');
  await expect(w.getByLabel('Manzil')).toHaveAttribute('aria-invalid', 'true');
  await w.getByLabel('Manzil').fill('Toshkent, Chilonzor 9');
  await w.getByRole('group', { name: 'Qachon yetkazamiz?' }).getByRole('button').nth(1).click();
  await w.getByLabel('Kuryerga izoh').fill('Kelishdan oldin telefon');
  await w.getByRole('button', { name: 'Buyurtmani saqlash' }).click();
  await expect(w).toHaveCount(0);
  await expect(stageNow(page)).toContainText('Zakaz');

  // Placed: the button leads to the order, a second one cannot be made here.
  await clientPane(page).getByRole('button', { name: 'Zakazni ko‘rish' }).click();
  await expect(cardTab(page, 'Zakazlar')).toContainText('1');
  const mine = page.locator('[data-order="own"]');
  await expect(mine).toHaveCount(1);
  await expect(mine).toContainText('1 100 000 so‘m');
  await expect(mine).toContainText('AJR Sedana Women × 4');
  await expect(mine).toContainText('Toshkent, Chilonzor 9');
  await expect(mine.getByTestId('delivery-state')).toHaveText('ROP tasdig‘i kutilmoqda');

  // The ROP sees which table it was and how far from it.
  await login(page, 'rop');
  await page.goto('/tasdiqlash');
  await expect(orderRow(page, 'E2E Sardor Ikkinchi')).toContainText('Baza narxidan 50 000 so‘m arzon (odatda Lead)');
});

test('U32 Esc closes the order window from the first moment it is on the screen', async ({ page }) => {
  await login(page);
  await newLeadCard(page, 'E2E Tez Esc', '97 004 31 77');
  // Esc in the same moment the window is added to the page, before anything else can run.
  await page.evaluate(() => {
    new MutationObserver((_, seen) => {
      if (!document.querySelector('[role="dialog"][aria-label="Buyurtma urish"]')) return;
      seen.disconnect();
      document.body.dataset.esc = 'sent';
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    }).observe(document.body, { childList: true, subtree: true });
  });
  await page.keyboard.press('b');
  await expect(page.locator('body')).toHaveAttribute('data-esc', 'sent');
  await expect(orderWindow(page)).toHaveCount(0);
});

test('U32 the same order window opens from the board and from "Vazifalar"', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await newLeadCard(page, 'E2E Doska Zakaz', '97 004 31 21', 'AJR Sedana Men');
  await page.goto('/lidlar');
  await newLeadCard(page, 'E2E Vazifa Zakaz', '97 004 31 22', 'AJR Sedana Men');

  // The board: the card is dropped on "Zakaz". Closed without saving, the lead stays where it was.
  await page.goto('/lidlar?q=E2E+Doska+Zakaz');
  const card = page.locator('[data-lead]').filter({ hasText: 'E2E Doska Zakaz' });
  const lane = page.getByRole('region', { name: 'Zakaz', exact: true });
  await card.dragTo(lane);
  await expect(orderWindow(page)).toContainText('E2E Doska Zakaz uchun mahsulot tanlang');
  await page.keyboard.press('Escape');
  await expect(orderWindow(page)).toHaveCount(0);
  await expect(lane.locator('[data-lead]')).toHaveCount(0);
  await card.dragTo(lane);
  await placeOrder(page, { total: '400000' });
  await expect(lane.locator('[data-lead]').filter({ hasText: 'E2E Doska Zakaz' })).toBeVisible();

  // "Vazifalar": the call ended with an order.
  await page.goto('/vazifalar?qongiroq=1');
  await page.getByRole('button', { name: 'Natija: E2E Vazifa Zakaz' }).click();
  await page
    .getByRole('dialog', { name: /E2E Vazifa Zakaz/ })
    .getByRole('button', { name: 'Zakaz', exact: true })
    .click();
  await placeOrder(page, { total: '400000' });
  await expect(page.getByRole('status').filter({ hasText: 'E2E Vazifa Zakaz → Zakaz' })).toBeVisible();
});

test('U31 talk: one column, own notes in their own colour, days as headings, one filter', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await newLeadCard(page, 'E2E Sardor Uchinchi', '97 004 31 03');
  await writeNote(page, 'Operator izohi');
  await expect(talk(page).getByRole('heading', { level: 3, name: 'Bugun' })).toBeVisible();
  await expect(talk(page).getByText(/Lid keldi/)).toBeVisible();

  const filter = page.getByRole('button', { name: /^Nimani ko‘rsatish/ });
  await expect(filter).toContainText('Hammasi');
  await filter.click();
  const menu = page.getByRole('menu', { name: 'Nimani ko‘rsatish' });
  await expect(menu.getByRole('menuitemradio')).toHaveCount(5);
  await menu.getByRole('menuitemradio', { name: /^Izohlar/ }).click();
  await expect(menu).toHaveCount(0);
  await expect(filter).toContainText('Izohlar');
  await expect(talk(page).getByText(/Lid keldi/)).toHaveCount(0);
  await expect(talk(page).locator('[data-note-bubble="own"]')).toBeVisible();
});

test('U32 "@" names a colleague: the message reaches their "Xabarlar", they open the card, answer, and change nothing', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await newLeadCard(page, 'E2E Atmetka Mijoz', '97 004 31 11');
  const url = page.url();

  // "@" lists the colleagues with whose team they are in; Enter picks.
  await noteBox(page).pressSequentially('Eri telefon qilsa ulang @Ka');
  const people = page.getByRole('listbox', { name: 'Xodimlar' });
  await expect(people.getByRole('option')).toHaveCount(1);
  await expect(people.getByRole('option')).toContainText('ROP Bobur');
  await noteBox(page).press('Enter');
  await expect(noteBox(page)).toHaveValue('Eri telefon qilsa ulang @Kamola ');
  await noteBox(page).press('Enter');
  await expect(toast(page, 'Xabar ketdi: Kamola')).toBeVisible();

  // Kamola, not the owner: the unread mark, the message, the card.
  await login(page, 'operator2');
  const chat = page.getByRole('button', { name: /^Xabarlar/ });
  await expect(chat).toHaveAccessibleName(/ta yangi/);
  await chat.click();
  await page
    .getByRole('dialog', { name: 'Xabarlar' })
    .getByRole('button', { name: /^Dilnoza, operator.*E2E Atmetka Mijoz/ })
    .click();
  await expect(page).toHaveURL(new RegExp(new URL(url).pathname));
  const asked = talk(page).locator('[data-note-bubble="other"]').filter({ hasText: 'Eri telefon qilsa ulang' });
  await expect(asked).toBeInViewport();
  // Reading and answering is all: no stage, no task, no order.
  await expect(step(page, 'Ko‘tarmadi')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Buyurtma urish' })).toHaveCount(0);
  await expect(composer(page).getByRole('button', { name: 'Vazifa', exact: true })).toHaveCount(0);
  await expect(clientPane(page).getByRole('button', { name: /^Kiritish/ })).toHaveCount(0);

  await asked.getByRole('button', { name: /^Javob berish/ }).click();
  await expect(composer(page)).toContainText('Dilnozaga javob');
  await noteBox(page).press('End');
  await noteBox(page).pressSequentially('Xo‘p, ulayman');
  await noteBox(page).press('Enter');
  await expect(talk(page).getByText('Xo‘p, ulayman')).toBeVisible();

  // The owner sees the answer with the question quoted above it.
  await login(page);
  await page.goto(url);
  const answer = talk(page).locator('[data-note-bubble="other"]').filter({ hasText: 'Xo‘p, ulayman' });
  await expect(answer).toBeVisible();
  await expect(answer.getByTitle('O‘sha yozuvga o‘tish')).toContainText('Eri telefon qilsa ulang');
});

test('U36 tasks: a late one is red above the note box and in the talk, the others wait under "yana N ta"', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await page.goto('/vazifalar');
  await page
    .getByRole('region', { name: 'Muddati o‘tgan' })
    .getByRole('article')
    .first()
    .getByRole('link', { name: /^[^+]*$/ })
    .first()
    .click();
  const late = taskLines(page).first();
  await expect(late).toHaveAttribute('data-due', 'overdue');
  await expect(late).toContainText('kechikdi');
  await expect(talk(page).locator('[data-late]').first()).toContainText(/kechikdi/);
  await addTask(page, 'E2E sokin vazifa');
  const calm = taskLines(page).filter({ hasText: 'E2E sokin vazifa' });
  await expect(calm).toHaveCount(0);
  await allTasks(page, calm);
  await expect(calm).toHaveAttribute('data-due', 'later');
  const bg = (l: typeof calm) => l.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(await bg(calm)).not.toBe(await bg(late));
  await calm.getByRole('button', { name: 'Vazifani yopish' }).click();
  await page
    .getByRole('form', { name: /E2E sokin vazifa/ })
    .getByRole('button', { name: 'Yopish', exact: true })
    .click();
  await expect(talk(page).locator('[data-task-log="done"]').filter({ hasText: 'E2E sokin vazifa' })).toBeVisible();
  await expect(calm).toHaveCount(0);
});

test('U36 task time: a day from the small calendar, an hour typed by hand, a clear error, Esc step by step', async ({
  page,
}) => {
  await page.setViewportSize({ width: 860, height: 720 });
  await login(page);
  await newLeadCard(page, 'E2E Soat Yozish', '97 004 36 01');
  await noteBox(page).fill('Chala izoh');
  await page.keyboard.press('Escape');
  await composer(page).getByRole('button', { name: 'Vazifa', exact: true }).click();
  const form = page.getByRole('form', { name: 'Yangi vazifa' });
  await expect(form.getByLabel('Vazifa', { exact: true })).toBeFocused();
  await expect(form.getByLabel('Vazifa', { exact: true })).toHaveValue('Qayta qo‘ng‘iroq');

  const time = form.getByLabel('Soat', { exact: true });
  await time.fill('25:70');
  await form.getByRole('button', { name: 'Qo‘yish' }).click();
  await expect(form.getByRole('alert')).toHaveText('Soatni 10:30 kabi yozing');
  await time.click();
  const hours = form.getByRole('group', { name: 'Tayyor soatlar' });
  await expect(hours).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Escape');
  await expect(hours).toHaveCount(0);
  await expect(form).toBeVisible();

  await form.getByRole('button', { name: /^Kun:/ }).click();
  const calendar = page.getByRole('dialog', { name: 'Sana tanlash' });
  await expect(calendar).toBeInViewport({ ratio: 1 });
  await calendar.getByRole('button', { name: 'Keyingi oy' }).click();
  await calendar.getByRole('button', { name: /^15-/ }).click();
  await expect(form.getByRole('button', { name: /^Kun:/ })).toContainText(/^15-/);
  await time.fill('1430');
  await form.getByRole('button', { name: 'Qo‘yish' }).click();
  await expect(form).toHaveCount(0);
  await expect(talk(page).locator('[data-task-log="set"]')).toContainText(/15-.*14:30/);
  // The note that was begun is still there.
  await expect(noteBox(page)).toHaveValue('Chala izoh');
});

test('U36 closing a call: "Ko‘tarmadi" offers an hour later, the talk keeps the result, the stage stays', async ({
  page,
}) => {
  await login(page);
  await newLeadCard(page, 'E2E Natija Yozish', '97 004 36 02');
  await taskLines(page).first().getByRole('button', { name: 'Vazifani yopish' }).click();
  const form = page.getByRole('form', { name: /^Vazifani yopish/ });
  // The only task of an open lead: a next call is needed.
  await expect(form.getByRole('button', { name: 'Kerak emas' })).toHaveCount(0);
  await expect(form.getByRole('button', { name: 'Ertaga' })).toHaveAttribute('aria-pressed', 'true');
  await form.getByRole('button', { name: 'Ko‘tarmadi' }).click();
  await expect(form.getByRole('button', { name: '+1 soat' })).toHaveAttribute('aria-pressed', 'true');
  await form.getByLabel('Vazifa izohi').fill('Band ekan');
  await form.getByRole('button', { name: 'Yopish', exact: true }).click();
  await expect(toast(page, 'Vazifa yopildi. Keyingisi')).toBeVisible();
  const done = talk(page).locator('[data-task-log="done"]');
  await expect(done).toContainText('Ko‘tarmadi');
  await expect(done).toContainText('Band ekan');
  await expect(done).toContainText('Keyingi qo‘ng‘iroq:');
  await expect(stageNow(page)).toContainText('Yangi lead');

  // Moved to another time: also in the talk.
  await taskLines(page).first().getByRole('button', { name: 'Vazifani ko‘chirish' }).click();
  await page
    .getByRole('form', { name: /^Vazifani ko‘chirish/ })
    .getByRole('button', { name: 'Ko‘chirish', exact: true })
    .click();
  await expect(talk(page).locator('[data-task-log="moved"]')).toContainText('ertaga 10:00');

  // Atkaz closes the tasks; the way back to work is right there.
  await step(page, 'Atkaz').click();
  await stageForm(page).getByRole('button', { name: 'Qimmat' }).click();
  await expect(page.getByText('Mijoz Atkazda, vazifalari yopildi')).toBeVisible();
  const again = page.getByRole('button', { name: 'Ishga qaytarish' });
  if (await again.count()) {
    await again.click();
    await expect(stageForm(page)).toBeVisible();
  }
});

test('U36 talk: fields filled in one after another are one box; search finds words', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await newLeadCard(page, 'E2E Ketma Ket', '97 004 36 03');
  const pane = clientPane(page);
  const fill = async (label: string, value: string) => {
    await pane.getByRole('button', { name: new RegExp(`Kiritish: ${label}`) }).click();
    await pane.getByLabel(label, { exact: true }).fill(value);
    await pane.getByLabel(label, { exact: true }).press('Enter');
    await expect(pane.getByLabel(label, { exact: true })).toHaveCount(0);
  };
  await fill('Muammosi', 'Qon bosimi, 4 yil');
  await fill('Ko‘cha, uy', 'Navoiy 12');
  const box = talk(page).locator('[data-change="data"]');
  await expect(box).toHaveCount(1);
  await expect(box).toContainText('Siz 2 ta maydonni o‘zgartirdingiz');
  await expect(box).toContainText(/Kiritilmagan → .*Navoiy 12/);
  // A health answer never gets into the history, only that it changed.
  await expect(box).toContainText('Muammosi');
  await expect(box).not.toContainText('Qon bosimi');

  await writeNote(page, 'Narxini so‘radi');
  await page.getByRole('button', { name: 'Chatdan qidirish' }).click();
  await page.getByRole('searchbox', { name: 'Chatdan qidirish' }).fill("so'radi");
  await expect(talk(page).getByText('Narxini so‘radi')).toBeVisible();
  await expect(box).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(box).toHaveCount(1);
});

test('U36 illness pages: opens by the problem, a number is explained, search by complaint, answers are kept', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await newLeadCard(page, 'E2E Kasallik Sahifa', '97 004 36 04');
  const pane = clientPane(page);
  await pane.getByRole('button', { name: /Kiritish: Muammosi/ }).click();
  await pane.getByLabel('Muammosi', { exact: true }).fill('Bosimi baland');
  await pane.getByLabel('Muammosi', { exact: true }).press('Enter');
  await expect(pane.getByText('Bosimi baland')).toBeVisible();

  await cardTab(page, 'Kasallik skriptlari').click();
  await expect(page.getByRole('heading', { name: 'Yuqori qon bosimi' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Sog‘lom' })).toBeVisible();
  await page.getByLabel('Bosimning yuqori raqami').fill('185');
  await expect(page.getByRole('region', { name: 'Bosqichlari' }).getByRole('status')).toHaveText(/^Juda baland/);

  const call = page.getByRole('complementary', { name: 'Qo‘ng‘iroqda' });
  const first = call.getByPlaceholder('Javobi').first();
  await first.fill('150/95');
  await first.blur();
  await cardTab(page, 'Umumiy chat').click();
  await expect(talk(page).getByText('Kasallik savollari')).toBeVisible();
  await expect(talk(page).getByText('150/95')).toHaveCount(0);
  await page.reload();
  await cardTab(page, 'Kasallik skriptlari').click();
  await expect(first).toHaveValue('150/95');

  // An empty allergy is asked from here: the answer opens in the client panel.
  await call.getByRole('button', { name: /^Allergiyasi bormi/ }).click();
  await expect(pane.getByLabel('Allergiya', { exact: true })).toBeVisible();

  await page.getByRole('searchbox', { name: 'Belgi bo‘yicha izlash' }).fill('hansirash');
  await page
    .getByRole('button', { name: /^Temir tanqisligi/ })
    .last()
    .click();
  await expect(page.getByRole('heading', { name: 'Temir tanqisligi anemiyasi' })).toBeVisible();

  for (const width of [860, 375]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await sideways(page), `${width}px`).toBeLessThanOrEqual(0);
  }
});

test('U37 illness: signs and the stage are marked for the client, a product is advised and chosen', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await newLeadCard(page, 'E2E Belgi Bosqich', '97 004 37 01');
  const pane = clientPane(page);
  await cardTab(page, 'Kasallik skriptlari').click();
  const groups = page.getByRole('group', { name: 'Kasallik turlari' });
  await expect(groups.getByRole('button')).toHaveCount(7);
  await groups.getByRole('button', { name: 'Qand, qon' }).click();
  await page.getByRole('group', { name: 'Kasalliklar' }).getByRole('button', { name: 'Temir tanqisligi' }).click();
  await expect(page.getByRole('heading', { name: 'Temir tanqisligi anemiyasi' })).toBeVisible();
  // Nobody takes the text for a doctor's word.
  await expect(page.getByText('Taxminiy', { exact: true }).first()).toBeVisible();

  await page.getByRole('button', { name: 'Zo‘riqqanda hansirash' }).click();
  const stages = page.getByRole('region', { name: 'Bosqichlari' });
  await stages.getByRole('button').nth(1).click();
  await expect(stages.getByRole('button').nth(1)).toHaveAttribute('aria-pressed', 'true');
  // Seen in the client panel at once, and after a reload.
  const row = pane.locator('[data-illness="temir"]');
  await expect(row).toContainText('Zo‘riqqanda hansirash');
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await page.reload();
  await expect(row).toContainText('Zo‘riqqanda hansirash');
  // The history tells that it changed, never what was said.
  await expect(talk(page).getByText('Kasalligi, belgilari')).toBeVisible();
  await expect(talk(page).getByText('Zo‘riqqanda hansirash')).toHaveCount(0);
  // The row in the panel leads back to the page of this illness.
  await row.click();
  await expect(page.getByRole('button', { name: 'Zo‘riqqanda hansirash', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(groups.getByRole('button', { name: 'Shu mijoz' })).toHaveAttribute('aria-pressed', 'true');

  // High blood pressure: Omega may fit; one press puts it into the card.
  await groups.getByRole('button', { name: 'Yurak, tomir' }).click();
  await page.getByRole('group', { name: 'Kasalliklar' }).getByRole('button', { name: 'Qon bosimi' }).click();
  const products = page.getByRole('region', { name: 'Qaysi mahsulot to‘g‘ri keladi?' });
  const omega = products.locator('[data-verdict="fit"]').filter({ hasText: 'Omega' });
  await omega.getByRole('button', { name: 'Shuni tanlash' }).click();
  await expect(omega.getByText('Kartada tanlangan')).toBeVisible();
  await expect(pane.getByText(/Omega/)).toBeVisible();

  for (const width of [860, 375]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await sideways(page), `${width}px`).toBeLessThanOrEqual(0);
  }
});

test('U31 note box: the focus shows on the whole pill, not as a box around the text', async ({ page }) => {
  await login(page);
  await newLeadCard(page, 'E2E Sardor Beshinchi', '97 004 31 07');
  const edge = () => composer(page).evaluate((el) => getComputedStyle(el).boxShadow);
  const calm = await edge();
  await page.keyboard.press('n');
  await expect(noteBox(page)).toBeFocused();
  expect(await noteBox(page).evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('none');
  await expect.poll(edge).not.toBe(calm);
});

test('U32 client panel: another contact, the address from lists, answers in place', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await login(page);
  await newLeadCard(page, 'E2E Sardor To‘rtinchi', '97 004 31 04');
  const pane = clientPane(page);

  // Another contact: a name and a whole number.
  await pane.getByRole('button', { name: 'Kontakt qo‘shish' }).click();
  const form = pane.getByRole('form', { name: 'Yangi kontakt' });
  await form.getByLabel('Ismi').fill('Aziz, eri');
  await form.getByLabel('Telefon raqami').fill('97 004');
  await form.getByRole('button', { name: 'Saqlash' }).click();
  await expect(form.getByRole('alert')).toHaveText('Raqamni to‘liq yozing');
  await form.getByLabel('Telefon raqami').fill('97 004 31 05');
  await form.getByRole('button', { name: 'Saqlash' }).click();
  await expect(form).toHaveCount(0);
  await expect(pane.getByText('+998 97 004 31 05')).toBeVisible();
  await expect(pane.getByRole('link', { name: 'Qo‘ng‘iroq qilish: Aziz, eri' })).toHaveAttribute(
    'href',
    /998970043105$/,
  );
  // The client is found by that number too.
  await pane.getByRole('button', { name: 'O‘zgartirish: Aziz, eri' }).click();
  await pane.getByRole('form', { name: 'Kontakt: Aziz, eri' }).getByRole('button', { name: 'O‘chirish' }).click();
  await expect(pane.getByText('+998 97 004 31 05')).toHaveCount(0);

  // The address: region, then its districts, then the street.
  await pane.getByRole('button', { name: 'Viloyat: tanlanmagan' }).click();
  await expect(pane.getByRole('group', { name: 'Joylar' }).getByRole('button')).toHaveCount(14);
  await pane.getByRole('button', { name: /^Qashqadaryo/ }).click();
  await pane.getByRole('button', { name: 'Koson tumani' }).click();
  await expect(pane.getByLabel('Ko‘cha, uy')).toBeFocused();
  await pane.getByLabel('Ko‘cha, uy').fill('Mustaqillik 12');
  await pane.getByLabel('Ko‘cha, uy').press('Enter');
  await expect(pane.getByRole('button', { name: 'Shahar, tuman: Koson tumani' })).toBeVisible();
  // Typed letters look everywhere at once.
  await pane.getByRole('button', { name: 'Shahar, tuman: Koson tumani' }).click();
  await pane.getByLabel('Shahar yoki tumanni qidirish').fill('nukus');
  await pane.getByRole('button', { name: /Nukus shahri/ }).click();
  await expect(pane.getByRole('button', { name: 'Viloyat: Qoraqalpog‘iston' })).toBeVisible();
  await page.keyboard.press('Escape');

  await pane.getByRole('button', { name: 'Kiritish: Allergiya' }).click();
  await expect(pane.getByLabel('Allergiya')).toBeFocused();
  await pane.getByLabel('Allergiya').fill('Yo‘q');
  await pane.getByLabel('Allergiya').press('Enter');
  // The next answer does not wait for the one before, and neither of them blinks away.
  await pane.getByRole('button', { name: 'Kiritish: Surunkali kasallik' }).click();
  await pane.getByLabel('Surunkali kasallik').fill('Qandli diabet');
  await pane.getByLabel('Surunkali kasallik').press('Enter');
  await expect(pane.getByRole('button', { name: 'Yo‘q', exact: true })).toBeVisible();
  await expect(pane.getByRole('button', { name: 'Qandli diabet' })).toBeVisible();
  await expect(pane.locator('[aria-busy="true"]')).toHaveCount(0);
  await page.reload();
  await expect(pane.getByRole('button', { name: 'Yo‘q', exact: true })).toBeVisible();
  await expect(pane.getByRole('button', { name: 'Qandli diabet' })).toBeVisible();
  await expect(pane.getByRole('button', { name: 'Viloyat: Qoraqalpog‘iston' })).toBeVisible();
});

test('U32 scripts: the admin writes one in Sozlamalar, the operator reads it by the client’s name', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page, 'admin');
  await page.goto('/sozlamalar');
  const box = page.getByRole('region', { name: 'Kasallik skriptlari' });
  await box.getByRole('button', { name: /qo‘shish/i }).click();
  const form = page.getByRole('dialog', { name: /skript/i });
  await form.getByLabel(/Kasallik/).fill('E2E Shamollash');
  await form.getByLabel(/Salomlashish/).fill('Assalomu alaykum, {ism}!');
  await form.getByLabel(/So‘rang/).fill('Qachondan beri?\nQancha tez-tez?');
  await form.getByRole('button', { name: 'Saqlash' }).click();
  await expect(form).toBeHidden();
  await expect(box.getByText('E2E Shamollash')).toBeVisible();

  await login(page);
  await demoCard(page);
  await cardTab(page, 'Kasallik skriptlari').click();
  const list = page.getByRole('region', { name: 'Suhbat va ishlar' });
  // The one for this client's problem is open already.
  await expect(list.getByRole('button', { name: /Qon bosimi.*shu mijoz/ })).toHaveAttribute('aria-pressed', 'true');
  await list.getByRole('button', { name: 'Boshqa', exact: true }).click();
  await list.getByRole('button', { name: 'E2E Shamollash' }).click();
  await expect(list).toContainText('Assalomu alaykum, Madina opa!');
  await expect(list).toContainText('Qancha tez-tez?');
});

test('U31 phone: stages, the client, the talk; every part of the card fits the screen', async ({ page }) => {
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await login(page);
    await demoCard(page);
    // The current stage is in sight at once, although the row of stages is longer than the screen.
    await expect(stageNow(page)).toBeInViewport({ ratio: 0.9 });
    const y = async (l: ReturnType<Page['locator']>) => (await boxOf(l)).y;
    expect(await y(stageNow(page))).toBeLessThan(await y(clientPane(page)));
    expect(await y(clientPane(page))).toBeLessThan(await y(talk(page)));
    expect(await sideways(page), `${width}px`).toBeLessThanOrEqual(0);

    await step(page, 'Atkaz').click();
    const b = await boxOf(stageForm(page));
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(width);
    await page.keyboard.press('Escape');

    for (const name of ['Ma’lumot', 'Kasallik skriptlari', 'Zakazlar', 'Umumiy chat'] as const) {
      await cardTab(page, name).click();
      expect(await sideways(page), `${name} ${width}px`).toBeLessThanOrEqual(0);
    }
    await clientPane(page).getByRole('button', { name: 'Buyurtma urish' }).click();
    await expect(orderWindow(page)).toBeVisible();
    expect(await sideways(page), `zakaz ${width}px`).toBeLessThanOrEqual(0);
    await orderWindow(page).getByRole('button', { name: 'Yopish' }).click();
  }
});
