import { writeFileSync } from 'node:fs';
import { test, expect, DB_KEY, DEMO_USER_ID, type App } from '../fixtures';
import { howToStart, onHome } from '../support/arrival';

/**
 * 349: one link for the whole band, from the admin's Share to the musician's Home. The demo answers as the server does
 * (src/lib/demo/demoBandLink.ts; the server's own rules are in supabase/tests/band_link.pglite.mjs).
 */
const BAND = 'Hudson Street Band';
const BAND_ID = 'e2e00000-0000-4000-8000-0000000a1349';
const TOKEN = 'e2e00000-0000-4000-8000-0000000c1349';

/** Pictures, only when asked for. */
const shot = async (app: App, name: string) => {
  if (process.env.POINT_SHOTS) await app.page.screenshot({ path: `${process.env.POINT_SHOTS}/${name}-${test.info().project.name}.png` });
};
const button = (app: App, source: string, vars?: Record<string, string | number>) =>
  app.page.getByRole('button', { name: app.t(source, vars), exact: true }).filter({ visible: true }).first();
const words = (app: App, source: string, vars?: Record<string, string | number>) => app.page.getByText(app.t(source, vars)).filter({ visible: true }).first();

const createAccount = (app: App) => button(app, 'Create account');

/** Marta's band and its link; Leo has no band, no name and no account on this device. */
async function newcomer(app: App, link: Record<string, unknown> = {}) {
  await app.page.goto('/favicon.svg');
  await app.page.evaluate(
    ({ k, me, band, bandId, token, link }) => {
      const d = JSON.parse(localStorage.getItem(k) || '{}');
      const marta = d.profiles.find((p: { email: string }) => p.email === 'marta@example.com');
      const at = new Date().toISOString();
      d.bands = [...d.bands.filter((b: { personal_owner?: string }) => b.personal_owner !== me), { ...d.bands[0], id: bandId, name: band, slug: 'hudson-street-band', created_by: marta.id }];
      d.band_members = [...d.band_members.filter((m: { user_id: string }) => m.user_id !== me), { id: 'bm-349', band_id: bandId, user_id: marta.id, role: 'admin', is_active: true, joined_at: at }];
      for (const p of d.profiles) if (p.id === me) Object.assign(p, { full_name: '', instrument: null, user_mode: null, role: 'member' });
      Object.assign(d, { events: [], event_members: [], notifications: [], band_invitations: [], demo_deputy_gigs: [], band_deputies: [], band_join_requests: [] });
      d.band_invite_links = [{ id: 'l-349', band_id: bandId, token, created_by: marta.id, created_at: at, expires_at: new Date(Date.now() + 30 * 86_400_000).toISOString(), ended_at: null, ...link }];
      localStorage.setItem(k, JSON.stringify(d));
      for (const key of Object.keys(localStorage)) if (key.startsWith('bw:')) localStorage.removeItem(key);
      indexedDB.deleteDatabase('bandwith_offline_db');
      localStorage.removeItem('bw-demo-session');
      localStorage.setItem('bw-e2e-no-name', '1');
    },
    { k: DB_KEY, me: DEMO_USER_ID, band: BAND, bandId: BAND_ID, token: TOKEN, link },
  );
}

/** Marta answers, with the app closed: it reads the database when it opens. */
const answer = (app: App, status: 'approved' | 'declined') =>
  app.page.goto('/favicon.svg').then(() =>
    app.page.evaluate(
      ({ k, me, bandId, status }) => {
        const d = JSON.parse(localStorage.getItem(k) || '{}');
        for (const r of d.band_join_requests) Object.assign(r, { status, decided_at: new Date().toISOString() });
        if (status === 'approved') {
          d.band_members.push({ id: 'bm-349-me', band_id: bandId, user_id: me, role: 'member', is_active: true, joined_at: new Date().toISOString() });
          for (const p of d.profiles) if (p.id === me) p.user_mode = 'member';
        }
        localStorage.setItem(k, JSON.stringify(d));
      },
      { k: DB_KEY, me: DEMO_USER_ID, bandId: BAND_ID, status },
    ),
  );

/** The address the band's link has: not the one the older apps take. */
const JOIN = `/join?band=${TOKEN.replace(/-/g, '')}`;

test('349: an admin shares one link, makes a new one, turns it off, and lets in who asked @smoke', async ({ app }) => {
  await app.page.addInitScript(() => {
    const shared: string[] = [];
    Object.assign(window, { __shared: shared });
    Object.defineProperty(navigator, 'share', { value: async (d: { text: string }) => void shared.push(d.text), configurable: true });
  });
  await app.editDb((db) => {
    const now = new Date().toISOString();
    db.profiles.push({ id: 'ana-349', full_name: 'Ana Ruiz', instrument: 'Bass', email: 'ana.ruiz@example.com' });
    db.band_join_requests = [{ id: 'r-349', link_id: 'l-old', invitation_id: null, band_id: db.bands[0].id, user_id: 'ana-349', invited_email: '', accepted_email: 'ana.ruiz@example.com', status: 'pending', created_at: now, expires_at: new Date(Date.now() + 86_400_000 * 9).toISOString() }];
  });
  // Whoever asked is on Home at once: who, what they play, one tap.
  await expect(app.page.getByRole('heading', { name: app.t('{name} wants to join {band}', { name: 'Ana Ruiz', band: 'Velvet Static' }) })).toBeVisible();
  await app.settle();
  await shot(app, 'band-link-request');
  await button(app, 'Approve').click();
  await expect.poll(async () => (await app.readDb()).band_members.find((m) => m.user_id === 'ana-349')?.role).toBe('member');

  await app.page.goto(`/?go=invite&band=${String((await app.readDb()).bands[0].id)}`);
  await button(app, 'Invite the band').click();
  await expect(app.page.getByTestId('band-link-url')).toBeVisible();
  await app.check('the band link');
  await shot(app, 'band-link-sheet');
  await button(app, 'Share').click();
  await expect(words(app, 'You get a notification when someone asks to join.')).toBeVisible();
  const [text] = await app.page.evaluate(() => (window as unknown as { __shared: string[] }).__shared);
  const live = async () => (await app.readDb()).band_invite_links.find((l) => !l.ended_at)?.token as string | undefined;
  const first = await live();
  expect(text).toContain(`/join?band=${first!.replace(/-/g, '')}`);
  expect(text).toContain('Velvet Static');
  expect(text.split('\n')[1]).toBe(app.t('Already on BandWith? Sign in with the same email.'));
  if (process.env.POINT_SHOTS) writeFileSync(`${process.env.POINT_SHOTS}/band-link-message.txt`, text);

  await app.page.getByRole('button', { name: new RegExp(`^${app.t('Make a new link')}`) }).click();
  await button(app, 'New link').click();
  await expect(words(app, 'New link ready. The old one no longer works.')).toBeVisible();
  expect(await live()).not.toBe(first);
  await app.page.getByRole('button', { name: new RegExp(`^${app.t('Turn off the link')}`) }).click();
  await button(app, 'Turn off').click();
  await expect(words(app, 'The link is off')).toBeVisible();
  await shot(app, 'band-link-off');
  expect(await live()).toBeUndefined();
});

