import { test, expect } from '../fixtures';
import { openChatTab, openHubPage, chip } from '../support/hub';
import { toPollCards, pollCard, reachable, actionItem } from '../models/poll.steps';
import { leaveBand, SEED } from '../support/flows';

/**
 * Part U · U1.6 touch targets: calendar days are 40 px, the small chips and
 * buttons reach a 44 px tap, "Vote now" on a poll is a real control, and a
 * chat message can be held to reply (the swipe stays).
 */

test('@smoke Calendar: every day of the month is a 40 px target', async ({ app }) => {
  await app.tab('Calendar');
  const today = app.page.locator('button[aria-current="date"]').filter({ visible: true }).first();
  await expect(today).toBeVisible();
  const box = await today.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(40);
  expect(box!.width).toBeGreaterThanOrEqual(32);
  await app.check('Calendar with 40 px days');
});

test('@smoke a small chip is a 44 px tap (Contracts tabs)', async ({ app }) => {
  await openHubPage(app, 'Contracts & docs');
  // On a tablet the filters are the hub's tabs, 44 px (top) or 52 px (rail) tall.
  const hubTab = app.page.locator('[data-bw-hub-shell]').getByRole('tab', { name: new RegExp(`^${app.t('All')}`) });
  if (await app.page.locator('[data-bw-hub-shell]').count()) {
    expect((await hubTab.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    return;
  }
  const all = chip(app, app.t('All')).filter({ visible: true }).first();
  await expect(all).toBeVisible();
  const hit = await all.evaluate((el) => {
    const a = getComputedStyle(el, '::after');
    return { h: el.getBoundingClientRect().height, top: parseFloat(a.top), bottom: parseFloat(a.bottom) };
  });
  expect(hit.h - hit.top - hit.bottom).toBeGreaterThanOrEqual(44);
});

test.describe('as member', () => {
  test.use({ role: 'member' });

  // Case 84 (Dec 20 feedback): it only scrolled to the dates, already on screen. It opens the vote.
  test('"Vote now" is a button that opens the vote', async ({ app }) => {
    await toPollCards(app);
    const vote = app.page.getByRole('button', { name: app.t('Vote now'), exact: true }).filter({ visible: true }).first();
    await expect(vote).toBeVisible();
    expect((await vote.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await vote.click();
    await expect(app.page.getByRole('dialog').filter({ hasText: app.t('Select the dates that work for you') }).last()).toBeVisible();
  });

  // Holding somebody else's message opens Reply and Report (314); a swipe still replies at once.
  test('hold a message, then Reply', async ({ app }) => {
    test.skip(!(await app.page.evaluate(() => matchMedia('(hover: none)').matches)), 'touch screens only');
    await openChatTab(app);
    await app.page.getByRole('button', { name: /^Velvet Static(,|$)/ }).first().click();
    const bubble = app.page.locator('[data-hold-reply]').filter({ hasText: '+1, then straight into September' }).first();
    await expect(bubble).toBeVisible();
    const b = (await bubble.boundingBox())!;
    const x = b.x + b.width / 2;
    const y = b.y + b.height / 2;
    await bubble.dispatchEvent('pointerdown', { clientX: x, clientY: y, pointerType: 'touch', button: 0, isPrimary: true });
    await app.page.waitForTimeout(700);
    await bubble.dispatchEvent('pointerup', { clientX: x, clientY: y, pointerType: 'touch', button: 0, isPrimary: true });
    await app.page.getByRole('button', { name: app.t('Reply'), exact: true }).filter({ visible: true }).click();
    await expect(app.page.getByText(new RegExp(app.t('Replying to {name}', { name: '' }).trim())).first()).toBeVisible();
    await expect(app.page.getByRole('button', { name: app.t('Cancel reply') })).toBeVisible();
  });
});

/**
 * U1.8: Deputy gigs. The answers (Yes / Not sure yet / No) stay at the bottom
 * of the screen while their gig card is on it, so a long card never hides them.
 */
test('@smoke Deputy gigs: the answers stay in reach at the bottom of the screen', async ({ app }) => {
  await leaveBand(app, true);
  const yes = app.page.getByRole('button', { name: app.t('Yes'), exact: true }).filter({ visible: true }).first();
  await expect(yes).toBeVisible({ timeout: 30_000 });
  const bar = yes.locator('xpath=ancestor::*[@data-deputy-answers][1]');
  await expect(bar).toHaveCSS('position', 'sticky');
  // Scroll the card's top out of sight: the bar is still on screen, above the bottom edge.
  const vh = app.page.viewportSize()!.height;
  const card = bar.locator('xpath=ancestor::article[1]');
  await card.evaluate((el) => {
    let p: HTMLElement | null = el.parentElement;
    while (p && !(p.scrollHeight > p.clientHeight && /(auto|scroll)/.test(getComputedStyle(p).overflowY))) p = p.parentElement;
    const scroller = p ?? (document.scrollingElement as HTMLElement);
    scroller.scrollBy(0, el.getBoundingClientRect().top + 40);
  });
  await app.page.waitForTimeout(300);
  const b = (await bar.boundingBox())!;
  expect(b.y + b.height).toBeLessThanOrEqual(vh);
  expect(b.y).toBeGreaterThanOrEqual(0);
  await app.check('Deputy gigs with the answer bar');
});

/**
 * Part U · U1.4 on the poll pads (StepPad, shared by the poll card, the vote
 * sheet and the Duo laptop's "Find a date"): the picked day is the inverse
 * surface with a check, never lime, in every posture.
 */
/** A pad's time, on either clock: "7 PM–10 PM" in English, "19:00–22:00" in the 24-hour languages. */
const SLOT_TIME = /\d{1,2}(?::\d{2})? ?[AP]M|\d{1,2}:\d{2}/;

test('@smoke poll pads: the picked day is inverse with a check, not lime', async ({ app }) => {
  await toPollCards(app);
  const card = pollCard(app, SEED.poll);
  if (!(await reachable(card.getByRole('button', { pressed: false })))) {
    // Duo Laptop: the poll opens "Find a date" from Home's list.
    await actionItem(app, SEED.poll).click();
    await app.settle();
  }
  // Laptop: "Find a date" (FoldSplit) lies over the vote sheet; its pads are the ones in reach.
  const split = app.page.locator('.bw-fold-split').filter({ visible: true }).last();
  const scope = (await card.isVisible()) ? card : (await split.count()) ? split : app.page;
  const free = scope.getByRole('button', { pressed: false, name: SLOT_TIME }).filter({ visible: true }).first();
  await free.click();
  await app.settle();
  const picked = scope.getByRole('button', { pressed: true, name: SLOT_TIME }).filter({ visible: true }).first();
  await expect(picked).toBeVisible();
  await expect(picked.locator('svg').first()).toBeAttached();
  const bg = await picked.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(bg, 'not lime').not.toBe('rgb(213, 251, 70)');
  await app.check('Poll pad picked');
});
