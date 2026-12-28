import path from 'node:path';
import type { Locator } from '@playwright/test';
import { test, expect, DB_KEY, DEMO_USER_ID, type App } from '../fixtures';
import { intoLive, escapeRe, openEventOptions, openEvent, SEED, systemBack } from '../support/flows';

/**
 * Fourth walk, review: an invite link of ours tapped in the phone app is opened by the app itself
 * (openInviteToken, as a link from outside), and whatever page is open, its card comes in front of
 * it, at once; closing the card leaves the person on that page. The card was under an open chat
 * (z-66 under z-80), and the pending one was hidden while any page was open.
 * (On the web a link opens a new tab, so the probe sends the app's own event.)
 */
const BAND = 'Hudson Street Band';
const BAND_ID = 'e2e00000-0000-4000-8000-0000000a1000';
const TOKEN = 'e2e00000-0000-4000-8000-0000000c1000';
type Db = Record<string, Array<Record<string, unknown>>>;

const invite = async (app: App, how: { to: string; status?: string; expired?: boolean; member?: boolean }) => {
  await app.page.goto('/favicon.svg');
  await app.page.evaluate(
    ({ key, how, me, band, token }) => {
      const db = JSON.parse(localStorage.getItem(key)!);
      const now = new Date().toISOString();
      const marta = db.profiles.find((p: any) => p.email === 'marta@example.com');
      const mine = db.profiles.find((p: any) => p.id === me);
      db.bands.push({ ...db.bands[0], id: band, name: 'Hudson Street Band', slug: 'hudson-street-band', created_by: marta.id });
      db.band_members.push({ id: `${band}-m`, band_id: band, user_id: marta.id, role: 'admin', is_active: true, joined_at: now });
      if (how.member) db.band_members.push({ id: `${band}-me`, band_id: band, user_id: me, role: 'member', is_active: true, joined_at: now });
      db.band_invitations = [
        ...(db.band_invitations ?? []),
        {
          id: `${band}-i`, band_id: band, email: how.to === 'me' ? mine.email : how.to, role: 'member', status: how.status ?? 'pending', token,
          invited_by: marta.id, created_at: now, email_sent_at: now,
          expires_at: new Date(Date.now() + (how.expired ? -1 : 6) * 86_400_000).toISOString(),
        },
      ];
      localStorage.setItem(key, JSON.stringify(db));
    },
    { key: DB_KEY, how, me: DEMO_USER_ID, band: BAND_ID, token: TOKEN },
  );
  await app.page.goto('/');
  await app.settle();
};

const tap = (app: App, token = TOKEN) => app.page.evaluate((t) => window.dispatchEvent(new CustomEvent('bw:open-invite', { detail: t })), token);

/** The card is what a finger reaches at its own middle: nothing is drawn over it. */
const inFront = (card: Locator) =>
  card.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!hit && el.contains(hit);
  });

async function openChat(app: App) {
  await app.tab('Chat');
  // Home's own cards leave with Home: the list under the finger is free.
  await app.page.getByRole('button', { name: /^Marta/ }).filter({ visible: true }).first().click();
  const composer = app.page.locator('.bw-chat-detail');
  await expect(composer).toBeVisible();
  await app.settle();
  return composer;
}

const card = (app: App, title: string) => app.page.getByRole('dialog').filter({ hasText: title }).filter({ visible: true }).first();

async function comesInFront(app: App, title: string, name: string) {
  const c = card(app, title);
  await expect(c).toBeVisible();
  await app.settle();
  await expect.poll(() => inFront(c), { message: `${name}: the card is in front` }).toBe(true);
  await app.page.screenshot({ path: path.join('e2e/.results/shots', `invite-${name}-${test.info().project.name}.png`) });
  return c;
}

const CASES: Array<{ name: string; how: Parameters<typeof invite>[1] | null; title: (app: App) => string; offline?: boolean }> = [
  { name: 'for-me', how: { to: 'me' }, title: () => BAND },
  { name: 'other-address', how: { to: 'other@example.com' }, title: (a) => a.t('This invite is for {email}', { email: 'other@example.com' }) },
  { name: 'used', how: { to: 'other@example.com', status: 'accepted' }, title: (a) => a.t('This invite can’t be opened') },
  { name: 'expired', how: { to: 'other@example.com', expired: true }, title: (a) => a.t('This invite can’t be opened') },
  { name: 'member', how: { to: 'other@example.com', status: 'accepted', member: true }, title: (a) => a.t('You’re already in {band}', { band: BAND }) },
];

