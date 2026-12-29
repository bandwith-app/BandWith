import { expect, type Locator } from '@playwright/test';
import { DB_KEY, DEMO_USER_ID, type App } from '../fixtures';

/**
 * Shared steps. Keep them about what the user does ("open the gig from the
 * calendar"), not about how the DOM is built.
 */

/** Demo seed titles (src/lib/demo/seed.ts). Today is Monday 16 Nov 2026. */
export const SEED = {
  gigToday: 'Rooftop Session', // gig today 21:00, client Aurora Events, fee 1800
  rehearsalTomorrow: 'Weekly rehearsal', // rehearsal tomorrow, Blackbox Studios
  wedding: 'Hudson Valley Wedding', // gig in 5 days, rider + stage plot, client Emma Parker
  rehearsalNext: 'New songs rehearsal',
  tentativeGig: 'Jazz Club Night', // still a quote; Leo's RSVP pending
  corporateGig: 'Tech Summit Afterparty', // client Northwind Conferences
  personal: 'Vocal lesson', // personal gig (no band)
  quoteDraft: '40th birthday party', // quote draft, Rachel Kim
  poll: 'Extra rehearsal next week',
  members: ['Marta C.', 'Jonah R.', 'Lena P.', 'Sam O.'],
  me: 'Leo M.',
  clients: ['Aurora Events', 'Emma Parker', 'Northwind Conferences', 'Rachel Kim'],
} as const;

/** The open event detail layer (gig, rehearsal, personal gig, quote). */
export const eventDetail = (app: App): Locator => app.page.locator('.bw-event-detail').last();

/** Calendar tab → the event's card in the agenda → its detail. */
export async function openEvent(app: App, title: string) {
  // Search still open: an event opened from it and then closed (Back, or an
  // answer that closes it) lands on its results, which cover the Calendar
  // and its Search button. Find the event there, as the user would
  // ("RSVP (gig): INVITED → ACCEPT → REOPEN", when INVITED went by Search).
  if (await searchLayer(app).isVisible()) return openFromSearch(app, title);
  await app.tab('Calendar');
  // The Calendar must be up before the card is looked for. On a slow machine
  // Home is still mounted after the tab press, and in Duo Laptop pose its Band
  // desk has an "Open <gig>" button that matches the title. The check below
  // passed on that button, Home then went away, and the click waited on the
  // Calendar's own card, which lies under the Planner there (CI 11-23).
  await expect(app.page.getByRole('button', { name: app.t('Search events'), exact: true }).filter({ visible: true }).first()).toBeVisible();
  // Never the month's day of wide screens (2.0): it names its events, and opens the day, not the event.
  const card = eventCard(app, title);
  // Duo Laptop pose shows the Planner (month grid + one day's agenda): an
  // event on another day is not on screen there, so find it like a user,
  // with Search.
  const reachable = await canBeTapped(card, 2500);
  if (!reachable) {
    await app.page.getByRole('button', { name: app.t('Search events'), exact: true }).filter({ visible: true }).first().click();
    await openFromSearch(app, title);
    return;
  }
  await openEventHere(app, title);
}

/** The Search events layer (results over the Calendar). */
const searchLayer = (app: App): Locator => app.page.getByRole('dialog', { name: app.t('Search events') }).last();

/** In the open Search: types the title and opens its result. */
async function openFromSearch(app: App, title: string) {
  await app.page.getByPlaceholder(app.t('Search title, venue, city, client…')).filter({ visible: true }).first().fill(title);
  await app.settle();
  await searchLayer(app).getByRole('button', { name: new RegExp(escapeRe(title), 'i') }).first().click();
  await expectEventOpen(app, title);
}

/**
 * Could a tap land on `target` within `timeout`? On screen (scrolled into
 * view), enabled, and the topmost element at its centre: what a trial click
 * checks, without ever pressing. A trial click (Playwright 1.65.1) can press
 * for real when its timeout cuts it short, which opened the event under the
 * helper and sent it to Search (member-readonly, duo-open and phone-portrait).
 */
