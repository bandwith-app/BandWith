import { test, expect, type App } from '../fixtures';

/**
 * A notification opens the exact spot, lit (Dec 22): a quote at the client's message, their
 * answer, or how far it is; Money flow at that payment, also one older than the ten it lists;
 * an entry deleted since says so in one line.
 */
const GALA = '10000385-0000-4000-8000-000000000901'; // Q-2026-0013, Northwind (discussing)
const WEDDING = '10000386-0000-4000-8000-000000000902'; // Q-2026-0014, Emma Parker (accepted)
const PAYMENT = '10000fff-0000-4000-8000-000000000601';
const BAND = '10000064-0000-4000-8000-000000000100';

const push = (app: App, detail: Record<string, unknown>) =>
  app.page.evaluate((d) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: d })), detail);
/** The urgent pop-up comes up a moment after launch: closed first, a tap on it later would count as the reader taking over the page. */
async function noPopup(app: App) {
  const urgent = app.page.getByRole('button', { name: app.t('Dismiss alert'), exact: true });
  if (await urgent.waitFor({ state: 'visible', timeout: 3_000 }).then(() => true, () => false)) {
    await urgent.click().catch(() => {});
    await expect(urgent).toHaveCount(0);
  }
}
const lit = (app: App) => app.page.locator('[data-spotlight]');

/** Lit, all of it on screen, with nothing over it; a picture of it while it is lit. */
async function litInView(app: App, words: string | RegExp, name: string) {
  await expect(lit(app)).toHaveCount(1);
  await expect(lit(app)).toContainText(words);
  // The page may still be coming in: there in full while the light is still on.
  await expect
    .poll(() => lit(app).evaluate((el) => {
      for (let p: Element | null = el; p; p = p.parentElement) if (Number(getComputedStyle(p).opacity) < 0.9) return false;
      return true;
    }), { timeout: 1_800, intervals: [50], message: `${name}: faded while lit` })
    .toBe(true);
  const seen = await lit(app).evaluate((el) => {
    const r = el.getBoundingClientRect();
    // The room it scrolls in, as lib/spotlight measures it: half the screen in the Duo's Laptop pose.
    const room = document.documentElement.dataset.bwPosture === 'tabletop' ? window.innerHeight / 2 : window.innerHeight;
    const tall = r.height > room * 0.55;
    const at = (y: number) => {
      const hit = document.elementFromPoint(r.left + r.width / 2, y);
      return !!hit && (el.contains(hit) || hit.contains(el));
    };
    return { top: r.top >= 0, bottom: tall || r.bottom <= window.innerHeight, clearTop: at(r.top + 4), clearBottom: tall || at(r.bottom - 4), focus: el.contains(document.activeElement) };
  });
  expect(seen, name).toEqual({ top: true, bottom: true, clearTop: true, clearBottom: true, focus: true });
  await app.page.screenshot({ path: `e2e/.results/shots/spot-${name}-${test.info().project.name}.png` });
}

/** Scrolled to the lit thing, a row or a button may rest on a Duo's fold: the page itself is checked from the top. */
const fromTheTop = (app: App) => app.page.evaluate(() => document.querySelectorAll('*').forEach((el) => { if (el.scrollTop) el.scrollTop = 0; }));

test('@smoke @desktop a quote notification opens the quote at what it is about', async ({ app }) => {
  await noPopup(app);
  await push(app, { screen: 'quotes', quoteId: GALA, focus: { kind: 'quote', id: 'message' } });
  await litInView(app, 'Could you add a DJ set', 'quote-message');
  // As it lands: on the Duo's Laptop fold the reply under the message is off the crease too.
  await app.check('the client’s message');

  // From there, another quote: its answer.
  await push(app, { screen: 'quotes', quoteId: WEDDING, focus: { kind: 'quote', id: 'answer' } });
  await expect(lit(app)).toContainText(/Emma Parker/);
  await litInView(app, /Emma Parker/, 'quote-accepted');
  await expect(lit(app)).toHaveCount(0);
  await fromTheTop(app);
  await app.check('the accepted quote');
});

test('@smoke @desktop a payment notification opens Money flow on that entry', async ({ app }) => {
  // Twelve newer entries: the one paid is not among the ten listed.
  await app.editDb((db, { me }) => {
    const entry = (id: string, title: string, amount: number, date: string) => ({
      id, band_id: BAND, title, amount, type: 'income', category: 'gig', date, created_by: me, description: null, created_at: `${date}T15:00:00.000Z`, updated_at: `${date}T15:00:00.000Z`,
    });
    db.transactions.push(entry(PAYMENT, 'Pier 17 Block Party', 850, '2026-08-08'));
    for (let i = 1; i <= 12; i += 1) db.transactions.push(entry(`10000fff-0000-4000-8000-0000000007${String(i).padStart(2, '0')}`, `Merch table ${i}`, 40 + i, `2026-11-${String(i).padStart(2, '0')}`));
  });
  await noPopup(app);
  await push(app, { screen: 'finance', focus: { kind: 'transaction', id: PAYMENT } });
  await litInView(app, 'Pier 17 Block Party', 'payment');
  // While it is lit the page is kept on it.
  await expect(lit(app)).toHaveCount(0);
  await fromTheTop(app);
  await app.check('Money flow at the payment');

  // The same notification once the entry was deleted.
  await app.editDb((db) => {
    db.transactions = db.transactions.filter((x) => x.id !== PAYMENT);
  });
  await noPopup(app);
  await push(app, { screen: 'finance', focus: { kind: 'transaction', id: PAYMENT } });
  await expect(app.page.getByText(app.t('This entry is no longer there.'))).toBeVisible();
  await expect(app.page.getByText('Merch table 12')).toBeVisible();
  await app.check('the entry is gone');
});