for (const c of CASES) {
  test(`an invite (${c.name}) opened with a chat open comes in front, and closing it leaves the chat @smoke @ipad-portrait`, async ({ app }) => {
    await invite(app, c.how!);
    await app.page.reload();
    await app.settle();
    const chat = await openChat(app);
    await tap(app);
    const found = await comesInFront(app, c.title(app), c.name);
    await found.getByRole('button', { name: new RegExp(`^(${['Close', 'Not now', 'Decide later'].map((s) => escapeRe(app.t(s))).join('|')})$`, 'i') }).first().click();
    await expect(found).toBeHidden();
    await expect(chat).toBeVisible();
  });
}

test('the same link again after asking says the request waits, over the chat; Back closes only the card @smoke @ipad-portrait', async ({ app }) => {
  await invite(app, { to: 'other@example.com' });
  const chat = await openChat(app);
  await tap(app);
  const first = await comesInFront(app, app.t('This invite is for {email}', { email: 'other@example.com' }), 'ask');
  await first.getByRole('button', { name: app.t('Ask to join with this email') }).click();
  await expect(card(app, app.t('Request sent to {band}', { band: BAND }))).toBeVisible();
  await systemBack(app);
  await expect(card(app, BAND)).toBeHidden();
  await expect(chat).toBeVisible();
  await app.page.waitForTimeout(3200);
  await tap(app);
  await comesInFront(app, app.t('Request sent, waiting for {band}', { band: BAND }), 'asked');
});

test('no signal: the card says so over the chat @smoke @ipad-portrait', async ({ app }) => {
  await invite(app, { to: 'other@example.com' });
  await openChat(app);
  await app.page.evaluate(() => localStorage.setItem('bw-e2e-rpc-faults', JSON.stringify({ bw_preview_invitation: 'fail' })));
  await tap(app);
  await comesInFront(app, app.t('This invite can’t be opened'), 'no-signal');
});

test('over a sheet of an event too @smoke @ipad-portrait', async ({ app }) => {
  await invite(app, { to: 'other@example.com' });
  await openEvent(app, SEED.rehearsalTomorrow);
  const sheet = await openEventOptions(app);
  await tap(app);
  const c = await comesInFront(app, app.t('This invite is for {email}', { email: 'other@example.com' }), 'sheet');
  await c.getByRole('button', { name: app.t('Not now') }).click();
  await expect(sheet).toBeVisible();
});

// Fourth walk, review of the review: nothing is drawn over the stage; the card waits and comes when Live is left.
test('an invite that comes while Live is open waits, and comes by itself after @smoke @ipad-portrait', async ({ app }) => {
  await invite(app, { to: 'other@example.com' });
  await openEvent(app, SEED.rehearsalTomorrow);
  // The day before, a rehearsal's Live is in the page's Options.
  await intoLive(app);
  const stage = app.page.locator('.bw-stage');
  await expect(stage).toBeVisible();
  await app.settle();
  await tap(app);
  await app.page.waitForTimeout(1500);
  const title = app.t('This invite is for {email}', { email: 'other@example.com' });
  await expect(card(app, title)).toHaveCount(0);
  await app.page.screenshot({ path: `e2e/.results/shots/invite-live-${test.info().project.name}.png` });
  await systemBack(app);
  await expect(stage).toBeHidden();
  await comesInFront(app, title, 'after-live');
});

// The card that comes by itself is Home's: on another tab it covered that tab's list (short screens: the rows couldn't be pressed).
test('a pending invite’s own card stays on Home: the Chat list is free, and the card is there on the way back @smoke @ipad-portrait', async ({ app }) => {
  await invite(app, { to: 'me' });
  const pending = card(app, BAND);
  await expect(pending).toBeVisible();
  await app.tab('Chat');
  await expect(pending).toBeHidden();
  await app.tab('Home');
  await expect(pending).toBeVisible();
});