async function canBeTapped(target: Locator, timeout: number): Promise<boolean> {
  const until = Date.now() + timeout;
  // The same element must be tappable on two looks in a row: one look can
  // land on a screen that is on its way out (see openEvent).
  let seen = '';
  for (;;) {
    const sig = await target
      .evaluate((el) => {
        if (!(el instanceof HTMLElement) || !el.isConnected) return '';
        if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') return '';
        el.scrollIntoView({ block: 'center', inline: 'nearest' });
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) return '';
        const style = getComputedStyle(el);
        if (style.visibility === 'hidden' || style.display === 'none' || style.pointerEvents === 'none') return '';
        const x = r.left + r.width / 2;
        const y = r.top + r.height / 2;
        if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) return '';
        const top = document.elementFromPoint(x, y);
        if (!top || !(top === el || el.contains(top))) return '';
        return `${el.getAttribute('aria-label') ?? ''}|${el.getAttribute('aria-labelledby') ?? ''}|${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)}`;
      }, undefined, { timeout: Math.max(1, until - Date.now()) })
      .catch(() => '');
    if (sig && sig === seen) return true;
    seen = sig;
    if (Date.now() >= until) return false;
    await new Promise((r) => setTimeout(r, 250));
  }
}

async function expectEventOpen(app: App, title: string) {
  const detail = eventDetail(app);
  await expect(detail).toBeVisible();
  await expect(detail.getByText(title, { exact: false }).first()).toBeVisible();
  await app.settle();
}

/** An event's card: any button with its title that isn't a day of the month. */
const eventCard = (app: App, title: string): Locator =>
  app.page.getByRole('button', { name: new RegExp(escapeRe(title), 'i') }).and(app.page.locator(':not([data-month-day])')).first();

/** Opens an event whose card is already on screen. */
export async function openEventHere(app: App, title: string) {
  await eventCard(app, title).click();
  await expectEventOpen(app, title);
}

/** The in-app Back of the top layer ("Back, offline" while it carries the no-signal mark). */
export async function back(app: App) {
  const name = app.t('Back');
  await app.page.getByRole('button', { name: new RegExp(`^(${escapeRe(name)}|${escapeRe(app.t('{name}, offline', { name }))})$`) }).last().click();
  await app.settle();
}

/** A sheet/dialog layer by its title text. */
export const sheetTitled = (app: App, title: string): Locator =>
  app.page.getByRole('dialog').filter({ hasText: title }).last();

export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Money as the app prints it in English for the demo band ($1,800). */
export const usd = (n: number) => `$${n.toLocaleString('en-US')}`;

/**
 * System Back as the user gives it: Android Back / Escape on a keyboard.
 * Escape typed inside a field belongs to the field (src/lib/backStack.ts),
 * so the focus leaves the field first, as it does when Back is pressed.
 */
/** Home's "Your turn" with nothing behind "5 more" (a phone shows the first five; the demo's requests as a sub come first). */
export async function wholeTurn(app: App) {
  const list = app.page.getByTestId('your-turn').filter({ visible: true }).last();
  await expect(list.getByRole('listitem').first()).toBeVisible();
  const more = list.getByRole('button', { name: new RegExp(`^${app.t('{count} more', { count: '\\d+' })}$`) });
  if (await more.isVisible()) await more.click();
  return list;
}

export async function systemBack(app: App) {
  await app.page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
  await app.page.keyboard.press('Escape');
}

/**
 * The event page's one Options sheet (U2.2 part 2): edit, Add to calendar,
 * Revert to quote, Delete / Drop out. Its "…" sits in the page's top bar, or
 * in the iPhone Duo's rail (outside the detail pane).
 */
export async function openEventOptions(app: App): Promise<Locator> {
  const button = eventOptionsButton(app);
  await expect(button).toBeVisible();
  // The page may still be sliding in: a click on it makes Playwright scroll, and the pinned bar covers the button.
  await app.settle();
  await button.click();
  const sheet = app.page.getByRole('dialog', { name: new RegExp(escapeRe(app.t('Options'))) }).last();
  await expect(sheet).toBeVisible();
  await app.settle();
  return sheet;
}

