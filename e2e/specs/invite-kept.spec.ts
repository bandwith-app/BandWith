import { test, expect, DB_KEY, DEMO_USER_ID, type App } from '../fixtures';
import { makeBand } from '../support/arrival';
import { escapeRe } from '../support/flows';

/**
 * Who is new and has an invite, or a band of one (the people walk, Dec 27: A1, A3, A4, A13).
 * The invite is there after a reload, a closed tab and the way back from Google or Apple, until it is joined,
 * declined or over; a no is asked about once and can be taken back; a band of one keeps its invite step on Home
 * after the first date. Pictures in e2e/.results/shots/walk-*.png.
 */
const TOKEN = 'e2e00000-0000-4000-8000-0000000c0348';

/** An account with no band, and an invite of the demo band to it. Signed out on this device, unless `signedIn`. */
async function newAccount(app: App, { signedIn = false } = {}) {
  // Not while the app runs, or it writes over it.
  await app.page.goto('/favicon.svg');
  await app.page.evaluate(
    ({ k, me, token, signedIn }) => {
      const d = JSON.parse(localStorage.getItem(k) || '{}');
      const band = d.bands[0];
      const marta = d.profiles.find((p: { email: string }) => p.email === 'marta@example.com');
      d.band_members = d.band_members.filter((m: { user_id: string }) => m.user_id !== me);
      d.bands = d.bands.filter((b: { personal_owner?: string }) => b.personal_owner !== me);
      for (const m of d.band_members) if (m.user_id === marta.id && m.band_id === band.id) m.role = 'admin';
      for (const p of d.profiles) if (p.id === me) Object.assign(p, { user_mode: null, role: 'member' });
      Object.assign(d, { events: [], event_members: [], demo_deputy_gigs: [], band_deputies: [] });
      d.notifications = (d.notifications || []).filter((n: { user_id?: string }) => n.user_id !== me);
      d.band_invitations = signedIn ? [] : [{
        id: 'e2e00000-0000-4000-8000-0000000b0348', band_id: band.id, email: 'demo@example.com', role: 'member', status: 'pending', token,
        invited_by: marta.id, created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 6 * 86_400_000).toISOString(),
      }];
      localStorage.setItem(k, JSON.stringify(d));
      for (const key of Object.keys(localStorage)) if (key.startsWith('bw:')) localStorage.removeItem(key);
      indexedDB.deleteDatabase('bandwith_offline_db');
      if (!signedIn) localStorage.removeItem('bw-demo-session');
    },
    { k: DB_KEY, me: DEMO_USER_ID, token: TOKEN, signedIn },
  );
}

/** The demo band invites this account, which stays as it is: signed out on this device. */
async function newInvite(app: App) {
  await app.page.goto('/favicon.svg');
  await app.page.evaluate(
    ({ k, token }) => {
      const d = JSON.parse(localStorage.getItem(k) || '{}');
      const marta = d.profiles.find((p: { email: string }) => p.email === 'marta@example.com');
      const band = d.bands.find((b: { name: string }) => b.name === 'Velvet Static');
      d.band_invitations = [{
        id: 'e2e00000-0000-4000-8000-0000000b0348', band_id: band.id, email: 'demo@example.com', role: 'member', status: 'pending', token,
        invited_by: marta.id, created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 6 * 86_400_000).toISOString(),
      }];
      localStorage.setItem(k, JSON.stringify(d));
      localStorage.removeItem('bw-demo-session');
    },
    { k: DB_KEY, token: TOKEN },
  );
}

const heading = (app: App, source: string) =>
  app.page.getByRole('heading', { name: new RegExp(escapeRe(app.t(source)), 'i') }).filter({ visible: true }).first();
const shot = async (app: App, name: string) => {
  await app.settle();
  await app.page.screenshot({ path: `e2e/.results/shots/walk-${name}-${test.info().project.name}.png` });
};
const status = async (app: App) => (await app.readDb()).band_invitations.find((r) => r.token === TOKEN)?.status;

