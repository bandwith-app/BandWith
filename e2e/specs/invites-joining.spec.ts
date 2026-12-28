import type { Locator } from '@playwright/test';
import { test, expect, DB_KEY, DEMO_USER_ID, type App } from '../fixtures';
import { howToStart } from '../support/arrival';
import { systemBack, escapeRe } from '../support/flows';

/**
 * Dec 20 feedback, block 5 H3, the invitee's side and the first steps: 202, 205 and 220.
 * (200, 221 and 222 were about the steps 2.0 took away: invites go from Band members, see
 * invites-roles-told.spec.ts and BandMembersView.invitesTruth.test.tsx; a band made by mistake is
 * asked about in OnboardingFlow.soloSwitch.test.tsx.)
 * Each test saves its after screen to
 * e2e/.results/shots/<case>-<project>.png, as invites-roles-told.spec.ts does.
 *
 * The demo answers the invitee's RPCs as the server does
 * (src/lib/demo/demoInvitations.ts); bw-e2e-fn-faults makes send-email refuse,
 * window.__bwDemoWrites makes a table's writes fail.
 */
const BAND = 'Hudson Street Band';
const BAND_ID = 'e2e00000-0000-4000-8000-0000000a1000';
const TOKEN = 'e2e00000-0000-4000-8000-0000000c1000';

type Db = Record<string, Array<Record<string, unknown>>>;

const shot = async (app: App, name: string) => {
  await app.settle();
  await app.page.screenshot({ path: `e2e/.results/shots/${name}-${test.info().project.name}.png` });
};

const heading = (app: App, source: string) =>
  app.page.getByRole('heading', { name: new RegExp(escapeRe(app.t(source)), 'i') }).filter({ visible: true }).first();
const button = (app: App, source: string, vars?: Record<string, string | number>) =>
  app.page.getByRole('button', { name: app.t(source, vars), exact: true }).filter({ visible: true }).first();
const text = (app: App, value: string) => app.page.getByText(value).filter({ visible: true }).first();

/** Another band (Marta C. its admin) with an invite to `email`. */
const invitedByAnotherBand = (email: string) => (db: Db, { me }: { me: string }) => {
  const now = new Date().toISOString();
  const marta = db.profiles.find((p) => p.email === 'marta@example.com')!;
  db.bands.push({ ...db.bands[0], id: 'e2e00000-0000-4000-8000-0000000a1000', name: 'Hudson Street Band', slug: 'hudson-street-band', created_by: marta.id });
  db.band_members.push({ id: 'e2e00000-0000-4000-8000-0000000d1000', band_id: 'e2e00000-0000-4000-8000-0000000a1000', user_id: marta.id, role: 'admin', is_active: true, joined_at: now });
  db.band_members = db.band_members.filter((m) => !(m.user_id === me && m.band_id === 'e2e00000-0000-4000-8000-0000000a1000'));
  db.band_invitations = [
    ...(db.band_invitations ?? []),
    {
      id: 'e2e00000-0000-4000-8000-0000000b1000', band_id: 'e2e00000-0000-4000-8000-0000000a1000', email, role: 'member', status: 'pending',
      token: 'e2e00000-0000-4000-8000-0000000c1000', invited_by: marta.id, created_at: now,
      expires_at: new Date(Date.now() + 6 * 86_400_000).toISOString(), email_sent_at: now,
    },
  ];
};

/** A new account on this device: signed in, no band yet, at "Your band". */
async function asNewAccount(app: App) {
  // Not while the app runs: it would see its band go, and keep "their own Home" for this account.
  await app.page.goto('/favicon.svg');
  await app.page.evaluate(
    ({ k, me }) => {
      const d = JSON.parse(localStorage.getItem(k) || '{}');
      d.band_members = (d.band_members || []).filter((m: { user_id: string }) => m.user_id !== me);
      // Nothing of their own either (songs, dates), or they land on their own Home.
      d.bands = (d.bands || []).filter((b: { personal_owner?: string }) => b.personal_owner !== me);
      d.demo_deputy_gigs = [];
      d.band_deputies = (d.band_deputies || []).filter((x: { user_id?: string }) => x.user_id !== me);
      d.notifications = (d.notifications || []).filter((n: { user_id?: string }) => n.user_id !== me);
      d.events = [];
      d.event_members = [];
      for (const p of d.profiles || []) if (p.id === me) Object.assign(p, { role: 'member', user_mode: null });
      localStorage.setItem(k, JSON.stringify(d));
      for (const key of Object.keys(localStorage)) if (key.startsWith('bw:')) localStorage.removeItem(key);
      indexedDB.deleteDatabase('bandwith_offline_db');
    },
    { k: DB_KEY, me: DEMO_USER_ID },
  );
  await app.page.goto('/');
  await expect(howToStart(app)).toBeVisible({ timeout: 30_000 });
}