/** The event page's "…": in its top bar, or in the Duo rail's toolbar. */
export function eventOptionsButton(app: App): Locator {
  const name = { name: app.t('Options'), exact: true };
  return eventDetail(app)
    .getByRole('button', name)
    .or(app.page.getByRole('toolbar', { name: app.t('Screen actions, search and profile') }).getByRole('button', name))
    .filter({ visible: true })
    .first();
}

/** The rows of the event's Options ([] when it has none): opens, reads, closes. */
export async function eventOptionRows(app: App): Promise<string[]> {
  await expect(eventDetail(app)).toBeVisible();
  await app.settle();
  if ((await eventOptionsButton(app).count()) === 0) return [];
  const sheet = await openEventOptions(app);
  const rows = (await sheet.getByRole('button').evaluateAll((els) => els.map((e) => e.getAttribute('data-action')))).filter(
    (k): k is string => !!k,
  );
  await systemBack(app);
  await expect(sheet).toBeHidden();
  return rows;
}

/** Options → one of its rows ("Revert to quote", "Delete this rehearsal"…). */
export async function eventOption(app: App, row: string) {
  const sheet = await openEventOptions(app);
  // A row can carry a hint under its label ("Removes everything").
  await sheet.getByRole('button', { name: new RegExp(`^${escapeRe(app.t(row))}`) }).first().click();
  await expect(sheet).toBeHidden();
}

/** Options → "Cancel gig" → the question that names the gig (B2) → "Cancel gig". */
export async function cancelGig(app: App, sheet: Locator, name: string) {
  await sheet.locator('[data-action="cancel"]').click();
  const ask = app.page.getByRole('dialog', { name: app.t('Cancel {name}?', { name }) }).last();
  await ask.getByRole('button', { name: app.t('Cancel gig'), exact: true }).click();
}

/** A repeating rehearsal → Options → Delete → "Cancel this date" (its row names the date and who is told). */
export async function cancelThisDate(app: App) {
  await eventOption(app, 'Delete this rehearsal');
  await datesQuestion(app).getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Cancel this date'))}`) }).click();
}
export const datesQuestion = (app: App) => app.page.getByRole('dialog', { name: app.t('This date or all of them?') });

/** Into the band's live screen: its button when it is time for it (Live, or Rehearse), else the page's Options. */
export async function intoLive(app: App) {
  await app.settle();
  const names = ['Open Live', 'Rehearse'].map((x) => escapeRe(app.t(x))).join('|');
  const button = app.page.getByRole('button', { name: new RegExp(`^(${names})$`) }).filter({ visible: true }).first();
  if (await button.isVisible().catch(() => false)) return button.click();
  const sheet = await openEventOptions(app);
  await sheet.locator('[data-action="live"]').click();
  await expect(sheet).toBeHidden();
}

/**
 * The Calendar opens on the whole month. On a phone on its side it is one week:
 * this opens the month there (a no-op everywhere else).
 */
export async function openMonth(app: App) {
  const toggle = app.page.getByTestId('toggle-month').filter({ visible: true }).first();
  if ((await toggle.count()) && (await toggle.getAttribute('aria-expanded')) === 'false' && (await canBeTapped(toggle, 2500))) {
    await toggle.click();
    await app.settle();
  }
}

/** The Calendar's type filter: a pill that names what is shown and opens its choices. */
export const typeFilter = (app: App) =>
  app.page.getByRole('group', { name: app.t('Filter by type'), exact: true }).filter({ visible: true }).last().getByRole('button').first();
export async function pickType(app: App, label: 'All types' | 'Gigs' | 'Rehearsals' | 'Possible gigs' | 'Drafts') {
  await typeFilter(app).click();
  await app.page.getByRole('menuitemradio', { name: app.t(label), exact: true }).click();
  await app.settle();
}

/** Tablet layout (src/lib/deviceRegions.ts sets data-bw-wide on <html>). */
export const isWide = (app: App) => app.page.evaluate(() => document.documentElement.hasAttribute('data-bw-wide'));

