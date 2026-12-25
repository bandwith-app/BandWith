import { test, expect, type App } from '../fixtures';
import { openEvent, SEED } from '../support/flows';
import { openHubPage } from '../support/hub';
import { openRepertoire } from '../support/songs';

/**
 * Owner on the Duo in book pose (12-14): the pills in Band settings scroll
 * sideways and also slide up and down, "sciolte". overflow-x:auto makes
 * overflow-y auto too, and a chip's 44 px tap area (its ::after) pokes a few px
 * out of the row, so the row scrolled vertically. A sideways row never scrolls
 * vertically (a vertical drag on it moves the page, as before).
 */
const looseRows = (app: App) =>
  app.page.evaluate(() => {
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('body *')) {
      const cs = getComputedStyle(el);
      if (!['auto', 'scroll'].includes(cs.overflowX) || /\boverflow-y-/.test(el.className)) continue;
      // A row (a pane or sheet that scrolls both ways is not one).
      if (!el.getClientRects().length || el.clientHeight >= 120) continue;
      // A finger scrolls it vertically: overflow-y auto/scroll and taller content.
      const spare = el.scrollHeight - el.clientHeight;
      if (['auto', 'scroll'].includes(cs.overflowY) && spare > 0) out.push(`${el.getAttribute('aria-label') || el.className.slice(0, 60)} (+${spare}px)`);
    }
    return out;
  });

test('@smoke sideways rows never slide vertically: Band settings, Calendar, gig, Repertoire', async ({ app }) => {
  await openHubPage(app, 'Band settings');
  await expect(app.page.getByRole('group', { name: app.t('Pricing sections') }).first()).toBeVisible();
  expect(await looseRows(app), 'Band settings').toEqual([]);

  await app.open();
  await app.tab('Calendar');
  await app.settle();
  expect(await looseRows(app), 'Calendar').toEqual([]);

  // The gig's jump row (Overview · Setlist · Rider & stage · Money).
  await openEvent(app, SEED.gigToday);
  await app.settle();
  expect(await looseRows(app), 'gig').toEqual([]);

  await app.open();
  await openRepertoire(app);
  expect(await looseRows(app), 'Repertoire').toEqual([]);
});