test.describe('an invite', () => {
  test('is still there with the address gone, and lets in who signs in', async ({ app }) => {
    const { page } = app;
    await newAccount(app);
    await page.goto(`/invite?invite=${TOKEN}`);
    await expect(app.button('Decline invitation').first()).toBeVisible({ timeout: 30_000 });
    // Opened again without it: a reload, another tab, the way back from Google or Apple.
    await page.goto('/');
    await expect(app.button('Decline invitation').first()).toBeVisible({ timeout: 30_000 });
    await shot(app, 'invite');
    // The dark page goes down to the window's edge, on a tablet in landscape too (second walk, 2-A5).
    const bottom = await app.button('Decline invitation').first().evaluate((el) => el.closest('.bw-auth-screen')!.getBoundingClientRect().bottom);
    expect(Math.round(bottom)).toBeGreaterThanOrEqual(await page.evaluate(() => window.innerHeight));
    // Signed in, as after Google: the same address.
    await page.evaluate(() => localStorage.setItem('bw-demo-session', '1'));
    await page.reload();
    await app.button('Accept & continue').first().click();
    // Their name and what they play, if the account doesn't say it, on one page with the band's button.
    const join = page.getByRole('button', { name: app.t('Join {band}', { band: 'Velvet Static' }), exact: true }).filter({ visible: true }).first();
    const home = page.getByRole('button', { name: app.t('Home'), exact: true }).first();
    await expect(join.or(home).first()).toBeVisible({ timeout: 30_000 });
    if (await join.isVisible()) {
      if (await join.isDisabled()) await app.button('Guitar').first().click();
      await join.click();
    }
    await expect(home).toBeVisible({ timeout: 30_000 });
    expect(await status(app)).toBe('accepted');
    // Joined: it doesn't come back.
    await page.reload();
    await expect(home).toBeVisible({ timeout: 30_000 });
    expect(await page.evaluate(() => localStorage.getItem('bw_invite'))).toBeNull();
  });

  // Second walk, 2-A1: Accept while signed out, then Sign in with an account that has a band: it opened on the old
  // band, and nothing said the new one was there.
  test('accepted signed out: after signing in the new band is in front, and one line says so', async ({ app }) => {
    const { page } = app;
    await newAccount(app, { signedIn: true });
    await page.goto('/');
    await makeBand(app, 'Hudson Street Band');
    await newInvite(app);
    await page.goto(`/invite?invite=${TOKEN}`);
    await app.button('Accept & continue').first().click();
    await expect(app.page.getByText(app.t('Already on BandWith with another email?')).first()).toBeVisible({ timeout: 30_000 });
    await shot(app, 'accepted-signed-out');
    // The way back from Google or Apple: the page loads again, signed in.
    await page.evaluate(() => localStorage.setItem('bw-demo-session', '1'));
    await page.goto('/');
    await expect(page.getByText(app.t('You joined {band}', { band: 'Velvet Static' })).filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 });
    await shot(app, 'joined-in-front');
    expect(await status(app)).toBe('accepted');
    await expect(page.getByRole('button', { name: app.t('Decline invitation'), exact: true })).toHaveCount(0);
  });

  test('is declined after one question, and the no can be taken back', async ({ app }) => {
    const { page } = app;
    await newAccount(app);
    await page.goto(`/invite?invite=${TOKEN}`);
    await app.button('Decline invitation').first().click();
    expect(await status(app)).toBe('pending');
    const ask = page.getByRole('alertdialog').or(page.getByRole('dialog')).filter({ visible: true }).last();
    await expect(ask).toBeVisible();
    await shot(app, 'decline-asked');
    await ask.getByRole('button', { name: new RegExp(escapeRe(app.t('Decline')), 'i') }).last().click();
    await expect(heading(app, 'Invite declined')).toBeVisible();
    expect(await status(app)).toBe('declined');
    await shot(app, 'declined');
    await app.button('Open it again').click();
    await expect(app.button('Decline invitation').first()).toBeVisible();
    expect(await status(app)).toBe('pending');
  });
});

test('a band of one: after the first date the invite is still a step of Home, and can be put away', async ({ app }) => {
  const { page } = app;
  await newAccount(app, { signedIn: true });
  await page.goto('/');
  await makeBand(app, 'Hudson Street Band');
  await expect(page.getByTestId('get-started').filter({ visible: true }).first()).toBeVisible();
  await shot(app, 'get-started');
  await app.editDb((db, { me }) => {
    const band = db.bands.find((b) => b.name === 'Hudson Street Band')!;
    db.events.push({
      id: 'e2e00000-0000-4000-8000-0000000e0348', band_id: band.id, title: 'First rehearsal', event_type: 'rehearsal', status: 'confirmed', event_date: '2026-11-25',
      start_time: '19:00', end_time: '22:00', created_by: me, created_at: new Date().toISOString(),
    });
  });
  const step = page.getByTestId('invite-step').filter({ visible: true }).first();
  await expect(step).toBeVisible({ timeout: 30_000 });
  await shot(app, 'invite-step');
  // The sheet lives on Members: cancelled, the person is back on Home.
  await step.getByRole('button', { name: app.t('Invite', { context: 'verb' }) }).first().click();
  await page.getByRole('button', { name: app.t('One person by email') }).filter({ visible: true }).first().click();
  const field = page.getByPlaceholder(app.t('Name or email address…')).filter({ visible: true });
  await expect(field.first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(field).toHaveCount(0);
  await expect(step).toBeVisible();
  await expect(page.getByRole('dialog', { name: app.t('Invite the band') }).filter({ visible: true })).toHaveCount(0);
  await step.getByRole('button', { name: app.t('Not now') }).click();
  await expect(page.getByTestId('invite-step').filter({ visible: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('First rehearsal').filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('invite-step').filter({ visible: true })).toHaveCount(0);
});