/** Create (+) → one of its entries ("New gig", "New rehearsal", "Propose rehearsal"…). */
/**
 * A new gig starts with no date and its month calendar open (owner, Dec 15):
 * pick the last day of the month it shows (never in the past). Days are told
 * apart by their label (month and year), since the calendar keeps the months
 * beside it rendered for the slide. No calendar on screen: nothing to do.
 */
export async function pickGigDate(app: App) {
  const next = app.page.getByRole('button', { name: app.t('Next month'), exact: true }).filter({ visible: true }).last();
  if (!(await next.count())) return;
  const header = ((await next.locator('xpath=..').locator('span[aria-live]').first().textContent()) || '').trim();
  const [month, year] = [header.replace(/\s*\d{4}.*$/, '').trim(), (header.match(/\d{4}/) || [''])[0]];
  const days = app.page.getByRole('button', { name: new RegExp(`${escapeRe(month)}.*${year}|${year}.*${escapeRe(month)}`, 'i') });
  await days.last().click();
  await app.settle();
}

/** The name of a new gig: "Name" on the phone's one page (2.0), "Event title" in the tablet's composer. */
export const gigTitle = (app: App) =>
  app.page
    .getByRole('textbox', { name: app.t('Event title'), exact: true })
    .or(app.page.locator('#cem-title'))
    .filter({ visible: true })
    .first();

/** Opens a folded row of the phone's one-page forms (New gig, New quote; 2.0). A no-op when it is open or not there. */
export async function openRow(app: App, name: string) {
  const row = app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t(name))}`) }).and(app.page.locator('[aria-expanded="false"]')).filter({ visible: true }).first();
  if (!(await row.count())) return;
  await row.scrollIntoViewIfNeeded();
  await row.click();
  await app.settle();
}

/** The name of a new rehearsal, on the one page and in the tablet's composer. */
export const rehearsalTitle = (app: App) =>
  app.page.getByRole('textbox', { name: app.t('Name'), exact: true }).filter({ visible: true }).first();

/** The title of the poll: "Ask the band" keeps it in Name and notes. */
export const pollTitle = (app: App) => app.page.getByRole('textbox', { name: app.t('Poll title'), exact: true }).filter({ visible: true }).first();

/** The place of a new rehearsal or of its poll. */
export const rehearsalPlace = (app: App) => app.page.getByPlaceholder(app.t('Studio or address')).filter({ visible: true }).first();

/** Create: "Create rehearsal", said "Create rehearsal: Create and invite" when a gig's subs are asked too. */
export const createRehearsal = (app: App) =>
  app.page
    .getByRole('button', { name: new RegExp(`(^|: )(${['Create rehearsal', 'Create and invite'].map((w) => escapeRe(app.t(w))).join('|')})$`, 'i') })
    .filter({ visible: true })
    .last();

/** New rehearsal, then "Not sure of the day?": the band votes. Its name is behind a row on phones: opened too. */
export async function openPollBuilder(app: App) {
  await openCreate(app, 'New rehearsal');
  await askTheBand(app);
}
export async function askTheBand(app: App) {
  await app.page.getByTestId('rehearsal-ask-band').filter({ visible: true }).last().click();
  await expect(app.page.getByRole('heading', { name: app.t('Ask the band'), exact: true }).filter({ visible: true }).first()).toBeVisible();
  await app.settle();
  await openRow(app, 'Name and notes');
}

/** The poll offers these days of the week after this one, and no other (0: Monday). */
export async function offerNextWeek(app: App, days: number[]) {
  await app.page.getByRole('button', { name: app.t('Next week'), exact: true }).filter({ visible: true }).first().click();
  const week = app.page.getByRole('group', { name: app.t('Days to vote on'), exact: true }).filter({ visible: true }).first().getByRole('button');
  await expect(week).toHaveCount(7);
  for (let i = 0; i < 7; i++) {
    if (((await week.nth(i).getAttribute('aria-pressed')) === 'true') !== days.includes(i)) await week.nth(i).click();
  }
  await expect(pollDays(app)).toHaveCount(days.length);
}
/** What the band will vote on, one line per day. */
export const pollDays = (app: App) =>
  app.page.getByRole('list', { name: app.t('The band votes on'), exact: true }).filter({ visible: true }).first().getByRole('listitem');

/** The residency form of a new gig: "Repeats every week" on the phone's one page, the Residency switch in the composer. */
export async function openResidency(app: App) {
  const entry = app.page.getByTestId('residency-entry').filter({ visible: true }).first();
  const row = entry.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Repeats every week'))}`) });
  if (await row.count()) await row.click();
  else await entry.getByRole('radio', { name: app.t('Residency') }).click();
  await app.settle();
}

