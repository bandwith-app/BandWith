import { expect, test } from '../fixtures';
import { DUO_BOOK, DUO_CLOSED_P } from '../support/devices';
import { openMoneyPage } from '../support/money';
import { textZoom } from '../support/textZoom';

/**
 * Owner 12-30, on an iPad: Money opened from Home was a narrow block in the middle, with no list on the left.
 * It is a page like the others: its parts are the list, the one picked stands beside it.
 */
const TWO = ['ipad-landscape', 'duo-book', 'desktop'];
const shot = async (page: import('@playwright/test').Page, name: string) => {
  if (process.env.POINT_SHOTS) await page.screenshot({ path: `${process.env.POINT_SHOTS}/${name}-${test.info().project.name}.png` });
};

test('Money is a list with its page beside it, and every row opens there @smoke @desktop', async ({ app }) => {
  test.skip(!TWO.includes(test.info().project.name), 'two columns only');
  const { page } = app;
  await app.open();
  await openMoneyPage(app);
  const list = page.getByTestId('money-page');
  await expect(list).toBeVisible();
  const rows = list.locator('[data-testid^="money-row-"]');
  await expect(rows.first()).toBeVisible();
  await app.settle();
  // One is open from the start: a client owes.
  await expect(page.getByTestId('money-row-owing')).toHaveAttribute('aria-current', 'true');
  const ids = await rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!));
  expect(ids).toEqual(['owing', 'payouts', 'mine', 'year', 'months', 'flow', 'profit', 'types', 'musicians', 'exports'].map((x) => `money-row-${x}`));
  const width = page.viewportSize()!.width;
  for (const id of ids) {
    const row = page.getByTestId(id);
    await row.scrollIntoViewIfNeeded();
    const title = (await row.locator('span').filter({ hasText: /\S/ }).nth(1).innerText()).trim();
    await row.click();
    await app.settle();
    await expect(row).toHaveAttribute('aria-current', 'true');
    await expect(rows.filter({ has: page.locator('xpath=self::*[@aria-current="true"]') })).toHaveCount(1);
    const pane = page.locator('.bw-pane-detail').filter({ visible: true }).last();
    await expect(pane.getByRole('heading', { level: 1 })).toHaveText(title, { ignoreCase: true });
    const [r, p] = [(await row.boundingBox())!, (await pane.boundingBox())!];
    expect(r.x + r.width, `${id}: the list is left of its page`).toBeLessThanOrEqual(p.x + 1);
    expect(p.x + p.width, `${id}: the page reaches the right edge`).toBeGreaterThanOrEqual(width - 1);
    expect(p.width, `${id}: the page has room`).toBeGreaterThan(width * 0.38);
    await shot(page, `money-${id.replace('money-row-', '')}`);
  }
});

test('Money flow asked from elsewhere opens beside the list, and Back leaves Money @smoke @desktop', async ({ app }) => {
  test.skip(!TWO.includes(test.info().project.name), 'two columns only');
  const { page } = app;
  await app.open();
  await openMoneyPage(app);
  await page.getByTestId('money-row-flow').click();
  await app.settle();
  await expect(page.getByTestId('money-flow')).toBeVisible();
  // On the open Duo Back is in the bar of the other page.
  await page.getByRole('button', { name: app.t('Back'), exact: true }).filter({ visible: true }).first().click();
  await app.settle();
  await expect(page.getByTestId('money-page')).toHaveCount(0);
  await expect(page.getByTestId('money-flow')).toHaveCount(0);
});

test('one column: what is owed first, the rest under More tools @smoke @desktop', async ({ app }) => {
  test.skip(TWO.includes(test.info().project.name) || test.info().project.name === 'duo-laptop', 'one column only');
  const { page } = app;
  await app.open();
  await openMoneyPage(app);
  await expect(page.getByText(app.t('Clients owe you')).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByTestId('money-row-owing')).toHaveCount(0);
  await expect(page.getByTestId('money-open-flow').filter({ visible: true })).toHaveCount(1);
  await shot(page, 'money-one');
});

