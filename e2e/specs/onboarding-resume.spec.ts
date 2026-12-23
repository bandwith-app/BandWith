import { test, expect, DB_KEY, DEMO_USER_ID, type App } from '../fixtures';
import { escapeRe } from '../support/flows';

/**
 * The band is made on "Name your band", and the onboarding picks up where it
 * was left (UX review 12-13, #1 + #5).
 *
 * Before: the band was created only by the last tap ("Go to Home") and
 * nothing was kept. A reload on step 5 (Invite: the step that sends you to
 * your contacts or a chat to find emails) went back to "What brings you
 * here?" with no band at all: a sign-up without a band.
 *
 * Now the band exists from "Name your band" on, a reload or an app the system
 * closed reopens the step reached, the name typed at sign-up is not asked
 * again, "What brings you here?" has a way in for invited musicians, and the
 * last screen asks for the bandmates.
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
const card = (app: App, source: string) => app.page.getByRole('radio', { name: new RegExp(escapeRe(app.t(source))) });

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

test('@smoke a reload on the Invite step resumes there, and the band already exists', async ({ app, context }) => {
  await asNewAccount(app);
  await expect(heading(app, 'What brings you here?')).toBeVisible({ timeout: 30_000 });
  await card(app, 'Manage my band').click();
  await button(app, 'Continue').click();

  await expect(heading(app, 'Name your band')).toBeVisible();
  await app.page.getByPlaceholder('The Groovemasters').fill(BAND);
  await button(app, 'Continue').click();

  // "is born!" is true now: the band is on the server before the next step.
  await expect(heading(app, 'Tell us about you')).toBeVisible({ timeout: 15_000 });
  expect(await bandOnServer(app)).toMatchObject({ band: true, role: 'admin' });

  // The name from sign-up is not asked again.
  await expect(app.page.getByPlaceholder(app.t('Your name'), { exact: true })).toHaveCount(0);
  await expect(app.page.getByText('Alex Rivera', { exact: true }).first()).toBeVisible();
  await button(app, 'Guitar').click();
  await button(app, 'Continue').click();

  await expect(heading(app, 'Invite your bandmates')).toBeVisible();
  await expect(app.page.getByText(new RegExp(app.t('Step {step} of {total}', { step: '5', total: '6' }), 'i')).first()).toBeVisible();
  expect(await bandOnServer(app)).toMatchObject({ band: true, role: 'admin', instrument: 'guitar' });

  // A reload: the same step, not "What brings you here?".
  await app.page.reload();
  await expect(heading(app, 'Invite your bandmates')).toBeVisible({ timeout: 30_000 });
  await expect(heading(app, 'What brings you here?')).toHaveCount(0);

  // The system closed the app: a new start on the same device. The new tab
  // lives at the test's moment too (the fixture sets the clock on the whole
  // context): on the real clock the step saved "on Nov 16" is over 30 days old.
  const again = await context.newPage();
  await again.goto('/');
  await expect(again.getByRole('heading', { name: new RegExp(escapeRe(app.t('Invite your bandmates')), 'i') }).first()).toBeVisible({ timeout: 30_000 });
  await again.close();

  await button(app, 'Skip for now').click();
  await expect(heading(app, 'Build your repertoire')).toBeVisible();
  await button(app, 'Skip for now').click();

  // A band of one: the last screen asks for the bandmates first.
  await expect(heading(app, 'Ready to rock.')).toBeVisible();
  await expect(button(app, 'Invite your bandmates')).toHaveAttribute('data-variant', 'primary');
  await app.check('Ready to rock, band of one');
  await button(app, 'Go to Home').click();
  await expect(app.page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });

  // Done: a reload opens the app, not the onboarding again.
  await app.page.reload();
  await expect(app.page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await expect(heading(app, 'Invite your bandmates')).toHaveCount(0);
});

test('@smoke Join my band: an invited musician can paste the invite without making a band', async ({ app }) => {
  await asNewAccount(app);
  await expect(heading(app, 'What brings you here?')).toBeVisible({ timeout: 30_000 });
  await card(app, 'Join my band').click();
  await button(app, 'Continue').click();

  await expect(heading(app, 'Join my band')).toBeVisible();
  const field = app.page.getByLabel(app.t('Invite code or link'), { exact: true });
  await field.fill('not a code');
  await button(app, 'Join band').click();
  await expect(app.page.getByRole('alert').first()).toBeVisible();
  await app.check('Join my band, bad code');

  await app.page.getByRole('button', { name: app.t('Back'), exact: true }).first().click();
  await expect(heading(app, 'What brings you here?')).toBeVisible();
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
  await expect(heading(app, 'What brings you here?')).toBeVisible({ timeout: 30_000 });
  await card(app, 'Manage my band').click();
  await button(app, 'Continue').click();
  await app.page.getByPlaceholder('The Groovemasters').fill(BAND);
  await button(app, 'Continue').click();

  await expect(heading(app, 'Tell us about you')).toBeVisible({ timeout: 15_000 });
  await expect(app.page.getByText(app.t('No name yet'), { exact: true })).toBeVisible();
  await expect(app.page.getByPlaceholder(app.t('Your name'), { exact: true })).toHaveCount(0);
  await app.check('Tell us about you, Apple account with no name');
  await button(app, 'Guitar').click();
  await button(app, 'Continue').click();
  await expect(heading(app, 'Invite your bandmates')).toBeVisible();

  // Nothing written over the name: still none, not an empty text.
  const saved = await app.page.evaluate(
    ({ k, me }) => (JSON.parse(localStorage.getItem(k) || '{}').profiles || []).find((p: { id: string }) => p.id === me)?.full_name ?? null,
    { k: DB_KEY, me: DEMO_USER_ID },
  );
  expect(saved).toBeNull();
  await button(app, 'Skip for now').click();
  await button(app, 'Skip for now').click();
  await button(app, 'Go to Home').click();
  await expect(app.page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await expect(app.page.locator('body')).not.toContainText('privaterelay');
});