test('220: joining from an invite shows the name and instrument typed for them @smoke', async ({ app }) => {
  // A person the demo band invited, who has no account name, instrument or band yet.
  // Edit the demo database while the app is not running, so it can't write over it.
  await app.page.goto('/favicon.svg');
  await app.page.evaluate(
    ({ k, me, token }) => {
      const d = JSON.parse(localStorage.getItem(k) || '{}');
      const band = d.bands[0];
      const marta = d.profiles.find((p: { email: string }) => p.email === 'marta@example.com');
      d.band_members = d.band_members.filter((m: { user_id: string }) => m.user_id !== me);
      // Nothing of their own either (songs, dates), or they land on their own Home.
      d.bands = (d.bands || []).filter((b: { personal_owner?: string }) => b.personal_owner !== me);
      d.events = (d.events || []).filter((e: { band_id?: string | null }) => e.band_id);
      for (const m of d.band_members) if (m.user_id === marta.id && m.band_id === band.id) m.role = 'admin';
      for (const p of d.profiles) if (p.id === me) Object.assign(p, { full_name: '', instrument: null, user_mode: null, role: 'member' });
      d.demo_deputy_gigs = [];
      d.band_deputies = [];
      d.band_invitations = [{
        id: 'e2e00000-0000-4000-8000-0000000b0220', band_id: band.id, email: 'demo@example.com', role: 'member', status: 'pending', token,
        invited_by: marta.id, invitee_name: 'Marta Cole', invitee_instrument: 'Drums', created_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 6 * 86_400_000).toISOString(),
      }];
      localStorage.setItem(k, JSON.stringify(d));
      for (const key of Object.keys(localStorage)) if (key.startsWith('bw:')) localStorage.removeItem(key);
      indexedDB.deleteDatabase('bandwith_offline_db');
      localStorage.removeItem('bw-demo-session');
      localStorage.setItem('bw-e2e-no-name', '1');
    },
    { k: DB_KEY, me: DEMO_USER_ID, token: TOKEN },
  );
  await app.page.goto(`/?invite=${TOKEN}`);
  await button(app, 'Accept & continue').click();
  await app.page.getByPlaceholder(app.t('Password'), { exact: true }).fill('correct horse battery');
  await button(app, 'Continue').click();

  await expect(heading(app, 'Tell us about you')).toBeVisible({ timeout: 30_000 });
  await expect(text(app, app.t('Your name · from your invite'))).toBeVisible();
  await expect(text(app, 'Marta Cole')).toBeVisible();
  await expect(text(app, app.t('Your instrument * · from your invite'))).toBeVisible();
  await expect(button(app, 'Drums')).toHaveAttribute('aria-pressed', 'true');
  await shot(app, '220');

  // One tap from here: the button says which band.
  await button(app, 'Join {band}', { band: 'Velvet Static' }).click();
  await expect(app.page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
  const db = (await app.readDb()) as Db;
  expect(db.profiles.find((p) => p.id === DEMO_USER_ID)?.full_name).toBe('Marta Cole');
});

test('202: Decline asks first, and then the admin who invited has the notice @smoke', async ({ app }) => {
  await app.editDb(invitedByAnotherBand('demo@example.com'));
  const invite = app.page.getByRole('dialog').filter({ hasText: app.t('Band invite') });
  await invite.getByRole('button', { name: app.t('Decline'), exact: true }).click();
  await expect(app.page.getByTestId('decline-confirm')).toContainText(
    app.t('Decline {band}? {name} will know. To join later you need a new invite.', { band: BAND, name: 'Marta C.' }),
  );
  const invitation = async () => ((await app.readDb()) as Db).band_invitations.find((r) => r.token === TOKEN)?.status;
  expect(await invitation()).toBe('pending');
  await shot(app, '202');

  await invite.getByRole('button', { name: app.t('Decline invite'), exact: true }).click();
  await expect(text(app, app.t('Invite from {band} declined', { band: BAND }))).toBeVisible();
  expect(await invitation()).toBe('declined');
  const db = (await app.readDb()) as Db;
  const marta = db.profiles.find((p) => p.email === 'marta@example.com')!;
  expect(db.notifications.filter((n) => (n.data as { kind?: string } | null)?.kind === 'invite_declined')).toMatchObject([
    { user_id: marta.id, band_id: BAND_ID, title: 'Leo M. declined', body: `Invite to ${BAND}` },
  ]);
});

test('205: an invite for another email can be asked for with this one @smoke', async ({ app }) => {
  await app.editDb(invitedByAnotherBand('leo.gigs@example.com'));
  await app.page.goto(`/?invite=${TOKEN}`);
  const notice = app.page.getByRole('dialog').filter({ hasText: app.t('This invite is for {email}', { email: 'leo.gigs@example.com' }) });
  await expect(notice.getByRole('button', { name: app.t('Ask to join with this email') })).toBeVisible({ timeout: 30_000 });
  await expect(notice.getByRole('button', { name: app.t('Sign out') })).toBeVisible();
  await shot(app, '205');

  await notice.getByRole('button', { name: app.t('Ask to join with this email') }).click();
  await expect(text(app, app.t('Request sent to {band}', { band: BAND }))).toBeVisible();
  await shot(app, '205-asked');
  const db = (await app.readDb()) as Db;
  expect(db.band_join_requests).toMatchObject([{ band_id: BAND_ID, user_id: DEMO_USER_ID, status: 'pending' }]);
  expect(db.notifications.filter((n) => (n.data as { kind?: string } | null)?.kind === 'join_request')).toHaveLength(1);

  // Third walk P3: the same link again says that it waits, with nothing to ask again.
  await app.page.goto(`/?invite=${TOKEN}`);
  const waits = app.page.getByRole('dialog').filter({ hasText: app.t('Request sent, waiting for {band}', { band: BAND }) });
  await expect(waits).toBeVisible({ timeout: 30_000 });
  await expect(waits.getByRole('button')).toHaveText([app.t('Close')]);
  await shot(app, '205-again');
});