test('349: whoever taps it signs up with any email, says who they are, waits, and is in once an admin says yes @smoke', async ({ app }) => {
  await newcomer(app);
  await app.page.goto(JOIN);
  await expect(app.page.getByRole('heading', { name: BAND })).toBeVisible({ timeout: 30_000 });
  await app.check('the link, opened');
  await shot(app, 'band-link-opened');
  await expect(words(app, 'Already on BandWith? Sign in with the same email.')).toBeVisible();
  await expect(button(app, 'Sign in')).toBeVisible();
  await createAccount(app).click();
  await app.page.getByPlaceholder('you@email.com').fill('ana.ruiz@example.com');
  await app.page.getByPlaceholder(app.t('Password'), { exact: true }).fill('correct horse battery');
  await button(app, 'Continue').click();

  await app.page.getByPlaceholder(app.t('Your name')).fill('Ana Ruiz', { timeout: 30_000 });
  await button(app, 'Bass').click();
  await app.check('name and instrument');
  await shot(app, 'band-link-name');
  await app.page.getByRole('button', { name: `${app.t('Send')}: ${app.t('Your request to {band}', { band: BAND })}` }).click();
  await expect(words(app, 'Waiting for an admin')).toBeVisible();
  await app.check('waiting');
  await shot(app, 'band-link-waiting');
  const db = await app.readDb();
  expect(db.band_join_requests).toMatchObject([{ user_id: DEMO_USER_ID, status: 'pending', band_id: BAND_ID }]);
  expect(db.profiles.find((p) => p.id === DEMO_USER_ID)).toMatchObject({ full_name: 'Ana Ruiz', instrument: 'bass' });
  expect(db.band_members.some((m) => m.user_id === DEMO_USER_ID)).toBe(false);

  // The page closed and opened again without the link: still waiting, never "How do you start?".
  await app.page.goto('/');
  await expect(words(app, 'Waiting for an admin')).toBeVisible({ timeout: 30_000 });
  await expect(howToStart(app)).toBeHidden();

  await answer(app, 'approved');
  await app.page.goto('/');
  await onHome(app);
  await expect(app.page.getByText(BAND).filter({ visible: true }).first()).toBeVisible();
});

test('349: turned down it says so and never asks again; a link turned off says whom to ask', async ({ app }) => {
  await newcomer(app, { ended_at: new Date().toISOString() });
  await app.page.goto(JOIN);
  await expect(app.page.getByRole('heading', { name: app.t('This link no longer works') })).toBeVisible({ timeout: 30_000 });
  await expect(createAccount(app)).toBeHidden();
  await shot(app, 'band-link-dead');

  await newcomer(app);
  await app.page.goto(JOIN);
  await createAccount(app).click({ timeout: 30_000 });
  await app.page.getByPlaceholder('you@email.com').fill('ana.ruiz@example.com');
  await app.page.getByPlaceholder(app.t('Password'), { exact: true }).fill('correct horse battery');
  await button(app, 'Continue').click();
  await app.page.getByPlaceholder(app.t('Your name')).fill('Ana Ruiz', { timeout: 30_000 });
  await button(app, 'Bass').click();
  await app.page.getByRole('button', { name: `${app.t('Send')}: ${app.t('Your request to {band}', { band: BAND })}` }).click();
  await expect(words(app, 'Waiting for an admin')).toBeVisible();
  await answer(app, 'declined');
  await app.page.goto(JOIN);
  await expect(app.page.getByRole('heading', { name: app.t('Not this time') })).toBeVisible({ timeout: 30_000 });
  await expect(createAccount(app)).toBeHidden();
});

test('349: back from the confirmation email opened elsewhere, the band’s page says the email is confirmed', async ({ app }) => {
  await newcomer(app);
  // The demo signs in with any code: what the app notes on arrival (pendingInvite.test) is set by hand.
  await app.page.addInitScript(() => sessionStorage.setItem('bw_email_confirmed', '1'));
  await app.page.goto(JOIN);
  await expect(words(app, 'Your email is confirmed. Go back to the page where you started, or sign in here.')).toBeVisible({ timeout: 30_000 });
  await shot(app, 'band-link-confirmed');
  await app.page.goto('/auth/callback?error=access_denied&error_code=otp_expired');
  await expect(words(app, 'Sign-in didn’t complete')).toBeVisible();
});