export async function openCreate(app: App, item: string) {
  await app.tab('Create');
  const menu = app.page.getByRole('dialog').last();
  await menu.getByRole('button', { name: new RegExp(`^${escapeRe(app.t(item))}`, 'i') }).first().click();
  await app.settle();
}

/** The form of a quote, new or saved: its title ("Kind of event and details" on the phone's one page). */
export async function quoteTitle(app: App): Promise<Locator> {
  await openRow(app, 'Kind of event and details');
  return app.page.locator('[data-wizard-type=quote]').filter({ visible: true }).last().getByLabel(app.t('Event title')).filter({ visible: true }).first();
}

/** One of an accepted quote's steps ("Deposit", "Gig", "Balance"), with its own button. */
export const quoteStep = (app: App, step: string) =>
  app.page.getByTestId('quote-next-steps').filter({ visible: true }).last().getByRole('listitem').filter({ hasText: new RegExp(`^${escapeRe(app.t(step))}`) });

/** An open quote's page (2.0): its total is on it in every state. */
export const quotePage = (app: App) => app.page.getByTestId('quote-total').filter({ visible: true }).last();

/** What is not a quote's next step is under its More: Edit quote, Make a copy, Undo, Share quote, Mark as sent, Delete this quote. */
export async function quoteMenu(app: App) {
  await expect(quotePage(app)).toBeVisible();
  await app.page.getByRole('button', { name: app.t('Options'), exact: true }).filter({ visible: true }).last().click();
  const menu = app.page.getByRole('dialog', { name: app.t('Options'), exact: true }).filter({ visible: true }).last();
  await expect(menu).toBeVisible();
  return menu;
}
export async function quoteMore(app: App, item: string) {
  await (await quoteMenu(app)).getByRole('button', { name: new RegExp(`^${escapeRe(app.t(item))}`) }).click();
}

/** A new quote starts with no date (12-20 #121): picks a free day, Monday Nov 23 in the demo. */
export async function pickQuoteDate(app: App) {
  await app.button('Pick a date').first().click();
  const sheet = app.page.locator('.bw-picker').last();
  await expect(sheet).toBeVisible();
  await app.settle();
  await sheet.locator('[data-bw-month-carousel]').getByRole('button', { name: /23/ }).filter({ visible: true }).first().click();
  await expect(sheet).toBeHidden();
  await app.settle();
}

/**
 * Page health over the whole screen, not just its first viewport: scrolls
 * the main scroller (the tallest one) a viewport at a time and checks each.
 */
export async function checkWholeScreen(app: App, where: string, maxSteps = 8) {
  for (let step = 0; step < maxSteps; step++) {
    await app.check(`${where} (scroll ${step})`);
    const moved = await app.page.evaluate(() => {
      let best: Element | null = null;
      let area = 0;
      document.querySelectorAll('*').forEach((e) => {
        const s = getComputedStyle(e);
        if (!/(auto|scroll)/.test(s.overflowY) || e.scrollHeight <= e.clientHeight + 4) return;
        const r = e.getBoundingClientRect();
        const a = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
        if (a > area) {
          area = a;
          best = e;
        }
      });
      const el = (best ?? document.scrollingElement) as Element | null;
      if (!el) return false;
      const before = el.scrollTop;
      el.scrollTop = before + el.clientHeight * 0.8;
      return el.scrollTop > before + 1;
    });
    if (!moved) return;
  }
}

/**
 * The account leaves its band (the demo user stays signed in): with deputy
 * gigs it lands on "Sub gigs", without them on onboarding. Like a fresh
 * install, the offline cache of the band session is cleared.
 */
