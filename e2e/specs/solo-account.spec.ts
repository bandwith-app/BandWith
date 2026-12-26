import { test, expect, DB_KEY, DEMO_USER_ID, type App } from '../fixtures';
import { howToStart, onHome } from '../support/arrival';
import { escapeRe, systemBack } from '../support/flows';
import { hubRow, openHub, openHubPage } from '../support/hub';
import { signUpSolo } from '../support/solo';

/**
 * A solo account: "No band yet" on "Your band", the first
 * screen ("Manage personal gigs, sync private rehearsals and track your
 * earnings."). It has no band and no membership.
 *
 * It is never offered something that needs a band or other people (the band
 * chat, proposing a rehearsal, the members list, the band's repertoire, gear,
 * to-do lists, contracts, pricing, plan) unless the entry answers "Band
 * required" with "Create a band"; nothing opens a screen that loads forever
 * (owner's report, 11-24: Settings › Members opened a blank page with a
 * loader that never stopped); and what the solo path promises works.
 */

const SHOTS = process.env.SOLO_SHOTS;

const anyButton = (app: App, source: string) =>
  app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t(source))}`, 'i') }).filter({ visible: true });

/** Nothing on screen is still loading. */
async function nothingLoads(app: App, where: string) {
  await app.settle();
  await expect(app.page.locator('.animate-spin').filter({ visible: true }), `no loader left spinning on ${where}`).toHaveCount(0);
}

async function look(app: App, where: string) {
  await nothingLoads(app, where);
  await app.check(where);
  if (SHOTS) await app.page.screenshot({ path: `${SHOTS}/${test.info().project.name}-${where.replace(/\W+/g, '-')}.png` });
}

const bandRequired = (app: App) => app.page.getByRole('dialog', { name: app.t('Band required'), exact: true });
const chatTab = (app: App) => app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Chat'))}(,|$)`) }).first();

