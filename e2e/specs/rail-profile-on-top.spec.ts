import type { Locator } from '@playwright/test';
import { lastTabName } from '../support/tabs';
import { SEED } from '../support/flows';
import { test, expect, type App } from '../fixtures';

/**
 * iPhone Duo: the rail's "Open profile" shows the Account hub on top of
 * whatever was open, in every posture that has the rail.
 *
 * Seen on the EV Duo simulator (1.0.6 gate, Laptop): from the inbox (the
 * list or a notification) and from Calendar's "Search events", "Open
 * profile" opened the hub (z-60) under the layer (inbox z-101, search z-70),
 * which stayed on screen, so the hub could not be seen or used.
 */

const railProfile = (app: App): Locator =>
  app.page.locator('.bw-duo-rail').getByRole('button', { name: new RegExp(`(^|, )${app.t('Open profile')}$`) });

const whoYouAre = (app: App): Locator =>
  app.page.getByRole('searchbox', { name: app.t('Find a tool or a setting') }).filter({ visible: true }).first();

/** The element is the top-most thing at its own centre. */
async function expectOnTop(el: Locator, what: string) {
  await expect(el).toBeVisible();
  const top = await el.evaluate((e) => {
    const r = e.getBoundingClientRect();
    const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { ok: !!t && (t === e || e.contains(t)), what: t ? `${t.tagName}.${(t as HTMLElement).className}`.slice(0, 120) : 'nothing' };
  });
  expect(top.ok, `${what} is covered by ${top.what}`).toBe(true);
}

async function openProfileFromRail(app: App) {
  await expect(railProfile(app)).toBeVisible();
  await railProfile(app).click();
  await app.settle();
  await expectOnTop(whoYouAre(app), 'the Account hub ("Who you are")');
}

async function openInbox(app: App) {
  await app.tab('Home');
  await app.page.getByRole('button', { name: new RegExp(`^${app.t('Notifications')}, \\d`) }).filter({ visible: true }).first().click();
  await expect(app.page.getByRole('heading', { name: app.t('Inbox'), exact: true })).toBeVisible();
  await app.settle();
}

test.describe('Duo rail: Open profile puts the Account hub on top', () => {
  test.beforeEach(async ({ duo }) => {
    test.skip(!duo, 'the rail is on the iPhone Duo only');
  });

  test('@smoke from the inbox', async ({ app }) => {
    await openInbox(app);
    await openProfileFromRail(app);
    await expect(app.page.getByRole('heading', { name: app.t('Inbox'), exact: true })).toBeHidden();
    await app.check('Account hub from the inbox');
  });

  test('@smoke from a notification', async ({ app }) => {
    await app.editDb((db, { me }) => {
      const wedding = db.events.find((e) => e.title === SEED.wedding)!;
      for (const m of db.event_members) if (m.event_id === wedding.id && m.user_id === me) Object.assign(m, { status: 'pending', responded_at: null });
      db.notifications.push({
        id: 'e2e00000-0000-4000-8000-0000000f0d58', user_id: me, band_id: wedding.band_id, type: 'event_invite', title: `Gig invitation: ${SEED.wedding}`, body: '',
        data: { event_id: wedding.id, event_title: SEED.wedding, event_type: 'gig', requires_rsvp: true }, read: false, priority: 'normal', reference_id: wedding.id, reference_type: 'event', created_at: new Date().toISOString(),
      });
    });
    await openInbox(app);
    // A notification's detail: its own page, or (Book) the page beside the list.
    const detail = app.page.getByRole('button', { name: app.t('Delete notification'), exact: true }).filter({ visible: true });
    // A gig invitation opens its detail page (the others open their screen).
    await app.page.locator('[data-inbox-row] [data-card-primary]').filter({ hasText: SEED.wedding, visible: true }).first().click();
    await app.settle();
    await expect(detail.first()).toBeVisible();
    await openProfileFromRail(app);
    await expect(detail).toHaveCount(0);
    await app.check('Account hub from a notification');
  });

  test('@smoke from Calendar search', async ({ app }) => {
    await app.tab('Calendar');
    await app.page.getByRole('button', { name: app.t('Search events'), exact: true }).filter({ visible: true }).first().click();
    const search = app.page.getByRole('dialog', { name: app.t('Search events') });
    await expect(search).toBeVisible();
    await openProfileFromRail(app);
    await expect(search).toBeHidden();
    await app.check('Account hub from Calendar search');
  });
});

/**
 * Phones: the Settings tab (the nav floats above Calendar's "Search events")
 * opened the hub under the search, which stayed on top. CI merge_group run
 * 46238639087 (android, live-pack-consent.spec.ts:121): a gig opened through
 * Search on a slow machine, then Settings › "Settings & account" could not be
 * clicked, the search intercepted it.
 */
test.describe('Settings tab puts the Account hub on top', () => {
  test.beforeEach(async ({ duo }) => {
    test.skip(!!duo, 'the Duo has the rail profile (above)');
  });

  test('@smoke from Calendar search', async ({ app }) => {
    const tab = app.page.getByRole('button', { name: lastTabName(app.t) }).filter({ visible: true });
    test.skip(!(await tab.count()), 'no Settings tab on this layout');
    await app.tab('Calendar');
    await app.page.getByRole('button', { name: app.t('Search events'), exact: true }).filter({ visible: true }).first().click();
    const search = app.page.getByRole('dialog', { name: app.t('Search events') });
    await expect(search).toBeVisible();
    await tab.first().click();
    await app.settle();
    await expect(search).toBeHidden();
    const row = app.page.getByRole('button', { name: new RegExp(`^${app.t('App settings')}`, 'i') }).first();
    await row.scrollIntoViewIfNeeded();
    await expectOnTop(row, '"Settings & account"');
  });
});