export async function leaveBand(app: App, keepDeputyGigs: boolean) {
  // Not while the app runs: it would see its band go, and keep "their own Home" for this account.
  await app.page.goto('/favicon.svg');
  await app.page.evaluate(
    ({ k, me, keep }) => {
      const d = JSON.parse(localStorage.getItem(k) || '{}');
      d.band_members = (d.band_members || []).filter((m: { user_id: string }) => m.user_id !== me);
      // Nothing of their own either (songs, dates), or they land on their own Home.
      d.bands = (d.bands || []).filter((b: { personal_owner?: string }) => b.personal_owner !== me);
      d.events = (d.events || []).filter((e: { band_id?: string | null }) => e.band_id);
      if (!keep) {
        d.demo_deputy_gigs = [];
        d.band_deputies = (d.band_deputies || []).filter((x: { user_id?: string }) => x.user_id !== me);
      }
      localStorage.setItem(k, JSON.stringify(d));
      for (const key of Object.keys(localStorage)) if (key.startsWith('bw:')) localStorage.removeItem(key);
      indexedDB.deleteDatabase('bandwith_offline_db');
    },
    { k: DB_KEY, me: DEMO_USER_ID, keep: keepDeputyGigs },
  );
  await app.page.goto('/');
}

/**
 * Live's own Options: over the song in its strip or its transport (in Laptop pose that is outside the
 * dialog, on the flat half); over the setlist in the header, on the Duo in the side rail. Never the gig
 * page's, which sits under Live.
 */
export const liveOptions = (app: App, live: Locator): Locator => {
  const button = (host: Locator) => host.getByRole('button', { name: app.t('Options'), exact: true });
  return app.page.locator('button[data-v2-options]').or(button(live)).or(button(app.page.locator('.bw-duo-rail'))).filter({ visible: true }).last();
};

/**
 * A control of Live that is set once (the count-in's options, "Play audio here", Full screen): since
 * 2.0 in Live's Options on every screen; the floor wedge of the Laptop pose keeps its own on top.
 */
export async function liveControl(app: App, live: Locator, name: string): Promise<Locator> {
  const found = () => app.page.getByRole('button', { name: app.t(name), exact: true }).or(app.page.getByRole('switch', { name: app.t(name), exact: true })).filter({ visible: true });
  if (!(await found().count())) {
    await liveOptions(app, live).click();
    await app.settle();
  }
  await expect(found().last()).toBeVisible();
  return found().last();
}

/** Live's Full screen: in Live's Options on a phone (2.0), a button of its own everywhere else. */
export const fullScreenOf = (app: App) => liveControl(app, app.page.locator('[data-bw-stage]').filter({ visible: true }).last(), 'Full screen');

/** An open form, a new one or an edit: the page itself, whatever its way out is called. */
export const openForm = (app: App, kind: 'gig' | 'rehearsal' | 'quote'): Locator =>
  app.page.locator(`[data-wizard-type=${kind}]`).filter({ visible: true }).first();

/**
 * The way out of an open form: the arrow says Back, in the form's header or in the closed Duo's rail; the X of
 * the wide composer says Close, the Duo's two pages have Cancel. The form's own comes first: on an open Duo
 * the rail's Back is the other page's.
 */
export async function leaveForm(app: App, kind: 'gig' | 'rehearsal' | 'quote'): Promise<void> {
  const form = app.page.locator(`[data-wizard-type=${kind}]`);
  const named = (names: string) => form.getByRole('button', { name: new RegExp(`^(${names})$`, 'i') }).filter({ visible: true });
  const own = named(`${escapeRe(app.t('Back'))}|${escapeRe(app.t('Close'))}`);
  const cancel = named(escapeRe(app.t('Cancel')));
  const rail = app.page.locator('.bw-duo-rail').getByRole('button', { name: app.t('Back'), exact: true }).filter({ visible: true });
  await expect(own.or(cancel).or(rail).first()).toBeVisible();
  await ((await own.count()) ? own : (await cancel.count()) ? cancel : rail).first().click();
}