test.describe('solo account: nothing band-only is offered', () => {
  test('@smoke the solo path makes a solo account: no band, no membership', async ({ app }) => {
    await signUpSolo(app);
    const db = await app.readDb();
    const me = (db.profiles || []).find((p) => p.id === DEMO_USER_ID);
    expect(me?.user_mode, 'profiles.user_mode').toBe('solo');
    expect((db.band_members || []).filter((m) => m.user_id === DEMO_USER_ID), 'band memberships').toEqual([]);
    expect((db.bands || []).filter((b) => b.created_by === DEMO_USER_ID && String(b.created_at) > '2026-11-16'), 'bands made by signing up').toEqual([]);

    // Home is the personal calendar: no band role above it, no band to switch to.
    await expect(app.page.getByRole('heading', { level: 1, name: app.t('My calendar') }).first()).toBeVisible();
    await expect(app.page.getByText(app.t('Solo schedule'), { exact: true }).filter({ visible: true }).first()).toBeVisible();
    await expect(anyButton(app, 'Switch band')).toHaveCount(0);
    await look(app, 'solo Home');

    // The empty calendar proposes nothing to a band that is not there
    // ("Propose a rehearsal to the band." was its empty state).
    await app.tab('Calendar');
    await expect(app.page.getByRole('heading', { name: app.t('Nothing scheduled'), exact: true })).toBeVisible();
    await expect(app.page.getByText(app.t('Propose a rehearsal to the band.'), { exact: true })).toHaveCount(0);
    for (const bandOnly of ['Propose rehearsal', 'New rehearsal', 'New gig', 'New quote', 'Rehearsal', 'Quote']) {
      await expect(app.page.getByRole('button', { name: app.t(bandOnly), exact: true }).filter({ visible: true }), bandOnly).toHaveCount(0);
    }
    await look(app, 'solo Calendar, empty');
    await app.tab('Home');

    // Still solo after closing and opening the app (not sent back to the onboarding).
    await app.page.reload();
    await expect(app.page.getByRole('heading', { level: 1, name: app.t('My calendar') }).first()).toBeVisible({ timeout: 30_000 });
  });

  test('@smoke Create offers the personal gig only, and it lands on the calendar with its fee', async ({ app }) => {
    await signUpSolo(app);
    await app.tab('Create');
    const menu = app.page.getByRole('dialog').last();
    await expect(menu.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Add personal gig'))}`, 'i') })).toBeVisible();
    for (const bandOnly of ['Propose rehearsal', 'New rehearsal', 'New gig', 'New quote']) {
      await expect(menu.getByRole('button', { name: new RegExp(`^${escapeRe(app.t(bandOnly))}`, 'i') }), bandOnly).toHaveCount(0);
    }
    await look(app, 'solo Create menu');

    await menu.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Add personal gig'))}`, 'i') }).click();
    await app.page.getByPlaceholder(app.t('e.g. Solo acoustic set @ The Blue Room'), { exact: true }).fill('Riverside solo set');
    await app.page.getByPlaceholder('0.00', { exact: true }).fill('150');
    await look(app, 'solo personal gig form');
    await app.page.getByRole('button', { name: app.t('Create personal gig'), exact: true }).click();
    await expect(app.page.getByRole('button', { name: app.t('Create personal gig'), exact: true })).toHaveCount(0);

    // Saved as the account's own gig, with its fee (the earnings tracker's row).
    await expect
      .poll(async () => {
        const db = await app.readDb();
        const gig = (db.events || []).find((e) => e.title === 'Riverside solo set');
        if (!gig) return null;
        const mine = (db.event_members || []).find((m) => m.event_id === gig.id && m.user_id === DEMO_USER_ID);
        return { band: gig.band_id ?? null, fee: Number(mine?.fee ?? NaN) };
      })
      .toEqual({ band: null, fee: 150 });

    await app.tab('Calendar');
    await expect(app.page.getByText('Riverside solo set').filter({ visible: true }).first()).toBeVisible();
    // The calendar offers no band event either.
    for (const bandOnly of ['Propose rehearsal', 'New rehearsal', 'New gig', 'New quote']) {
      await expect(anyButton(app, bandOnly), bandOnly).toHaveCount(0);
    }
    await look(app, 'solo Calendar');

    // Earnings: the fee counts as upcoming pay on Home, next to the gig.
    await app.tab('Home');
    // Home's cards on two panes, one line of numbers on a phone (2.0): the same words, and the line's
    // name goes on with the word read under the number ("Pay coming up: $150 Coming up").
    await expect(app.page.getByLabel(new RegExp(`^(${escapeRe(app.t('PAY COMING UP'))}|${escapeRe(app.t('Pay coming up'))}): \\D*150( |$)`)).first()).toBeVisible();
    await expect(app.page.getByText('Riverside solo set').filter({ visible: true }).first()).toBeVisible();
    await look(app, 'solo Home with a gig');
  });

  // Plan live-v2 A5: no band, nobody to chat with, so no Chat tab (it used
  // to answer "Band required"). The way to a band stays in Settings.
  test('@smoke there is no Chat tab; Home, Calendar and Settings stay', async ({ app }) => {
    await signUpSolo(app);
    await expect(chatTab(app)).toHaveCount(0);
    await expect(app.page.getByRole('tablist', { name: app.t('Chat filters'), exact: true })).toHaveCount(0);
    for (const tab of ['Home', 'Calendar']) {
      await expect(app.page.getByRole('button', { name: app.t(tab), exact: true }).filter({ visible: true }).first(), tab).toBeVisible();
    }
    await expect(bandRequired(app)).toHaveCount(0);
    await look(app, 'solo tab bar, no Chat');
  });

  test('@smoke Settings shows no members, band assets, band settings or plan, only the way to a band', async ({ app }) => {
    await signUpSolo(app);
    await openHub(app);
    await expect(app.page.getByText(app.t('Solo schedule'), { exact: true }).filter({ visible: true }).first()).toBeVisible();
    // The row the owner tapped: it opened a page that loaded forever.
    await expect(anyButton(app, 'Members')).toHaveCount(0);
    for (const row of ['Repertoire', 'Gear & inventory', 'Contracts & docs', 'To-do lists', 'Pricing, fees & services', 'Band settings', 'New band']) {
      await expect(hubRow(app, row), row).toBeHidden();
    }
    await expect(app.page.getByRole('heading', { name: app.t('Band assets & workflows'), exact: true })).toHaveCount(0);
    await expect(app.page.getByRole('button', { name: app.t('Create a band'), exact: true }).filter({ visible: true })).toHaveCount(1);
    await look(app, 'solo Settings');

    // Settings & account: no plan (a plan is a band's).
    await hubRow(app, 'Settings & account').click();
    await expect(anyButton(app, 'Privacy & account').first()).toBeVisible();
    await expect(anyButton(app, 'Plan')).toHaveCount(0);
    await look(app, 'solo Settings & account');

    // Help & support: the Academy and the solo guided tour (Part N, owner
    // 11-29: no band's admin or member cards; a deputy has its own).
    await anyButton(app, 'Help & support').first().click();
    await expect(anyButton(app, 'BandWith Academy').first()).toBeVisible();
    await expect(anyButton(app, 'Show the tour again').first()).toBeVisible();
    await look(app, 'solo Help & support');
  });
});

/** Leo in one band only, as a member; `own`: a song in his own place; `sub`: another band asks him as a sub. */
async function inOneBand(app: App, own: boolean, sub = false) {
  await app.page.addInitScript(
    ({ k, me, own, sub }) => {
      if (sessionStorage.getItem('bw-e2e-one-band')) return;
      sessionStorage.setItem('bw-e2e-one-band', '1');
      const d = JSON.parse(localStorage.getItem(k) || '{}');
      const band = d.bands.find((b: { name: string }) => b.name === 'Velvet Static').id;
      d.band_members = d.band_members.filter((m: { user_id: string; band_id: string }) => m.user_id !== me || m.band_id === band);
      for (const m of d.band_members) if (m.band_id === band) m.role = m.user_id === me ? 'member' : 'admin';
      d.events = d.events.filter((e: { band_id: string | null }) => e.band_id);
      d.demo_deputy_gigs = sub ? d.demo_deputy_gigs.filter((g: { event_title: string }) => g.event_title === 'Jazz Brunch') : [];
      d.notifications = d.notifications.filter((n: { user_id?: string }) => n.user_id !== me);
      if (own) {
        const place = 'e2e00000-0000-4000-8000-0000000c0001';
        d.bands.push({ id: place, name: 'My songs', is_personal: true, personal_owner: me, created_at: new Date().toISOString() });
        d.songs.push({ ...d.songs[0], id: 'e2e00000-0000-4000-8000-0000000c0002', band_id: place, title: 'Pier Lights' });
      }
      for (const p of d.profiles) if (p.id === me) p.user_mode = 'member';
      localStorage.setItem(k, JSON.stringify(d));
      for (const key of Object.keys(localStorage)) if (key.startsWith('bw:')) localStorage.removeItem(key);
      indexedDB.deleteDatabase('bandwith_offline_db');
    },
    { k: DB_KEY, me: DEMO_USER_ID, own, sub },
  );
  await app.page.reload();
  await onHome(app);
}

test.describe('the only band is gone', () => {
  // The Duo's laptop posture has its own Home: the next date and what to answer, nothing else.
  test.beforeEach(() => test.skip(test.info().project.name === 'duo-laptop', 'Home there is the next date only'));
  test('@smoke left while the app was closed: songs of his own open his own Home, not "How do you start?"', async ({ app }) => {
    await inOneBand(app, true);
    await app.page.goto('/favicon.svg');
    await app.page.evaluate(({ k, me }) => {
      const d = JSON.parse(localStorage.getItem(k) || '{}');
      d.band_members = d.band_members.filter((m: { user_id: string }) => m.user_id !== me);
      localStorage.setItem(k, JSON.stringify(d));
      // Another device: nothing kept here.
      for (const key of Object.keys(localStorage)) if (key.startsWith('bw:')) localStorage.removeItem(key);
      indexedDB.deleteDatabase('bandwith_offline_db');
    }, { k: DB_KEY, me: DEMO_USER_ID });
    await app.page.goto('/');
    const start = app.page.getByTestId('solo-start');
    await expect(start).toBeVisible({ timeout: 30_000 });
    for (const way of ['My songs', 'Join a band', 'Create a band']) await expect(start.getByRole('button', { name: new RegExp(`^${escapeRe(app.t(way))}`) })).toBeVisible();
    await expect(howToStart(app)).toHaveCount(0);
    await look(app, 'own Home, on another device');
    const me = ((await app.readDb()).profiles || []).find((p) => p.id === DEMO_USER_ID);
    expect(me?.user_mode, 'kept for every device').toBe('solo');
  });

  test('@smoke a band that asks him as a sub is said first on his own Home, and answered from there', async ({ app }) => {
    await inOneBand(app, true, true);
    await app.editDb((db, { me }) => {
      db.band_members = db.band_members.filter((m) => m.user_id !== me);
      for (const p of db.profiles) if (p.id === me) p.user_mode = 'solo';
    });
    const ask = app.page.locator('[data-turn="sub"]').filter({ visible: true });
    await expect(ask).toHaveCount(1, { timeout: 30_000 });
    await expect(ask).toContainText(/Are you in\?.*The Late Shift/i);
    await expect(ask).toContainText(/Jazz Brunch/i);
    await expect(app.page.getByTestId('solo-start')).toHaveCount(0);
    await look(app, 'own Home, asked as a sub');
    await ask.getByRole('button').click();
    await app.page.getByRole('button', { name: app.t("I'm in"), exact: true }).filter({ visible: true }).first().click();
    await app.settle();
    await systemBack(app);
    // Answered: nothing asks any more, and the gig is the next date.
    await expect(ask).toHaveCount(0);
    await expect(app.page.getByTestId('next-up').filter({ visible: true }).first()).toContainText(/The Late Shift.*Jazz Brunch/is);
    await look(app, 'own Home, a gig ahead as a sub');
    // "Next up · Calendar": it is there too, under its band, and opens Sub gigs.
    await app.tab('Calendar');
    const date = app.page.getByTestId('date-row').filter({ hasText: 'Jazz Brunch', visible: true });
    await expect(date).toHaveCount(1);
    await expect(date).toContainText('The Late Shift');
    await expect(date).toContainText('$150');
    await look(app, 'own Calendar, a gig ahead as a sub');
    await date.getByRole('button').first().click();
    await expect(app.page.getByRole('heading', { name: app.t('Sub gigs') }).filter({ visible: true }).first()).toBeVisible();
  });

  test('left from the app: his own Home says what stayed and what didn’t, and nothing of the band is on it', async ({ app }) => {
    await inOneBand(app, true);
    await openHubPage(app, 'Members');
    await app.page.getByRole('button', { name: /Leo M\./ }).filter({ visible: true }).last().click();
    await app.settle();
    const leave = app.t('Leave band');
    await app.page.getByRole('button', { name: leave }).or(app.page.getByRole('menuitem', { name: leave })).filter({ visible: true }).first().click();
    await app.settle();
    await app.page.getByRole('dialog').last().getByRole('button', { name: leave, exact: true }).click();
    await expect(app.page.getByTestId('left-band')).toHaveText(
      app.t('You’re no longer in {band}. Your own songs are still here; the band’s recordings and scores aren’t.', { band: 'Velvet Static' }),
      { timeout: 30_000 },
    );
    await expect(howToStart(app)).toHaveCount(0);
    await expect(app.page.getByRole('button', { name: app.t('Live'), exact: true }).filter({ visible: true })).toHaveCount(0);
    await look(app, 'own Home, right after the band');
  });
});
