import type { Locator } from '@playwright/test';
import { test, expect, type App } from '../fixtures';
import { openEvent, eventDetail, SEED } from '../support/flows';

/**
 * Walk 8: EDIT on the stage plot near the bottom of a phone opened the editor below the fold, so only the layout tabs
 * seemed to change. An editor opens in sight, with the focus in it; one already in sight doesn't move.
 */

async function openRider(app: App) {
  await openEvent(app, SEED.wedding);
  if (await app.page.evaluate(() => document.documentElement.hasAttribute('data-bw-wide'))) {
    await app.page.getByRole('tab', { name: app.t('RIDER & STAGE') }).click();
    await app.settle();
    return;
  }
  const tile = eventDetail(app).getByRole('button', { name: `${app.t('OPEN')}: ${app.t('RIDER & STAGE')}` });
  const row = eventDetail(app).getByRole('button', { name: new RegExp(`^${app.t('Rider & stage')}`) });
  await tile.or(row).first().click();
  await app.settle();
}

const button = (app: App, name: string) => app.page.getByRole('button', { name: app.t(name), exact: true }).filter({ visible: true }).first();
const drawing = (app: App) => app.page.locator(`section[aria-label="${app.t('Stage plot')}"] [data-drawn]`).filter({ visible: true }).first();
/** Under the fixed header, whole; a drawing taller than what is left of the screen starts right under it. */
const inSight = (el: Locator) =>
  el.evaluate((node) => {
    const r = node.getBoundingClientRect();
    if (r.height > innerHeight - 100) return r.top >= 56 && r.top <= 120;
    return r.top >= 56 && r.bottom <= innerHeight;
  });
const focusIn = (el: Locator) => el.evaluate((node) => node.contains(document.activeElement) && document.activeElement !== document.body);

test('@smoke EDIT low on the screen: the plot editor comes into view, with the focus', async ({ app }) => {
  await openRider(app);
  const edit = button(app, 'Edit the stage plot');
  await edit.evaluate((b) => b.scrollIntoView({ block: 'end' }));
  await edit.click();
  await app.settle();
  await expect.poll(() => inSight(drawing(app))).toBe(true);
  expect(await focusIn(app.page.locator(`section[aria-label="${app.t('Stage plot')}"]`).filter({ has: app.page.locator('[data-drawn]'), visible: true }).last())).toBe(true);
});

test('@smoke EDIT with the plot in sight: nothing jumps', async ({ app }) => {
  await openRider(app);
  const edit = button(app, 'Edit the stage plot');
  // The title high up, the drawing under it whole (where the screen is tall enough).
  await edit.evaluate((b) => {
    b.scrollIntoView({ block: 'start' });
    let s = b.parentElement!;
    while (s.parentElement && !(s.scrollHeight > s.clientHeight && /auto|scroll/.test(getComputedStyle(s).overflowY))) s = s.parentElement;
    s.scrollTop -= 120;
  });
  await app.settle();
  test.skip(!(await inSight(drawing(app))), 'the screen is too short for the title and the drawing');
  const scrolled = () =>
    app.page.locator('[data-plot-top]').first().evaluate((n) => {
      let box = n.parentElement!;
      while (box.parentElement && !(box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
      return box.scrollTop;
    });
  const before = await scrolled();
  await edit.click();
  await app.settle();
  const moved = (await scrolled()) - before;
  // The editor's own fields push the drawing down: the page scrolls only when it would not have stayed whole.
  const room = await drawing(app).evaluate((n) => innerHeight - n.getBoundingClientRect().bottom);
  expect(Math.abs(moved) < 4 || room + moved < 0, `scrolled ${moved}, ${room} px under the drawing`).toBe(true);
});

for (const [name, heading] of [
  ['EDIT LIST', 'EDIT INPUT LIST'],
  ['Edit monitor mixes', 'MONITOR MIXES'],
  ['Edit who brings what', 'Who brings what'],
] as const) {
  test(`@smoke ${name}: its editor is in sight, with the focus`, async ({ app }) => {
    await openRider(app);
    const edit = button(app, name);
    await edit.evaluate((b) => b.scrollIntoView({ block: 'end' }));
    await edit.click();
    await app.settle();
    const editor = app.page.getByRole('dialog', { name: new RegExp(`${app.t(heading)}`, 'i') }).last();
    await expect(editor).toBeInViewport();
    await expect(editor.getByRole('heading').first()).toBeInViewport();
    await expect.poll(() => focusIn(editor)).toBe(true);
  });
}