test('a month tapped in Money opens the Calendar on that month @smoke @desktop', async ({ app }) => {
  test.skip(!TWO.includes(test.info().project.name), 'two columns only');
  const { page } = app;
  await app.open();
  await openMoneyPage(app);
  await page.getByTestId('money-row-months').click();
  await app.settle();
  await page.getByTestId('money-pane').getByRole('button', { name: /Oct/ }).first().click();
  await app.settle();
  await expect(page.getByTestId('money-page')).toHaveCount(0);
  await expect(page.getByText(/October/i).filter({ visible: true }).first()).toBeVisible();
  await shot(page, 'money-month-tapped');
});

test('Money flow keeps what is typed when the tablet is turned, and Money opens again as it was @desktop', async ({ app }) => {
  test.skip(test.info().project.name !== 'ipad-landscape', 'a tablet, turned');
  const { page } = app;
  await app.open();
  await openMoneyPage(app);
  await page.getByTestId('money-row-flow').click();
  await app.settle();
  await page.getByRole('button', { name: app.t('Add transaction') }).filter({ visible: true }).first().click();
  await app.settle();
  const words = page.getByLabel(app.t('Description')).filter({ visible: true });
  await words.fill('Strings for Paper Boats');
  const wide = page.viewportSize()!;
  await page.setViewportSize({ width: wide.height, height: wide.width });
  await app.settle();
  await expect(words).toHaveValue('Strings for Paper Boats');
  await shot(page, 'money-flow-turned');
  await page.setViewportSize(wide);
  await app.settle();
  await expect(words).toHaveValue('Strings for Paper Boats');
  await page.getByLabel(app.t('Amount ({symbol})', { symbol: '$' })).filter({ visible: true }).fill('40');
  await page.getByRole('button', { name: app.t('Add income'), exact: true }).filter({ visible: true }).click();
  await app.settle();
  await expect(page.getByTestId('money-flow').getByText('Strings for Paper Boats').first()).toBeVisible();
  await expect(page.getByTestId('money-row-flow')).toHaveAttribute('aria-current', 'true');
});

test('turned upright with Money flow beside: the same page, and Back is Money @desktop', async ({ app }) => {
  test.skip(test.info().project.name !== 'ipad-landscape', 'a tablet, turned');
  const { page } = app;
  await app.open();
  await openMoneyPage(app);
  await page.getByTestId('money-row-flow').click();
  await app.settle();
  const wide = page.viewportSize()!;
  await page.setViewportSize({ width: wide.height, height: wide.width });
  await app.settle();
  await expect(page.getByRole('heading', { level: 1, name: app.t('Money flow') }).filter({ visible: true })).toHaveCount(1);
  await page.getByRole('button', { name: app.t('Back'), exact: true }).filter({ visible: true }).last().click();
  await app.settle();
  await expect(page.getByRole('heading', { name: app.t('Money flow') }).filter({ visible: true })).toHaveCount(0);
  await expect(page.getByText(app.t('Clients owe you')).filter({ visible: true }).first()).toBeVisible();
  // Sideways again it isn't Money flow that comes back by itself.
  await page.setViewportSize(wide);
  await app.settle();
  await page.getByTestId('money-row-year').click();
  await app.settle();
  await expect(page.getByTestId('money-flow')).toHaveCount(0);
  await expect(page.getByTestId('money-pane')).toBeVisible();
});

test('a gig opened from Money flow stays in front when the tablet is turned, and Back is Money flow @desktop', async ({ app }) => {
  test.skip(test.info().project.name !== 'ipad-landscape', 'a tablet, turned');
  const { page } = app;
  await app.open();
  await openMoneyPage(app);
  await page.getByTestId('money-row-flow').click();
  await app.settle();
  const wide = page.viewportSize()!;
  const upright = { width: wide.height, height: wide.width };
  await page.setViewportSize(upright);
  await app.settle();
  await page.locator('.bw-expanded-page').getByRole('button', { name: /Hudson Valley Wedding/ }).filter({ visible: true }).first().click();
  await app.settle();
  const gig = page.locator('.bw-event-detail, .bw-pane-detail').filter({ hasText: 'Hudson Valley Wedding' }).filter({ visible: true }).last();
  await expect(gig).toBeVisible();
  await shot(page, 'money-flow-gig-upright');
  await page.setViewportSize(wide);
  await app.settle();
  await expect(gig).toBeVisible();
  await shot(page, 'money-flow-gig-wide');
  await page.setViewportSize(upright);
  await app.settle();
  await expect(gig).toBeVisible();
  await page.keyboard.press('Escape');
  await app.settle();
  await expect(page.getByRole('heading', { level: 1, name: app.t('Money flow') }).filter({ visible: true })).toHaveCount(1);
  await page.keyboard.press('Escape');
  await app.settle();
  await expect(page.getByText(app.t('Clients owe you')).filter({ visible: true }).first()).toBeVisible();
});

