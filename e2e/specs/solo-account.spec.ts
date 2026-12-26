import { test, expect, DEMO_USER_ID, type App } from '../fixtures';
import { escapeRe } from '../support/flows';
import { hubRow, openHub } from '../support/hub';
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
