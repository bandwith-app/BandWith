import { test, expect, DB_KEY, DEMO_USER_ID, type App } from '../fixtures';
import { bandName, createTheBand, howToStart, makeBand, onHome, startWith, toYourBand, yourBand } from '../support/arrival';
import { escapeRe } from '../support/flows';

/**
 * The first arrival, 2.0: one screen after the account. Before, a new band took nine or ten taps
 * (what brings you here, name, about you, invites, songs, ready); now its name and what you play,
 * and Home has the rest as a short list.
 *
 * What the longer one had to get right stays: the band exists on the server before Home, the name
 * typed at sign-up is not asked again, an invited musician gets in without making a band, and once
 * in, a reload opens the app.
 */

const PROFILES = ['phone-portrait', 'ipad-landscape', 'duo-book'];
const BAND = 'Hudson Street Band';

/** Signed in, as right after "Create account": no band, no deputy gigs, nothing cached. */
async function asNewAccount(app: App, name: string | null = 'Alex Rivera') {
  await app.page.addInitScript(
    ({ k, me, name }) => {
      if (sessionStorage.getItem('bw-e2e-new')) return;
      sessionStorage.setItem('bw-e2e-new', '1');
      const d = JSON.parse(localStorage.getItem(k) || '{}');
      d.band_members = (d.band_members || []).filter((m: { user_id: string }) => m.user_id !== me);
      // Nothing of their own either (songs, dates), or they land on their own Home.
      d.bands = (d.bands || []).filter((b: { personal_owner?: string }) => b.personal_owner !== me);
      d.demo_deputy_gigs = [];
      d.band_deputies = (d.band_deputies || []).filter((x: { user_id?: string }) => x.user_id !== me);
      d.notifications = (d.notifications || []).filter((n: { user_id?: string }) => n.user_id !== me);
      d.events = [];
      d.event_members = [];
      for (const p of d.profiles || []) {
        if (p.id === me) {
          p.role = 'member';
          p.user_mode = null;
          p.full_name = name;
        }
      }
      localStorage.setItem(k, JSON.stringify(d));
      for (const key of Object.keys(localStorage)) if (key.startsWith('bw:')) localStorage.removeItem(key);
      indexedDB.deleteDatabase('bandwith_offline_db');
    },
    { k: DB_KEY, me: DEMO_USER_ID, name },
  );
  await app.page.reload();
}

const heading = (app: App, source: string) =>
  app.page.getByRole('heading', { name: new RegExp(escapeRe(app.t(source)), 'i') }).first();
const button = (app: App, source: string) => app.page.getByRole('button', { name: app.t(source), exact: true });

/** The band named in this test and the demo user's membership of it, as the server has them. */
async function bandOnServer(app: App) {
  return app.page.evaluate(
    ({ k, me, name }) => {
      const d = JSON.parse(localStorage.getItem(k) || '{}');
      const band = (d.bands || []).find((b: { name: string }) => b.name === name);
      const member = band && (d.band_members || []).find((m: { band_id: string; user_id: string }) => m.band_id === band.id && m.user_id === me);
      return { band: !!band, role: member?.role ?? null, instrument: member?.instrument ?? null };
    },
    { k: DB_KEY, me: DEMO_USER_ID, name: BAND },
  );
}

test.beforeEach(() => {
  test.skip(!PROFILES.includes(test.info().project.name), 'phone, tablet and the open Duo are enough');
});

test('@smoke a new band: its name, what you play, and Home; a reload stays there', async ({ app }) => {
  await asNewAccount(app);
  await expect(howToStart(app)).toBeVisible({ timeout: 30_000 });
  await app.check('How do you start?');
  await toYourBand(app);
  // The name from sign-up is not asked again.
  await expect(app.page.getByLabel(app.t('Your name'), { exact: true })).toHaveCount(0);
  await app.check('Your band');

  // The button always answers: it says what is missing.
  await createTheBand(app).click();
  await expect(app.page.getByText(app.t('Give your band a name: at least 2 characters.'))).toBeVisible();
  await expect(bandName(app)).toBeFocused();
  await bandName(app).fill(BAND);
  await createTheBand(app).click();
  await expect(app.page.getByText(app.t('Pick at least one, so your band knows who plays what.'))).toBeVisible();
  expect(await bandOnServer(app)).toMatchObject({ band: false });

  await button(app, 'Guitar').click();
  await createTheBand(app).click();
  await onHome(app);
  expect(await bandOnServer(app)).toMatchObject({ band: true, role: 'admin', instrument: 'guitar' });
  await app.check('Home of a new band');

  await app.page.reload();
  await onHome(app);
  await expect(howToStart(app)).toHaveCount(0);
  await expect(yourBand(app)).toHaveCount(0);
});

test('@smoke no band yet: straight to Home, with the ways to one there', async ({ app }) => {
  await asNewAccount(app);
  await expect(howToStart(app)).toBeVisible({ timeout: 30_000 });
  await startWith(app, 'No band yet').click();
  await onHome(app);
  const start = app.page.getByTestId('solo-start');
  await expect(start.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Join a band'))}`) })).toBeVisible();
  await expect(start.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Create a band'))}`) })).toBeVisible();
  await app.check('Home with no band');
  await app.page.reload();
  await onHome(app);
});

test('@smoke an invited musician can paste the invite without making a band, and comes back', async ({ app }) => {
  await asNewAccount(app);
  await startWith(app, 'I have an invite').click();

  await expect(heading(app, 'Join my band')).toBeVisible();
  await app.page.getByLabel(app.t('Invite code or link'), { exact: true }).fill('not a code');
  await button(app, 'Join band').click();
  await expect(app.page.getByRole('alert').first()).toBeVisible();
  await app.check('Join my band, bad code');

  await app.page.getByRole('button', { name: app.t('Back'), exact: true }).first().click();
  await expect(howToStart(app)).toBeVisible();
  expect(await bandOnServer(app)).toMatchObject({ band: false });
});

/**
 * Sign in with Apple gives the name once, or not at all, and the app doesn't ask
 * again for it (App Review, Dec 23): no name, no block, and the band never
 * reads the random Hide My Email address.
 */
test('@smoke signed in with Apple and no name given: the band is made anyway, as a "Member"', async ({ app }) => {
  await app.page.addInitScript(
    ({ k, me }) => {
      localStorage.setItem('bw-e2e-apple', '1');
      const d = JSON.parse(localStorage.getItem(k) || '{}');
      for (const p of d.profiles || []) if (p.id === me) p.email = 'x7k2pq9w@privaterelay.appleid.com';
      localStorage.setItem(k, JSON.stringify(d));
    },
    { k: DB_KEY, me: DEMO_USER_ID },
  );
  await asNewAccount(app, null);
  await toYourBand(app);
  // It can be given here, and nothing asks for it.
  await expect(app.page.getByLabel(app.t('Your name (optional)'), { exact: true })).toBeVisible();
  await app.check('Your band, Apple account with no name');
  await makeBand(app, BAND);

  // Nothing written over the name: still none, not an empty text.
  const saved = await app.page.evaluate(
    ({ k, me }) => (JSON.parse(localStorage.getItem(k) || '{}').profiles || []).find((p: { id: string }) => p.id === me)?.full_name ?? null,
    { k: DB_KEY, me: DEMO_USER_ID },
  );
  expect(saved).toBeNull();
  await expect(app.page.locator('body')).not.toContainText('privaterelay');
});
