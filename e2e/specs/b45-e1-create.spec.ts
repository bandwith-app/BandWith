import type { Locator } from '@playwright/test';
import { test, expect, type App } from '../fixtures';
import { escapeRe, eventDetail, isWide, openCreate, openEvent, openEventOptions, pickGigDate, openMonth } from '../support/flows';
import { EVENT_IDS, editSheet, sectionEdit } from '../support/event';

/**
 * Dec 20 feedback, block 4 piece E1 "Create": a gig or a rehearsal says what
 * is missing instead of making it up, and nothing typed is lost on the way.
 * Every test saves the screen it ends on (e2e/.results/shots/<case>-<device>.png).
 */

const U = (n: number) => `${(0x10000000 + n).toString(16)}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const TECH = U(605);
const SAM = U(5);
const BAND2 = 'e2e00000-0000-4000-8000-00000000b002';

const shot = (app: App, name: string) =>
  app.page.screenshot({ path: `e2e/.results/shots/${name}-${test.info().project.name}.png` });
const project = () => test.info().project.name;
const visible = (app: App, name: string | RegExp) =>
  app.page.getByRole('button', { name: typeof name === 'string' ? app.t(name) : name, exact: typeof name === 'string' }).filter({ visible: true });

/** The laptop pose: the calendar is the Planner, whose day agenda has the day's actions. */
const laptop = () => project() === 'duo-laptop';
/** A day of the calendar opened: its panel, or the Planner's deck in the laptop pose. */
async function openDay(app: App, name: RegExp) {
  await app.tab('Calendar');
  await openMonth(app);
  const day = app.page.getByRole(laptop() ? 'gridcell' : 'button', { name }).filter({ visible: true }).first();
  await day.scrollIntoViewIfNeeded();
  await day.click();
}
/** Every button's text stays inside its button (the iPhone's "Propose rehearsal" ran over its border). */
async function textFits(area: Locator) {
  const out = await area.getByRole('button').evaluateAll((els) =>
    els.flatMap((b) => {
      const box = b.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(b);
      const text = range.getBoundingClientRect();
      return text.left < box.left + 8 || text.right > box.right - 8 ? [`${b.textContent}: ${Math.round(text.left - box.left)} left, ${Math.round(box.right - text.right)} right`] : [];
    }),
  );
  expect(out, 'text inside its button').toEqual([]);
}

test('@smoke 72 a gig with no start time says Time TBD: page, sub request, invite', async ({ app }) => {
  test.skip(app.locale !== 'en', 'English copy');
  await app.page.addInitScript(() => {
    const w = window as unknown as { __opened: string[] };
    w.__opened = [];
    window.open = ((u?: string | URL) => {
      w.__opened.push(String(u ?? ''));
      return null;
    }) as typeof window.open;
  });
  await app.editDb((db) => {
    const e = db.events.find((x) => x.id === TECH)!;
    e.start_time = null;
    e.time = null;
    e.end_time = null;
    db.event_members = db.event_members.filter((m) => !(m.event_id === TECH && m.user_id === SAM));
  });
  // The calendar says it too: the card, or the Planner's agenda.
  await app.tab('Calendar');
  if (!laptop()) {
    const card = app.page.locator('[id^="bw-ev-card-"]').filter({ hasText: 'Tech Summit Afterparty' }).filter({ visible: true }).first();
    await expect(card).toContainText(/Time TBD/i);
  }
  await openEvent(app, 'Tech Summit Afterparty');
  const detail = eventDetail(app);
  await expect(detail).toContainText(app.t('Time TBD'));
  const text = (await detail.innerText()).replace(/\s+/g, ' ');
  expect(text, 'no start time made up on the page').not.toMatch(/\b7(:00)?\s?PM\b|19:00/);
  await expect(detail.getByTestId('ed-set-time')).toBeVisible();
  await shot(app, '72-page');

  // Sam joins the lineup: his invite says the time is still to be set.
  await sectionEdit(app, 'LINEUP').click();
  const sheet = editSheet(app, 'Lineup');
  await expect(sheet).toBeVisible();
  await sheet.getByRole('checkbox', { name: 'Sam O.' }).click();
  await sheet.getByRole('button', { name: app.t('Save'), exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect
    .poll(async () =>
      (await app.readDb()).notifications
        .filter((n) => n.user_id === SAM && n.type === 'event_invite' && (n.data as { event_id?: string } | null)?.event_id === TECH)
        .map((n) => String(n.body))
        .join(' | '),
    )
    .toContain('(time TBD)');
  const invite = (await app.readDb()).notifications.filter((n) => n.user_id === SAM && n.type === 'event_invite').map((n) => String(n.body)).join(' | ');
  expect(invite).not.toMatch(/20:00|19:00|\b[78] PM/);
});

/** Through the new-gig steps to Create gig (any number of steps, or the one-screen composer). */
async function createGig(app: App, beforeCreate: () => Promise<void>, onStep?: () => Promise<void>) {
  const create = app.page.getByRole('button', { name: /create gig/i }).filter({ visible: true }).last();
  const next = app.page.getByRole('button', { name: app.t('Next'), exact: true }).filter({ visible: true }).last();
  for (let i = 0; i < 6; i++) {
    if (onStep) await onStep();
    if (await create.isVisible().catch(() => false)) break;
    await next.click();
    await app.settle();
  }
  await beforeCreate();
  await create.click();
}

test('@smoke 78 79 a new gig whose lineup and to-dos do not save: nobody invited, both kept, Try again', async ({ app }) => {
  test.skip(app.locale !== 'en', 'English copy');
  const before = (await app.readDb()).notifications.length;
  await openCreate(app, 'New gig');
  await pickGigDate(app);
  let typedTask = false;
  const addTask = async () => {
    if (typedTask || (await isWide(app))) return;
    const fold = app.page.getByRole('button', { name: /^To-dos & band notes/ }).filter({ visible: true }).first();
    if (!(await fold.isVisible().catch(() => false))) return;
    await fold.click();
    const field = app.page.getByRole('textbox', { name: app.t('Add a to-do') }).filter({ visible: true }).first();
    await field.fill('Print the setlists');
    await field.press('Enter');
    typedTask = true;
  };
  await createGig(
    app,
    async () => {
      // The lineup's save is refused, and so are the to-dos.
      await app.page.evaluate(() => {
        localStorage.setItem('bw-e2e-rpc-faults', JSON.stringify({ bw_save_event_lineup: 'fail' }));
        (window as unknown as { __bwDemoWrites?: Record<string, string> }).__bwDemoWrites = { rehearsal_tasks: 'fail' };
      });
    },
    addTask,
  );
  const card = app.page.getByTestId('ed-unsaved-parts').filter({ visible: true }).first();
  await expect(card).toBeVisible({ timeout: 15_000 });
  await expect(card).toContainText('Lineup not saved. Nobody was invited.');
  await expect(card).toContainText(/ready to invite/);
  if (typedTask) {
    const diag = await app.page.evaluate(() => JSON.stringify({ writes: (window as unknown as { __bwDemoWrites?: unknown }).__bwDemoWrites ?? null }));
    const seen = (((await app.readDb()) as unknown as { rehearsal_tasks?: { title?: string }[] }).rehearsal_tasks ?? []).map((x) => String(x.title));
    await expect(card.locator('[data-part="tasks"]'), `faults ${diag}, tasks in the db ${JSON.stringify(seen)}`).toContainText('1 not saved yet');
  }
  await app.settle();
  await shot(app, '79-unsaved');
  // Nobody was told about a lineup that is not saved.
  const db = await app.readDb();
  const fresh = db.events[db.events.length - 1] as { id: string };
  expect(db.notifications.slice(before).filter((n) => n.type === 'event_invite')).toEqual([]);
  expect(db.event_members.filter((m) => m.event_id === fresh.id)).toEqual([]);

  // Back online: Try again saves the lineup, then invites; the to-dos too.
  await app.page.evaluate(() => {
    localStorage.removeItem('bw-e2e-rpc-faults');
    (window as unknown as { __bwDemoWrites?: Record<string, string> }).__bwDemoWrites = {};
  });
  await card.getByRole('button', { name: app.t('Try again'), exact: true }).click();
  await expect(card).toBeHidden();
  const after = await app.readDb();
  expect(after.event_members.filter((m) => m.event_id === fresh.id).length).toBeGreaterThan(0);
  expectOneInviteEach(after, before, fresh.id);
  if (typedTask) expect(after.rehearsal_tasks.filter((r) => r.event_id === fresh.id).map((r) => r.title)).toContain('Print the setlists');
  // The page has the lineup it just saved.
  await expect(eventDetail(app)).toContainText(/Lineup · \d+ of \d+ confirmed/);
  await expect(eventDetail(app)).not.toContainText('No musicians on the lineup yet');
  // The message slides in from below: at rest it is over the bar.
  await app.settle();
  await shot(app, '78-saved');
});

test('@smoke 78 79 the lineup does not save and another gig is opened meanwhile: said there, with Open', async ({ app }) => {
  test.skip(app.locale !== 'en', 'English copy');
  await openCreate(app, 'New gig');
  await pickGigDate(app);
  await createGig(app, async () => {
    await app.page.evaluate((other) => {
      localStorage.setItem('bw-e2e-rpc-faults', JSON.stringify({ bw_save_event_lineup: 'fail' }));
      // The lineup was refused: another gig (a push tapped) is asked for while the new one is still loading.
      const said = console.error;
      console.error = (...a: unknown[]) => {
        said(...a);
        if (!String(a[0]).startsWith('Member persist issue')) return;
        console.error = said;
        window.setTimeout(() => window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'event', eventId: other } })), 0);
      };
    }, TECH);
  });
  // The toast people see (the alert region itself is only for screen readers).
  const toast = app.page.locator('.bw-toast').filter({ hasText: 'Event created, but not everything was saved or sent.' }).filter({ visible: true }).first();
  await expect(toast).toBeVisible({ timeout: 15_000 });
  await shot(app, '79-unsaved-elsewhere');
  // Open brings the new gig, with what did not save.
  await toast.getByRole('button', { name: /open/i }).click();
  const card = app.page.getByTestId('ed-unsaved-parts').filter({ visible: true }).first();
  await expect(card).toContainText('Lineup not saved. Nobody was invited.');
});

/** Each musician on the lineup but the admin was invited, and only once. */
function expectOneInviteEach(db: Awaited<ReturnType<App['readDb']>>, before: number, eventId: string) {
  const invites = db.notifications.slice(before).filter((n) => n.type === 'event_invite' && (n.data as { event_id?: string } | null)?.event_id === eventId);
  const due = db.event_members.filter((m) => m.event_id === eventId && m.status === 'pending').map((m) => String(m.user_id));
  expect(due.length).toBeGreaterThan(0);
  expect(invites.map((n) => String(n.user_id)).sort()).toEqual([...due].sort());
}

test('@smoke 78 the lineup saves but its invites are refused: said, and sent again', async ({ app }) => {
  test.skip(app.locale !== 'en', 'English copy');
  const before = (await app.readDb()).notifications.length;
  await openCreate(app, 'New gig');
  await pickGigDate(app);
  await createGig(app, async () => {
    await app.page.evaluate(() => {
      (window as unknown as { __bwDemoWrites?: Record<string, string> }).__bwDemoWrites = { notifications: 'fail' };
    });
  });
  const card = app.page.getByTestId('ed-unsaved-parts').filter({ visible: true }).first();
  await expect(card).toBeVisible({ timeout: 15_000 });
  await expect(card).toContainText('Lineup saved, but the invites were not sent.');
  await app.settle();
  await shot(app, '78-invites-unsent');
  const db = await app.readDb();
  const fresh = db.events[db.events.length - 1] as { id: string };
  await app.page.evaluate(() => {
    (window as unknown as { __bwDemoWrites?: Record<string, string> }).__bwDemoWrites = {};
  });
  await card.getByRole('button', { name: app.t('Try again'), exact: true }).click();
  await expect(card).toBeHidden();
  expectOneInviteEach(await app.readDb(), before, fresh.id);
});

test('@smoke 82 a day with a gig opens the day: the gig on top, add and busy under it', async ({ app }) => {
  test.skip(app.locale !== 'en', 'English day names');
  await openDay(app, /^Saturday, November 21,/);
  if (laptop()) {
    const deck = app.page.getByTestId('planner-day').filter({ visible: true }).first();
    await expect(deck.getByRole('button', { name: /Hudson Valley Wedding/ })).toBeVisible();
    for (const name of ['Gig', 'Rehearsal', "I can't make this day"]) await expect(deck.getByRole('button', { name: app.t(name), exact: true })).toBeVisible();
    await textFits(deck.getByTestId('planner-actions'));
    await deck.getByRole('button', { name: app.t("I can't make this day"), exact: true }).click();
    await expect(deck.getByRole('button', { name: app.t("I'm free after all"), exact: true })).toBeVisible();
    await app.settle();
    await shot(app, '82-day');
    return;
  }
  const panel = app.page.getByTestId('day-picker').filter({ visible: true }).first();
  await expect(panel).toBeVisible();
  await expect(eventDetail(app)).toBeHidden();
  await expect(panel.getByRole('button', { name: /Hudson Valley Wedding/ })).toBeVisible();
  await expect(panel.getByRole('button', { name: app.t("I can't make this day"), exact: true })).toBeVisible();
  await panel.getByRole('button', { name: app.t('Add an event'), exact: true }).click();
  for (const kind of ['Gig', 'Rehearsal', 'Quote']) await expect(panel.getByRole('button', { name: new RegExp(`^${kind}$`) })).toBeVisible();
  await panel.scrollIntoViewIfNeeded();
  await app.settle();
  await shot(app, '82-day');
});

test('@smoke 83 a member on an empty day: Personal gig, Propose rehearsal, busy', async ({ app }) => {
  test.skip(app.locale !== 'en', 'English day names');
  await app.setRole('member');
  await openDay(app, /^Wednesday, November 18/);
  const actions = app.page.getByTestId(laptop() ? 'planner-actions' : 'day-member-actions').filter({ visible: true }).first();
  await expect(actions).toBeVisible();
  await expect(actions.getByRole('button', { name: app.t('Personal gig'), exact: true })).toBeVisible();
  await expect(actions.getByRole('button', { name: app.t('Propose rehearsal'), exact: true })).toBeVisible();
  await expect(visible(app, "I can't make this day")).toBeVisible();
  await textFits(actions);
  await actions.scrollIntoViewIfNeeded();
  await app.settle();
  await shot(app, '83-day');
  // Personal gig opens on that day.
  await actions.getByRole('button', { name: app.t('Personal gig'), exact: true }).click();
  await expect(app.page.getByRole('dialog').filter({ visible: true }).last()).toContainText(/Nov(ember)? 18|18 Nov/);
});

test('@smoke 91 Missing info opens the missing field', async ({ app }) => {
  test.skip(app.locale !== 'en', 'English copy');
  test.skip(project() === 'duo-laptop', 'Laptop pose shows the Planner, not the cards');
  await app.editDb((db) => {
    const w = db.events.find((x) => x.id === EVENT_IDS.wedding)!;
    w.venue_name = null;
    w.venue_city = null;
    w.venue_address = null;
    w.venue = null;
  });
  await app.tab('Calendar');
  const card = app.page.locator('[id^="bw-ev-card-"]').filter({ hasText: 'Hudson Valley Wedding' }).filter({ visible: true }).first();
  await card.scrollIntoViewIfNeeded();
  // Two panes side by side: the gig is already open beside the list when the chip is tapped.
  // (A tablet held upright is wide with one pane: there the gig would cover the list.)
  if (await app.page.evaluate(() => document.documentElement.hasAttribute('data-bw-two-pane'))) {
    // The card's own button lies over its text (aria-labelledby: the whole card).
    await card.locator(':scope > button[aria-labelledby]').click();
    await expect(eventDetail(app)).toBeVisible();
    await app.settle();
  }
  // The chip, not the card's own button (named by the card's text, chip included).
  await card.getByRole('button', { name: /^\d+ details missing$/ }).click();
  const pop = app.page.getByTestId('missing-info').filter({ visible: true }).first();
  await expect(pop).toBeVisible();
  // At rest first: a click that finds it still sliding in three times scrolls the page
  // itself, under the sticky header, and a scroll closes the pop-over (CI 12-21).
  await app.settle();
  await pop.getByRole('button', { name: /Missing venue/ }).click();
  const sheet = editSheet(app, 'Venue & location');
  await expect(sheet).toBeVisible();
  await app.settle();
  await shot(app, '91-venue');
});

test('@smoke 92 Indoor only when chosen', async ({ app }) => {
  test.skip(app.locale !== 'en', 'English copy');
  await app.tab('Calendar');
  await app.settle();
  const main = await app.page.locator('main, body').first().innerText();
  expect(main, 'no gig card says INDOOR by itself').not.toMatch(/\bINDOOR\b/);
  await openEvent(app, 'Rooftop Session');
  const ask = eventDetail(app).getByTestId('ed-setting-ask');
  await expect(ask).toBeVisible();
  await shot(app, '92-gig');
  await ask.click();
  const sheet = editSheet(app, 'Venue & location');
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('button', { name: app.t('Indoor'), exact: true })).toHaveAttribute('aria-pressed', 'false');
  await expect(sheet.getByRole('button', { name: app.t('Outdoor'), exact: true })).toHaveAttribute('aria-pressed', 'false');
});

test('@smoke 110 Who is free with every band shown: tap a day, pick the band, create', async ({ app }) => {
  test.skip(app.locale !== 'en', 'English day names');
  await app.editDb((db, { me }) => {
    const now = '2026-01-10T12:00:00.000Z';
    const b = db.bands[0];
    const marta = U(2);
    db.bands.push({ ...b, id: BAND2, name: 'Hudson Horns', slug: 'hudson-horns', created_by: marta, created_at: now });
    db.band_members.push({ id: 'e2e00000-0000-4000-8000-00000000bb01', band_id: BAND2, user_id: me, role: 'member', instrument: 'Vocals', default_fee: 200, is_active: true, joined_at: now, created_at: now });
    db.band_members.push({ id: 'e2e00000-0000-4000-8000-00000000bb02', band_id: BAND2, user_id: marta, role: 'admin', instrument: 'Drums', default_fee: 200, is_active: true, joined_at: now, created_at: now });
  });
  await app.tab('Calendar');
  // Laptop pose: the Planner's own button (the phone's calendar stays under it).
  const open = laptop()
    ? app.page.getByTestId('planner-actions').getByRole('button', { name: app.t("Who's free"), exact: true })
    : app.page.getByTestId('open-who-is-free').filter({ visible: true }).first();
  await open.scrollIntoViewIfNeeded();
  await open.click();
  const sheet = app.page.getByTestId('who-is-free').filter({ visible: true }).first();
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: /^Thu, Nov 19/ }).click();
  const dayPanel = sheet.getByTestId('who-is-free-day');
  await expect(dayPanel).toContainText(/Thu, Nov 19 · \d+ free/);
  await expect(dayPanel.getByRole('button', { name: 'Velvet Static' })).toBeVisible();
  await expect(dayPanel.getByRole('button', { name: 'Hudson Horns' })).toBeVisible();
  await expect(dayPanel.getByRole('button', { name: app.t('New rehearsal'), exact: true })).toBeVisible();
  await expect(dayPanel.getByRole('button', { name: app.t('New gig'), exact: true })).toBeVisible();
  // The band not picked can be read: its name in the panel's own ink.
  const ink = (el: Locator) => el.evaluate((n) => getComputedStyle(n).color);
  expect(await ink(dayPanel.getByRole('button', { name: 'Hudson Horns' }))).toBe(await ink(dayPanel));
  await textFits(dayPanel);
  await dayPanel.scrollIntoViewIfNeeded();
  await app.settle();
  await shot(app, '110-day');
  await dayPanel.getByRole('button', { name: app.t('New gig'), exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect(app.page.getByRole('button', { name: /create gig|next/i }).filter({ visible: true }).first()).toBeVisible();
});

test('@smoke 108 the public title typed with no public link is there on reopening', async ({ app }) => {
  test.skip(app.locale !== 'en', 'English copy');
  await openEvent(app, 'Hudson Valley Wedding');
  const openShare = async () => {
    // Options: the event page's top bar, or the Duo rail's toolbar.
    const options = await openEventOptions(app);
    await options.getByRole('button', { name: app.t('Share this gig'), exact: true }).click();
    const sheet = app.page.getByRole('dialog', { name: new RegExp(escapeRe(app.t('Share this gig')), 'i') }).last();
    await expect(sheet).toBeVisible();
    await app.settle();
    return sheet;
  };
  let sheet = await openShare();
  const field = sheet.getByLabel(app.t('Public title'));
  await field.fill('Velvet Static on the lawn');
  await sheet.getByRole('button', { name: app.t('Close'), exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(async () => (await app.readDb()).public_gigs?.find((g) => g.event_id === EVENT_IDS.wedding)?.title ?? null).toBe('Velvet Static on the lawn');
  sheet = await openShare();
  await expect(sheet.getByLabel(app.t('Public title'))).toHaveValue('Velvet Static on the lawn');
  await shot(app, '108-share');
});