/** The computed layer of an invite card, and whether a press at its middle lands on it. */
const layer = (card: Locator) =>
  card.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return { z: getComputedStyle(el).zIndex, onTop: !!at && el.contains(at) };
  });
const twoPane = (app: App) => app.page.evaluate(() => document.documentElement.hasAttribute('data-bw-two-pane'));
const go = async (app: App, detail: Record<string, string>) => {
  await app.page.evaluate((d) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: d })), detail);
  await app.settle();
};

test('206: on two panes the join request card lies over the open gig, and steps aside for an open chat @smoke', async ({ app }) => {
  test.skip(!(await twoPane(app)), 'two panes only: on one pane an open gig hides the card');
  await app.editDb((db) => {
    const band = db.bands[0];
    db.band_join_requests = [{
      id: 'e2e00000-0000-4000-8000-0000000e1000', invitation_id: 'e2e00000-0000-4000-8000-0000000b1000', band_id: band.id,
      user_id: 'e2e00000-0000-4000-8000-0000000f1000', invited_email: 'sam.lee@example.com', accepted_email: 'sam.work@example.com',
      status: 'pending', expires_at: new Date(Date.now() + 6 * 86_400_000).toISOString(), created_at: new Date().toISOString(),
    }];
  });
  const request = app.page.getByRole('dialog').filter({ hasText: 'sam.work@example.com' });
  await expect(request).toBeVisible({ timeout: 30_000 });

  const db = (await app.readDb()) as Db;
  const today = await app.page.evaluate(() => new Date().toISOString().slice(0, 10));
  const gig = db.events.find((e) => e.band_id === db.bands[0].id && String(e.date) >= today)!;
  await go(app, { screen: 'event', eventId: String(gig.id) });
  await expect(app.page.locator('.bw-event-detail').first()).toBeVisible();
  await expect.poll(() => layer(request)).toEqual({ z: '91', onTop: true });
  await shot(app, '206-card-over-gig');

  const chat = db.chats.find((c) => c.band_id === db.bands[0].id)!;
  await go(app, { screen: 'chat', chatId: String(chat.id) });
  await expect(app.page.locator('.bw-chat-detail')).toBeVisible();
  // Walk L1: hidden beside a chat (not half under it), and back once the chat is closed.
  await expect(request).toBeHidden();
  await shot(app, '206-card-beside-chat');
  // The chat closed and the gig too (nothing new comes up over an open page): it was only waiting.
  await systemBack(app);
  await expect(app.page.locator('.bw-chat-detail')).toHaveCount(0);
  await systemBack(app);
  await expect(request).toBeVisible();
});

// Like the invite's own card (PendingInvitesPrompt): it is Home's, and on another tab it covered that tab's list.
test('a join request’s card stays on Home: the Chat list is free, and the card is there on the way back @smoke @ipad-portrait', async ({ app }) => {
  await app.editDb((db) => {
    db.band_join_requests = [{
      id: 'e2e00000-0000-4000-8000-0000000e1000', invitation_id: 'e2e00000-0000-4000-8000-0000000b1000', band_id: db.bands[0].id,
      user_id: 'e2e00000-0000-4000-8000-0000000f1000', invited_email: 'sam.lee@example.com', accepted_email: 'sam.work@example.com',
      status: 'pending', expires_at: new Date(Date.now() + 6 * 86_400_000).toISOString(), created_at: new Date().toISOString(),
    }];
  });
  const request = app.page.getByRole('dialog').filter({ hasText: 'sam.work@example.com' });
  await expect(request).toBeVisible({ timeout: 30_000 });
  await app.tab('Chat');
  await expect(request).toBeHidden();
  await app.tab('Home');
  await expect(request).toBeVisible();
});

test('203: on two panes the "This invite expired" card can be pressed @smoke', async ({ app }) => {
  test.skip(!(await twoPane(app)), 'two panes only (b2-load covers every screen)');
  await go(app, { screen: 'invites', bandId: 'e2e00000-0000-4000-8000-00000000dead' });
  const expired = app.page.getByRole('dialog', { name: app.t('This invite expired') });
  await expect(expired).toBeVisible();
  await expect.poll(() => layer(expired)).toMatchObject({ onTop: true });
  await shot(app, '203-two-pane');
  await expired.getByRole('button', { name: app.t('Close'), exact: true }).last().click({ timeout: 5000 });
  await expect(expired).toHaveCount(0);
});
