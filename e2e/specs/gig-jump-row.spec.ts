import { test, expect, type App } from '../fixtures';
import { openEvent, eventDetail, SEED } from '../support/flows';

/**
 * The gig page's jump row (phones: Overview · Money · Rider & stage · Setlist under the pinned bar)
 * follows the section on screen. 12-14 (owner): it lit RIDER & STAGE while SETLIST was in view.
 * Setlist is the last section, so at the bottom of the page its top never reaches the line under
 * the bar; and a tap on a chip whose section can't scroll up to the bar lit the one above it.
 */

const row = (app: App) => app.page.getByRole('navigation', { name: app.t('Gig workspace') });
const current = (app: App) => row(app).locator('button[aria-current="location"]');
const scroller = (app: App) => eventDetail(app).locator('.bw-ed-scroll').first();

async function openGig(app: App) {
  await openEvent(app, SEED.gigToday);
  await app.settle();
  // A phone layout only: tablets show the sections as tabs.
  test.skip((await eventDetail(app).getByRole('tablist', { name: app.t('Gig workspace') }).count()) > 0, 'Tablets: the sections are tabs.');
  // The row sits in the bar that pins once the hero has scrolled away.
  await scrollTo(app, 40);
  await expect(row(app)).toBeVisible();
}

const scrollTo = (app: App, where: 'top' | 'bottom' | number) =>
  scroller(app).evaluate((el, w) => {
    el.scrollTo({ top: w === 'top' ? 0 : w === 'bottom' ? el.scrollHeight : Number(w), behavior: 'auto' });
    el.dispatchEvent(new Event('scroll'));
  }, where);

/** Scroll so `title`'s section heading sits `at` (0–1) down the visible area under the pinned bar. */
const putTitle = (app: App, title: string, at: number) =>
  scroller(app).evaluate((el, [t, f]) => {
    const h = [...el.querySelectorAll('h2')].find((x) => x.firstChild?.textContent?.trim() === t) as HTMLElement;
    const bar = (document.querySelector('.bw-ed-pinned') as HTMLElement | null)?.offsetHeight ?? 0;
    const y = h.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
    el.scrollTo({ top: y - bar - (el.clientHeight - bar) * Number(f), behavior: 'auto' });
    el.dispatchEvent(new Event('scroll'));
  }, [title, at] as const);
/** Waits for the jump's smooth scroll to stop. */
const settled = async (app: App) => {
  await app.page.waitForTimeout(300); // let the smooth scroll start
  await expect.poll(async () => {
    const a = await scroller(app).evaluate((el) => el.scrollTop);
    await app.page.waitForTimeout(500);
    return (await scroller(app).evaluate((el) => el.scrollTop)) === a;
  }, { message: 'the page stops scrolling' }).toBe(true);
};

test.describe('the gig page jump row follows the section on screen', () => {
  test('at the bottom of the page Setlist is lit; near the top, Overview', async ({ app }) => {
    await openGig(app);
    await scrollTo(app, 'bottom');
    await expect(current(app)).toHaveText(app.t('SETLIST'));
    await scrollTo(app, 40);
    await expect(current(app)).toHaveText(app.t('OVERVIEW'));
  });

  test('Setlist is lit once its title is in the upper part of the screen, Rider & stage above it', async ({ app }) => {
    await openGig(app);
    // The owner's screen: Rider & stage's card going off the top, SETLIST and its songs filling the screen.
    await putTitle(app, app.t('SETLIST'), 0.3);
    await expect(current(app)).toHaveText(app.t('SETLIST'));
    // SETLIST's title still in the lower part of the screen: the section above it, Rider & stage.
    await putTitle(app, app.t('SETLIST'), 0.6);
    // (The demo setlist is long enough for the page to stop short of its end here.)
    expect(await scroller(app).evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop), 'room left below').toBeGreaterThan(2);
    await expect(current(app)).toHaveText(app.t('RIDER & STAGE'));
  });

  test('each chip, tapped, lights itself and stays lit (even a section the page can\'t scroll to the top)', async ({ app }) => {
    await openGig(app);
    for (const label of ['SETLIST', 'RIDER & STAGE', 'MONEY', 'SETLIST', 'RIDER & STAGE']) {
      await row(app).getByRole('button', { name: app.t(label), exact: true }).click();
      await expect(current(app), `after a tap on ${label}`).toHaveText(app.t(label));
      await settled(app);
      await expect(current(app), `${label} once the page settled`).toHaveText(app.t(label));
    }
  });

  test('a jump cut short (the page stops before the section) lets the row follow the page', async ({ app }) => {
    await openGig(app);
    await row(app).getByRole('button', { name: app.t('SETLIST'), exact: true }).click();
    // The reader stops the page on the way down, Rider & stage's title near the top of the screen.
    await putTitle(app, app.t('RIDER & STAGE'), 0.2);
    await settled(app);
    await expect(current(app)).toHaveText(app.t('RIDER & STAGE'));
  });

  test('after a tap, scrolling away (any way: finger, wheel, scrollbar) lets the row follow the page again', async ({ app }) => {
    await openGig(app);
    // Setlist can't come up to the bar; its chip holds while the page sits there.
    await row(app).getByRole('button', { name: app.t('SETLIST'), exact: true }).click();
    await settled(app);
    await expect(current(app)).toHaveText(app.t('SETLIST'));
    // A plain scroll event (what a scrollbar drag fires) back up the page.
    await scrollTo(app, 40);
    await expect(current(app)).toHaveText(app.t('OVERVIEW'));
    await putTitle(app, app.t('SETLIST'), 0.6);
    await expect(current(app)).toHaveText(app.t('RIDER & STAGE'));
  });
});
