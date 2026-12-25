import type { Locator } from '@playwright/test';
import { test, expect, type App } from '../fixtures';
import { openEvent, eventOption, openCreate, SEED } from '../support/flows';
import { EVENT_IDS } from '../support/event';

/**
 * Urgent 12-20: the quote editor's actions are never under the nav. On a
 * tablet in portrait the docked tab bar covered Cancel / Save / Save & share
 * of the quote editor opened from a gig's options (it did not hide the bar,
 * as every other full-screen composer does). Checked on every profile, for
 * every way the editor opens: a gig's options, Quotes, and a new quote.
 */
const GALA = '10000385-0000-4000-8000-000000000901';
const editor = (app: App) => app.page.locator('[data-wizard-type=quote]').filter({ visible: true }).last();

/**
 * Whole on screen, and the one thing a tap there reaches: nothing (a docked
 * nav) over its middle or its ends. Scrolled to first, as a hand would (the
 * Duo's laptop pose pins the actions to the Deck's bottom edge). Works for a
 * button still disabled (a new quote's Share before a date).
 */
async function tappable(app: App, button: Locator) {
  await expect(button).toBeVisible();
  await button.scrollIntoViewIfNeeded();
  await expect(button).toBeInViewport({ ratio: 1 });
  const covered = await button.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const cy = (r.top + r.bottom) / 2;
    const cx = (r.left + r.right) / 2;
    const pts = [[cx, cy], [cx, r.top + 4], [cx, r.bottom - 4], [r.left + r.height / 2, cy], [r.right - r.height / 2, cy]];
    const hit = pts.map(([x, y]) => document.elementFromPoint(x, y)).find((h) => !h || !(h === el || el.contains(h)));
    return hit === undefined ? null : hit ? `${hit.tagName}.${String(hit.className).slice(0, 80)}` : 'nothing';
  });
  expect(covered, 'covered by').toBeNull();
}

async function shot(app: App, name: string) {
  await app.settle();
  await app.page.screenshot({ path: `.urg-shots/${name}-${test.info().project.name}.png` });
}

test('@smoke the quote editor opened from a gig: Cancel, Save and Save & share can be tapped', async ({ app }) => {
  await app.editDb((db) => {
    db.events.find((e) => e.id === EVENT_IDS.wedding)!.status = 'tentative';
  });
  await openEvent(app, SEED.wedding);
  await eventOption(app, 'Edit quote');
  await expect(editor(app)).toBeVisible();
  await app.settle();
  for (const name of ['Cancel', 'Save', 'Save & share']) {
    await tappable(app, editor(app).getByRole('button', { name: app.t(name), exact: true }).filter({ visible: true }).last());
  }
  await shot(app, 'quote-editor-from-gig');
});

test('@smoke the quote editor opened from Quotes: Cancel, Save and Save & share can be tapped', async ({ app }) => {
  await app.page.evaluate((id) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'quotes', quoteId: id } })), GALA);
  const edit = app.page.getByRole('button', { name: app.t('Edit quote'), exact: true }).filter({ visible: true }).first();
  await expect(edit).toBeVisible();
  await app.settle();
  await edit.click();
  await expect(editor(app)).toBeVisible();
  await app.settle();
  for (const name of ['Cancel', 'Save', 'Save & share']) {
    await tappable(app, editor(app).getByRole('button', { name: app.t(name), exact: true }).filter({ visible: true }).last());
  }
  await shot(app, 'quote-editor-from-quotes');
});

test('@smoke a new quote: its actions can be tapped', async ({ app }) => {
  await openCreate(app, 'New quote');
  await expect(editor(app)).toBeVisible();
  await app.settle();
  // A phone (and the Duo) has one page with Save draft on top and Preview & send
  // below; a tablet opens the composer, whose Share / Preview & send end the live PDF.
  const share = (await editor(app).getByRole('button', { name: app.t('Share'), exact: true }).filter({ visible: true }).count()) > 0;
  for (const name of [share ? 'Share' : 'Save draft', 'Preview & send']) {
    await tappable(app, editor(app).getByRole('button', { name: app.t(name), exact: true }).filter({ visible: true }).last());
  }
  await shot(app, 'quote-editor-new');
});
