import { expect, DB_KEY, DEMO_USER_ID, type App } from '../fixtures';
import { escapeRe } from './flows';

/**
 * A new person on this device, as after "Create account": signed in, no band,
 * no deputy gigs, nothing left over from a band (the demo user is Leo M., who
 * the seed puts in Velvet Static). Then the onboarding's solo path, by hand.
 */
export async function signUpSolo(app: App) {
  // Before the app starts (as on a new device): the offline cache of the
  // band session is deleted before the app opens it again, so nothing cached
  // from Velvet Static shows up for the new account.
  await app.page.addInitScript(
    ({ k, me }) => {
      if (sessionStorage.getItem('bw-e2e-solo')) return;
      sessionStorage.setItem('bw-e2e-solo', '1');
      const d = JSON.parse(localStorage.getItem(k) || '{}');
      d.band_members = (d.band_members || []).filter((m: { user_id: string }) => m.user_id !== me);
      d.demo_deputy_gigs = [];
      d.band_deputies = (d.band_deputies || []).filter((x: { user_id?: string }) => x.user_id !== me);
      d.notifications = (d.notifications || []).filter((n: { user_id?: string }) => n.user_id !== me);
      // A new account has no events yet. (And the demo backend has no
      // row-level security: another band's events and polls, which a new
      // account could never read, must not be there for it either.)
      d.events = [];
      d.event_members = [];
      d.rehearsal_polls = [];
      for (const p of d.profiles || []) {
        if (p.id === me) {
          p.role = 'member';
          p.user_mode = null;
        }
      }
      localStorage.setItem(k, JSON.stringify(d));
      for (const key of Object.keys(localStorage)) if (key.startsWith('bw:')) localStorage.removeItem(key);
      indexedDB.deleteDatabase('bandwith_offline_db');
    },
    { k: DB_KEY, me: DEMO_USER_ID },
  );
  await app.page.reload();

  // "What brings you here?" → Solo schedule → Tell us about you → Go to Home.
  const solo = app.page.getByRole('radio', { name: new RegExp(escapeRe(app.t('Solo schedule'))) });
  await expect(solo).toBeVisible({ timeout: 30_000 });
  // It promises what a solo account gets: there are no private rehearsals (plan live-v2 A5).
  await expect(solo).toContainText(app.t('Manage personal gigs, keep your own calendar and track your earnings.'));
  await solo.click();
  await app.page.getByRole('button', { name: app.t('Continue'), exact: true }).click();
  await expect(app.page.getByRole('heading', { name: new RegExp(escapeRe(app.t('Tell us about you')), 'i') }).first()).toBeVisible();
  await app.page.getByRole('button', { name: app.t('Guitar'), exact: true }).click();
  await app.page.getByRole('button', { name: app.t('Continue'), exact: true }).click();
  await app.page.getByRole('button', { name: app.t('Go to Home'), exact: true }).click();
  await expect(app.page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await app.settle();
}
