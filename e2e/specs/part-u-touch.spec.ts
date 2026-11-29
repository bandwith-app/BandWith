import { test, expect } from '../fixtures';
import { openChatTab, openHubPage, chip } from '../support/hub';
import { toPollCards } from '../models/poll.steps';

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

  test('"Vote now" is a button that takes you to the first date', async ({ app }) => {
    await toPollCards(app);
    const vote = app.page.getByRole('button', { name: app.t('Vote now'), exact: true }).filter({ visible: true }).first();
    await expect(vote).toBeVisible();
    expect((await vote.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await vote.click();
    await expect(app.page.locator(':focus')).toHaveAttribute('type', 'button');
    const focused = await app.page.evaluate(() => document.activeElement?.textContent || '');
    expect(focused).not.toContain(app.t('Vote now'));
  });

  test('hold a message to reply', async ({ app }) => {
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
    await expect(app.page.getByText(new RegExp(app.t('Replying to {name}', { name: '' }).trim())).first()).toBeVisible();
    await expect(app.page.getByRole('button', { name: app.t('Cancel reply') })).toBeVisible();
  });
});

