import type { Page } from '@playwright/test';
import {
  cardTab,
  clientPane,
  composer,
  expect,
  login,
  newLeadCard,
  noteBox,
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

test('U31 top row: stages as arrows, Atkaz, Spam, Chat and the place in the list on one line', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await page.goto('/lidlar?view=list&etap=callback');
  await page.locator('tbody tr').first().getByRole('link').first().click();
  const steps = page.getByRole('group', { name: 'Etaplar' }).getByRole('button');
  await expect(steps).toHaveCount(6);
  for (const [i, name] of [
    'Yangi lead',
    'Ko‘tarmadi',
    'Maslahatlashadi',
    'Qayta aloqa',
    'Most zakaz',
    'Zakaz',
  ].entries())
    await expect(steps.nth(i)).toContainText(name);
  await expect(stageNow(page)).toHaveCount(1);
  await expect(stageNow(page)).toContainText(/Qayta aloqa\s*\d+ (daq|soat|kun)/);

  for (const width of [1920, 1440, 1366]) {
    await page.setViewportSize({ width, height: 768 });
    const row = [
      page.getByRole('link', { name: 'Lidlarga qaytish' }),
      steps.first(),
      steps.last(),
      step(page, 'Atkaz'),
      step(page, 'Spam'),
      header(page).getByRole('button', { name: /^Chat/ }),
      page.getByRole('link', { name: 'Keyingi lid' }),
    ];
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
  await expect(total).toHaveText('0 so‘m');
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
  await expect(total).toHaveText('1 600 000 so‘m');
  // The price table is one press away; the price can still be typed by hand.
  await w.getByRole('button', { name: 'Narx jadvalida 950 000 so‘m' }).click();
  await expect(total).toHaveText('950 000 so‘m');
  await w.getByRole('button', { name: 'Qo‘shish: AJR Sedana Kids' }).click();
  await w.getByLabel('Narxi: AJR Sedana Kids').fill('300000');
  await expect(total).toHaveText('1 250 000 so‘m');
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
  await expect(mine).toContainText('1 250 000 so‘m');
  await expect(mine).toContainText('AJR Sedana Women × 4');
  await expect(mine).toContainText('Toshkent, Chilonzor 9');
  await expect(mine.getByRole('button', { name: 'Kuryerga berish' })).toBeVisible();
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

  // The owner sees the answer under the question.
  await login(page);
  await page.goto(url);
  const answer = talk(page).locator('[data-note-bubble="other"]').filter({ hasText: 'Xo‘p, ulayman' });
  await expect(answer).toBeVisible();
  const mine = talk(page).locator('[data-note-bubble="own"]').filter({ hasText: 'Eri telefon' });
  expect((await boxOf(answer)).x).toBeGreaterThan((await boxOf(mine)).x + 20);
});

test('U31 tasks: late ones red, the others calm, two in a line', async ({ page }) => {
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
  const late = taskLines(page).filter({ hasText: 'Kechikkan:' }).first();
  await expect(late).toHaveAttribute('data-due', 'overdue');
  await composer(page).getByRole('button', { name: 'Vazifa', exact: true }).click();
  await composer(page).getByRole('button', { name: 'Ertaga 10:00' }).click();
  await page.getByLabel('Vazifa', { exact: true }).fill('E2E sokin vazifa');
  await page.getByLabel('Vazifa', { exact: true }).press('Enter');
  const calm = taskLines(page).filter({ hasText: 'E2E sokin vazifa' });
  await expect(calm).toHaveAttribute('data-due', 'later');
  const bg = (l: typeof calm) => l.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(await bg(calm)).not.toBe(await bg(late));
  // Late first, two side by side on a wide screen.
  const [first, second] = [await boxOf(taskLines(page).nth(0)), await boxOf(taskLines(page).nth(1))];
  await expect(taskLines(page).nth(0)).toHaveAttribute('data-due', 'overdue');
  expect(Math.abs(first.y - second.y)).toBeLessThanOrEqual(2);
  await calm.getByRole('button', { name: 'Vazifani yopish' }).click();
  await page
    .getByRole('form', { name: /E2E sokin vazifa/ })
    .getByRole('button', { name: 'Yopish', exact: true })
    .click();
  await expect(calm).toHaveCount(0);
});

test('U31 note box: the focus shows on the whole pill, not as a box around the text', async ({ page }) => {
  await login(page);
  await newLeadCard(page, 'E2E Sardor Beshinchi', '97 004 31 07');
  const edge = () => composer(page).evaluate((el) => getComputedStyle(el).borderTopColor);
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
  await form.getByLabel(/Kasallik/).fill('E2E Bosh og‘rig‘i');
  await form.getByLabel(/Salomlashish/).fill('Assalomu alaykum, {ism}!');
  await form.getByLabel(/So‘rang/).fill('Qachondan beri?\nQancha tez-tez?');
  await form.getByRole('button', { name: 'Saqlash' }).click();
  await expect(form).toBeHidden();
  await expect(box.getByText('E2E Bosh og‘rig‘i')).toBeVisible();

  await login(page);
  await demoCard(page);
  await cardTab(page, 'Kasallik skriptlari').click();
  const list = page.getByRole('region', { name: 'Suhbat va ishlar' });
  // The one for this client's problem is open already.
  await expect(list.getByRole('button', { name: /Qon bosimi.*shu mijoz/ })).toHaveAttribute('aria-pressed', 'true');
  await list.getByRole('button', { name: 'E2E Bosh og‘rig‘i' }).click();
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
