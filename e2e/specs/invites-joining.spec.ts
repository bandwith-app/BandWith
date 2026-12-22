import type { Locator } from '@playwright/test';
import { test, expect, DB_KEY, DEMO_USER_ID, type App } from '../fixtures';
import { escapeRe } from '../support/flows';

/**
 * Dec 20 feedback, block 5 H3, the invitee's side and the first steps: 200, 202,
 * 205, 220, 221 and 222. Each test saves its after screen to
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
const card = (app: App, source: string) => app.page.getByRole('radio', { name: new RegExp(escapeRe(app.t(source))) });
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

/** A new account on this device: signed in, no band yet, at "What brings you here?". */
async function asNewAccount(app: App) {
  await app.page.evaluate(
    ({ k, me }) => {
      const d = JSON.parse(localStorage.getItem(k) || '{}');
      d.band_members = (d.band_members || []).filter((m: { user_id: string }) => m.user_id !== me);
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
  await app.page.reload();
  await expect(heading(app, 'What brings you here?')).toBeVisible({ timeout: 30_000 });
}

/** What brings you here? → Name your band → Tell us about you: at the Invite step. */
async function makeBand(app: App) {
  await asNewAccount(app);
  await card(app, 'Manage my band').click();
  await button(app, 'Continue').click();
  await expect(heading(app, 'Name your band')).toBeVisible();
  await app.page.getByPlaceholder('The Groovemasters').fill(BAND);
  await button(app, 'Continue').click();
  await expect(heading(app, 'Tell us about you')).toBeVisible({ timeout: 15_000 });
  await button(app, 'Guitar').click();
  await button(app, 'Continue').click();
  await expect(heading(app, 'Invite your bandmates')).toBeVisible();
}

async function queueInvite(app: App, email: string) {
  await app.page.getByLabel(app.t('Email address'), { exact: true }).fill(email);
  await button(app, 'Add bandmate').click();
  await button(app, 'Add to list').click();
  await expect(text(app, email)).toBeVisible();
}

/** The popular songs' pills, by title and artist. */
const SONGS: Array<[string, string]> = [
  ['Superstition', 'Stevie Wonder'],
  ['Billie Jean', 'Michael Jackson'],
  ['I Feel Good', 'James Brown'],
  ['September', 'Earth, Wind & Fire'],
  ['Valerie', 'Amy Winehouse'],
  ['Uptown Funk', 'Bruno Mars'],
];

async function pickSongs(app: App, count: number) {
  await expect(heading(app, 'Build your repertoire')).toBeVisible();
  for (const [title, artist] of SONGS.slice(0, count)) {
    await app.page.getByRole('button', { name: app.t('{title} by {artist}', { title, artist }), exact: true }).click();
  }
  await button(app, 'Continue').click();
}

/** The demo band rows of the band made in the onboarding. */
async function madeBand(app: App) {
  const db = (await app.readDb()) as Db;
  const band = db.bands.find((b) => b.name === BAND);
  return {
    exists: !!band,
    songs: band ? (db.songs ?? []).filter((s) => s.band_id === band.id).length : 0,
  };
}

test('200: the last screen says which invite went and which email did not, with Share link @smoke', async ({ app }) => {
  await makeBand(app);
  await queueInvite(app, 'marta.cole@example.com');
  await button(app, 'Send {count} invite', { count: 1 }).click();
  await expect(heading(app, 'Build your repertoire')).toBeVisible();
  await button(app, 'Skip for now').click();
  await expect(heading(app, 'Ready to rock.')).toBeVisible();
  await expect(text(app, app.t('Invite sent'))).toBeVisible();

  await app.page.evaluate(() => localStorage.setItem('bw-e2e-fn-faults', JSON.stringify({ 'send-email': 'fail' })));
  await button(app, 'Invite another bandmate').click();
  const sheet = app.page.getByRole('dialog').filter({ visible: true }).last();
  await sheet.getByLabel(app.t('Email address'), { exact: true }).fill('jonah.reed@example.com');
  await sheet.getByRole('button', { name: app.t('Send invite'), exact: true }).click();
  await expect(text(app, app.t('Email not sent to {email}. Share the link so they can join.', { email: 'jonah.reed@example.com' }))).toBeVisible();
  await sheet.getByRole('button', { name: app.t('Done'), exact: true }).click();

  const rows = app.page.getByRole('list', { name: app.t('Invited ({count})', { count: 2 }) }).getByRole('listitem');
  await expect(rows.filter({ hasText: 'marta.cole@example.com' })).toContainText(app.t('Invite sent'));
  const jonah = rows.filter({ hasText: 'jonah.reed@example.com' });
  await expect(jonah).toContainText(app.t('Email not sent'));
  await expect(jonah.getByRole('button', { name: app.t('Share link') })).toBeVisible();
  await jonah.scrollIntoViewIfNeeded();
  await shot(app, '200');
});

test('221: choosing solo after the band was made asks first, with what goes @smoke', async ({ app }) => {
  test.slow();
  await makeBand(app);
  await queueInvite(app, 'marta.cole@example.com');
  await queueInvite(app, 'jonah.reed@example.com');
  await button(app, 'Send {count} invites', { count: 2 }).click();
  await pickSongs(app, 6);
  await expect(heading(app, 'Ready to rock.')).toBeVisible();
  await expect.poll(async () => (await madeBand(app)).songs).toBe(6);

  // Back, step by step, to the first question.
  await app.page.keyboard.press('Escape');
  for (const title of ['Build your repertoire', 'Invite your bandmates', 'Tell us about you', 'Name your band']) {
    await expect(heading(app, title)).toBeVisible();
    await button(app, 'Back').click();
  }
  await expect(heading(app, 'What brings you here?')).toBeVisible();

  const ask = () => app.page.getByRole('dialog').filter({ hasText: app.t('Remove {band}?', { band: BAND }) });
  const goSolo = async () => {
    await card(app, 'Solo schedule').click();
    await button(app, 'Continue').click();
    await expect(ask()).toBeVisible();
  };
  await goSolo();
  const items = app.t('{a} and {b}', { a: app.t('{count} songs', { count: 6 }), b: app.t('{count} invites', { count: 2 }) });
  await expect(ask()).toContainText(app.t('This removes {items} too.', { items }));
  await shot(app, '221');
  await ask().getByRole('button', { name: app.t('Keep the band') }).last().click();
  await expect(ask()).toHaveCount(0);
  await expect(heading(app, 'What brings you here?')).toBeVisible();
  expect(await madeBand(app)).toMatchObject({ exists: true, songs: 6 });

  await goSolo();
  await ask().getByRole('button', { name: app.t('Remove it') }).click();
  await expect(heading(app, 'Tell us about you')).toBeVisible();
  expect((await madeBand(app)).exists).toBe(false);
});

test('222: songs that did not save are counted on the last screen, and Try again saves them @smoke', async ({ app }) => {
  await makeBand(app);
  await button(app, 'Skip for now').click();
  await app.page.evaluate(() => {
    (window as unknown as { __bwDemoWrites?: Record<string, string> }).__bwDemoWrites = { songs: 'fail' };
  });
  await pickSongs(app, 3);
  await expect(heading(app, 'Ready to rock.')).toBeVisible();
  const unsaved = app.page.getByTestId('onboarding-unsaved');
  await expect(unsaved).toContainText(app.t('{count} songs not saved', { count: 3 }));
  await shot(app, '222');

  await app.page.evaluate(() => {
    (window as unknown as { __bwDemoWrites?: Record<string, string> }).__bwDemoWrites = {};
  });
  await unsaved.getByRole('button', { name: app.t('Try again') }).click();
  await expect(unsaved).toHaveCount(0);
  expect((await madeBand(app)).songs).toBe(3);
  await shot(app, '222-saved');
});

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

  await button(app, 'Continue').click();
  const join = button(app, 'Join {band}', { band: 'Velvet Static' });
  await expect(join).toBeVisible();
  await expect(text(app, 'Marta Cole')).toBeVisible();
  await shot(app, '220-join');
  await join.click();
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

test('206: on two panes the join request card lies over the open gig, and under an open chat @smoke', async ({ app }) => {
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
  await expect.poll(async () => (await layer(request)).z).not.toBe('91');
  await shot(app, '206-card-under-chat');
});

test('203: on two panes the "This invite expired" card can be pressed @smoke', async ({ app }) => {
  test.skip(!(await twoPane(app)), 'two panes only (b2-load covers every screen)');
  await go(app, { screen: 'invites', bandId: 'e2e00000-0000-4000-8000-00000000dead' });
  const expired = app.page.getByRole('dialog', { name: app.t('This invite expired') });
  await expect(expired).toBeVisible();
  await expect.poll(() => layer(expired)).toEqual({ z: '91', onTop: true });
  await shot(app, '203-two-pane');
  await expired.getByRole('button', { name: app.t('OK'), exact: true }).click({ timeout: 5000 });
  await expect(expired).toHaveCount(0);
});