/** Fifth walk: turning the tablet closed the sheet and lost what was typed, without a word. */
test('a sheet of Money, and My money, stay as they are when the tablet is turned, both ways @desktop', async ({ app }) => {
  test.skip(test.info().project.name !== 'ipad-landscape', 'a tablet, turned');
  const { page } = app;
  await app.open();
  await openMoneyPage(app);
  const wide = page.viewportSize()!;
  const upright = { width: wide.height, height: wide.width };
  const turn = async (to: typeof wide) => {
    await page.setViewportSize(to);
    await app.settle();
  };
  // Asking a client: words of the admin's own.
  await page.getByTestId('money-row-owing').click();
  await app.settle();
  await page.getByTestId('money-owing').getByRole('button', { name: new RegExp(`${app.t('Remind')}|${app.t('Request balance')}`) }).filter({ visible: true }).first().click();
  await app.settle();
  const sheet = page.locator('[role="dialog"]').filter({ has: page.locator('textarea') }).filter({ visible: true }).last();
  const note = sheet.locator('textarea').first();
  await note.fill('See you at the load-in');
  await turn(upright);
  await expect(note).toHaveValue('See you at the load-in');
  await shot(page, 'money-ask-turned');
  await turn(wide);
  await expect(note).toHaveValue('See you at the load-in');
  await page.reload();
  await app.settle();
  // Paying the musicians: asked upright, turned.
  await turn(upright);
  await openMoneyPage(app);
  await page.getByTestId('money-payouts').getByRole('button', { name: new RegExp(`^${app.t('Mark as sent')}`) }).first().click();
  await app.settle();
  const pay = page.getByRole('dialog', { name: app.t('Mark as sent?') }).filter({ visible: true }).last();
  await expect(pay).toBeVisible();
  await turn(wide);
  await expect(pay).toBeVisible();
  await turn(upright);
  await expect(pay).toBeVisible();
  await page.reload();
  await app.settle();
  // My money on another year.
  await openMoneyPage(app);
  await page.getByTestId('money-mine').getByRole('button').first().click();
  await app.settle();
  const year = page.getByRole('button', { name: '2025', exact: true }).filter({ visible: true }).last();
  const picked = async () => (await year.getAttribute('aria-pressed')) ?? (await year.getAttribute('aria-checked')) ?? (await year.getAttribute('aria-selected'));
  await year.click();
  await app.settle();
  expect(await picked()).toBe('true');
  await turn(wide);
  await expect(page.getByTestId('money-row-mine')).toHaveAttribute('aria-current', 'true');
  expect(await picked()).toBe('true');
  await shot(page, 'money-mine-turned-wide');
  await turn(upright);
  expect(await picked()).toBe('true');
  await shot(page, 'money-mine-turned-upright');
  await page.keyboard.press('Escape');
  await app.settle();
  await expect(page.getByText(app.t('Clients owe you')).filter({ visible: true }).first()).toBeVisible();
  // Closed, it doesn't come back over the page; beside the list the last one read stands, as in every list.
  await expect(page.getByTestId('money-page')).toBeVisible();
  await turn(wide);
  await expect(page.locator('[data-testid^="money-row-"][aria-current="true"]')).toHaveCount(1);
});

