import { test, expect, DB_KEY, DEMO_USER_ID, type App } from '../fixtures';
import { escapeRe, openCreate } from '../support/flows';
import { openHub } from '../support/hub';
import { cutText, largeText } from '../support/largeText';

/**
 * Dec 22, the real-use trial from a clean start: a new band in New York was in euros
 * (nothing said its currency, and the column's default is EUR), and its first gig, with no
 * money typed, was saved with a fee of 250 that Home counted as revenue.
 *
 * A new band has the currency of where the device is, shown on the form that makes it and
 * changed in one tap; a gig has a fee only when someone typed it or set the band's rates.
 */
type Row = Record<string, any>;
const BAND = 'Nina Ortiz Live';

/** Signed in, as right after "Create account": no band, nothing cached. */
async function asNewAccount(app: App) {
  await app.page.addInitScript(
    ({ k, me }) => {
      if (sessionStorage.getItem('bw-e2e-new')) return;
      sessionStorage.setItem('bw-e2e-new', '1');
      const d = JSON.parse(localStorage.getItem(k) || '{}');
      d.band_members = (d.band_members || []).filter((m: { user_id: string }) => m.user_id !== me);
      d.demo_deputy_gigs = [];
      d.band_deputies = (d.band_deputies || []).filter((x: { user_id?: string }) => x.user_id !== me);
      d.notifications = (d.notifications || []).filter((n: { user_id?: string }) => n.user_id !== me);
      d.events = [];
      d.event_members = [];
      for (const p of d.profiles || []) if (p.id === me) Object.assign(p, { role: 'member', user_mode: null, full_name: 'Nina Ortiz' });
      localStorage.setItem(k, JSON.stringify(d));
      for (const key of Object.keys(localStorage)) if (key.startsWith('bw:')) localStorage.removeItem(key);
      indexedDB.deleteDatabase('bandwith_offline_db');
    },
    { k: DB_KEY, me: DEMO_USER_ID },
  );
  await app.page.reload();
}

const heading = (app: App, source: string) => app.page.getByRole('heading', { name: new RegExp(escapeRe(app.t(source)), 'i') }).first();
const button = (app: App, source: string) => app.page.getByRole('button', { name: app.t(source), exact: true }).filter({ visible: true }).last();
const picker = (app: App) => app.page.getByTestId('band-currency').filter({ visible: true }).last();
const choice = (app: App, code: string) => picker(app).locator(`input[value="${code}"]`);
const shot = (app: App, name: string) => app.page.screenshot({ path: `e2e/.results/shots/${name}-${test.info().project.name}.png` });
const band = async (app: App) => ((await app.readDb()).bands as Row[]).find((b) => b.name === BAND)!;

async function toNameYourBand(app: App) {
  await asNewAccount(app);
  await expect(heading(app, 'What brings you here?')).toBeVisible({ timeout: 30_000 });
  await app.page.getByRole('radio', { name: new RegExp(escapeRe(app.t('Manage my band'))) }).click();
  await button(app, 'Continue').click();
  await expect(heading(app, 'Name your band')).toBeVisible();
  await app.settle();
}