test('a part read beside the list is open and in sight when the tablet is turned or the Duo folded @desktop', async ({ app }) => {
  const name = test.info().project.name;
  test.skip(!['ipad-landscape', 'duo-book'].includes(name), 'two columns, then one');
  const { page } = app;
  await app.open();
  await openMoneyPage(app);
  await page.getByTestId('money-row-musicians').click();
  await app.settle();
  const wide = page.viewportSize()!;
  const duo = name === 'duo-book';
  const fold = (r: unknown, w: number, h: number) =>
    page.evaluate(([x, vw, vh]) => (window as unknown as { __bwApplyRegions: (y: unknown) => void }).__bwApplyRegions({ ...(x as object), viewport: { w: vw, h: vh } }), [r, w, h] as const);
  const small = duo ? { width: 466, height: 678 } : { width: wide.height, height: wide.width };
  await page.setViewportSize(small);
  if (duo) await fold(DUO_CLOSED_P, small.width, small.height);
  await app.settle();
  const card = page.getByTestId('money-musicians').filter({ visible: true });
  await expect(card.getByRole('button', { expanded: true }).first()).toBeInViewport();
  await shot(page, 'money-musicians-turned');
  await page.setViewportSize(wide);
  if (duo) await fold(DUO_BOOK, wide.width, wide.height);
  await app.settle();
  await expect(page.getByTestId('money-row-musicians')).toHaveAttribute('aria-current', 'true');
});

test('a card opened on one column is the part beside the list on two, and open again after; folded away, it is not @smoke', async ({ app }) => {
  const name = test.info().project.name;
  test.skip(!['ipad-portrait', 'duo-closed'].includes(name), 'one column, then two');
  const { page } = app;
  await app.open();
  await openMoneyPage(app);
  const small = page.viewportSize()!;
  const duo = name === 'duo-closed';
  const fold = (r: unknown, w: number, h: number) =>
    page.evaluate(([x, vw, vh]) => (window as unknown as { __bwApplyRegions: (y: unknown) => void }).__bwApplyRegions({ ...(x as object), viewport: { w: vw, h: vh } }), [r, w, h] as const);
  const big = duo ? { width: 951, height: 669 } : { width: small.height, height: small.width };
  const wide = async () => {
    await page.setViewportSize(big);
    if (duo) await fold(DUO_BOOK, big.width, big.height);
    await app.settle();
  };
  const narrow = async () => {
    await page.setViewportSize(small);
    if (duo) await fold(DUO_CLOSED_P, small.width, small.height);
    await app.settle();
  };
  const card = page.getByTestId('money-profit').filter({ visible: true });
  await card.getByRole('button').first().click();
  await app.settle();
  await wide();
  await expect(page.getByTestId('money-row-profit')).toHaveAttribute('aria-current', 'true');
  await narrow();
  await expect(card.getByRole('button', { expanded: true }).first()).toBeInViewport();
  await card.getByRole('button', { expanded: true }).first().click();
  await app.settle();
  await wide();
  await expect(page.getByTestId('money-row-profit')).not.toHaveAttribute('aria-current', 'true');
  // Two open, the last one folded away: the one still open.
  await narrow();
  const types = page.getByTestId('money-by-type').filter({ visible: true });
  await card.getByRole('button').first().click();
  await types.getByRole('button').first().click();
  await types.getByRole('button').first().click();
  await app.settle();
  await wide();
  await expect(page.getByTestId('money-row-profit')).toHaveAttribute('aria-current', 'true');
});

test.describe('the largest text, in French', () => {
  test.use({ lang: 'fr' });
  test('the names of six months stand apart, all on the card @smoke', async ({ app }) => {
    const { page } = app;
    await textZoom(page, 2);
    await app.open();
    await openMoneyPage(app);
    if (['ipad-landscape', 'duo-book'].includes(test.info().project.name)) await page.getByTestId('money-row-months').click();
    const chart = page.getByTestId('money-cash-chart').filter({ visible: true });
    if (!(await chart.locator('[data-held-size]').first().isVisible().catch(() => false))) await chart.getByRole('button').first().click();
    await app.settle();
    const box = (await chart.boundingBox())!;
    const names = await chart.locator('[data-held-size]').evaluateAll((els) => els.map((el) => { const r = document.createRange(); r.selectNodeContents(el); const b = r.getBoundingClientRect(); return [b.left, b.right]; }));
    expect(names).toHaveLength(6);
    names.forEach(([l, r], i) => {
      expect(r).toBeLessThanOrEqual(box.x + box.width);
      if (i) expect(l - names[i - 1][1]).toBeGreaterThanOrEqual(4);
    });
    await shot(page, 'money-months-large');
  });
});