/** The choices are 44 px targets, and one is said to be picked by more than its color. */
async function pickerIsUsable(app: App) {
  await picker(app).scrollIntoViewIfNeeded();
  for (const label of await picker(app).locator('label').all()) {
    const box = (await label.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(43.5);
    expect(box.width).toBeGreaterThanOrEqual(43.5);
  }
  await expect(picker(app).locator('label svg')).toHaveCount(1);
}

test.describe('a new band in New York', () => {
  test.use({ timezoneId: 'America/New_York' });

  test('@smoke is in dollars, and its first gig with no money typed has no fee', async ({ app }) => {
    test.slow();
    await toNameYourBand(app);
    await expect(choice(app, 'USD')).toBeChecked();
    await pickerIsUsable(app);
    await shot(app, 'm1-name-your-band');
    await app.page.getByPlaceholder('The Groovemasters').fill(BAND);
    await button(app, 'Continue').click();
    await expect(heading(app, 'Tell us about you')).toBeVisible({ timeout: 15_000 });
    expect(await band(app)).toMatchObject({ pricing_currency: 'USD', pricing_settings: { currency: 'USD' } });

    await button(app, 'Vocals').click();
    await button(app, 'Continue').click();
    await expect(heading(app, 'Invite your bandmates')).toBeVisible();
    await button(app, 'Skip for now').click();
    await expect(heading(app, 'Build your repertoire')).toBeVisible();
    await button(app, 'Skip for now').click();
    await button(app, 'Go to Home').click();
    await expect(app.page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
    await app.settle();

    await openCreate(app, 'New gig');
    // The tablet and desktop composer has every step on one screen; the wizard one after the other.
    for (let i = 0; i < 4 && !(await button(app, 'Create gig').isVisible().catch(() => false)); i++) {
      await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Next'))}`) }).filter({ visible: true }).last().click();
      await app.settle();
      const day = app.page.locator('[data-bw-month-carousel]').filter({ visible: true }).last().getByRole('button', { name: /28/ }).filter({ visible: true }).first();
      if (await day.isVisible().catch(() => false)) await day.click();
      await app.settle();
      await shot(app, `m2-gig-step-${i + 2}`);
    }
    await expect(app.page.getByText(/[$€]\s?250/).filter({ visible: true })).toHaveCount(0);
    await button(app, 'Create gig').click();
    const id = (await band(app)).id;
    const gigs = async () => ((await app.readDb()).events as Row[]).filter((e) => e.band_id === id);
    await expect.poll(async () => (await gigs()).length, { timeout: 15_000 }).toBe(1);
    const [gig] = await gigs();
    expect(Number(gig.fee ?? 0), 'nobody typed a fee').toBe(0);
    expect(gig.currency).toBe('USD');
    expect(((await app.readDb()).event_members as Row[]).filter((m) => m.event_id === gig.id).map((m) => Number(m.fee ?? 0))).toEqual([0]);

    await app.page.goto('/');
    await expect(app.page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
    await app.settle();
    await expect(app.page.getByText(/€|\b250\b/).filter({ visible: true })).toHaveCount(0);
    await shot(app, 'm3-home');
  });

  test('back to "Name your band" with another currency: the same band, in that one', async ({ app }) => {
    test.skip(test.info().project.name !== 'phone-portrait', 'one size is enough');
    await toNameYourBand(app);
    await app.page.getByPlaceholder('The Groovemasters').fill(BAND);
    await button(app, 'Continue').click();
    await expect(heading(app, 'Tell us about you')).toBeVisible({ timeout: 15_000 });
    await button(app, 'Back').click();
    await expect(heading(app, 'Name your band')).toBeVisible();
    await app.settle();
    // By keyboard, as a radio group.
    await choice(app, 'USD').focus();
    await app.page.keyboard.press('ArrowRight');
    await expect(choice(app, 'GBP')).toBeChecked();
    await button(app, 'Continue').click();
    await expect(heading(app, 'Tell us about you')).toBeVisible({ timeout: 15_000 });
    expect(await band(app)).toMatchObject({ pricing_currency: 'GBP', pricing_settings: { currency: 'GBP' } });
    expect(((await app.readDb()).bands as Row[]).filter((b) => b.name === BAND)).toHaveLength(1);
  });
});

test.describe('another band, made in London', () => {
  test.use({ timezoneId: 'Europe/London' });

  test('@smoke starts in pounds, and one tap makes it euros', async ({ app }) => {
    await openHub(app);
    const entry = app.page.locator('.bw-pane-hub').getByRole('button', { name: new RegExp(`${escapeRe(app.t('New band'))}$`) }).filter({ visible: true }).first();
    await entry.scrollIntoViewIfNeeded();
    await entry.click();
    const name = app.page.getByLabel(app.t('Band name')).filter({ visible: true }).last();
    await expect(name).toBeVisible();
    await app.settle();
    await name.fill(BAND);
    await expect(choice(app, 'GBP')).toBeChecked();
    await pickerIsUsable(app);
    await shot(app, 'm4-new-band');
    await picker(app).locator('label').filter({ hasText: 'EUR' }).click();
    await expect(choice(app, 'EUR')).toBeChecked();
    await button(app, 'Create band').click();
    await expect.poll(async () => (await band(app))?.pricing_currency, { timeout: 15_000 }).toBe('EUR');
  });
});

for (const lang of ['en', 'de'] as const) {
  test.describe(`the currency with the phone's text at 200% (${lang})`, () => {
    test.use({ lang, timezoneId: 'America/New_York' });
    test('@smoke every word is whole', async ({ app }) => {
      test.skip(!['phone-portrait', 'android', 'duo-closed'].includes(test.info().project.name), 'phones');
      await toNameYourBand(app);
      await largeText(app);
      await picker(app).scrollIntoViewIfNeeded();
      await app.settle();
      await shot(app, `m5-200-${lang}`);
      expect((await cutText(picker(app))).filter((x) => !x.startsWith('over other words'))).toEqual([]);
    });
  });
}
