import { expect, type Locator } from '@playwright/test';
import type { App } from '../fixtures';
import { eventDetail, escapeRe } from './flows';

/**
 * Event overview helpers: the per-card EDIT actions of #178 and the sheets
 * behind them (src/app/components/event/edit/OverviewEditSheets.tsx).
 */

/** Seed ids (src/lib/demo/seed.ts: id(600 + n)). */
export const EVENT_IDS = {
  rooftop: '10000258-0000-4000-8000-000000000600',
  weeklyRehearsal: '10000259-0000-4000-8000-000000000601',
  wedding: '1000025a-0000-4000-8000-000000000602',
} as const;

/** A section's text action ("EDIT: LINEUP · 5/5"). */
export function sectionAction(app: App, action: string, section: string): Locator {
  return eventDetail(app).getByRole('button', {
    name: new RegExp(`^${escapeRe(app.t(action))}: ${escapeRe(app.t(section))}`),
  });
}

/** The EDIT next to a section title of the overview. */
export const sectionEdit = (app: App, section: string) => sectionAction(app, 'EDIT', section);

/** 2.0: the songs of a rehearsal are titled by its day ("SONGS FOR TOMORROW"): their EDIT, whatever the day. */
export const songsEdit = (app: App) => {
  const stem = escapeRe(app.t('SONGS'));
  const titles = ['SONGS FOR TONIGHT', 'SONGS FOR TODAY', 'SONGS FOR TOMORROW'].map((k) => escapeRe(app.t(k)));
  const dated = ['SONGS FOR {day}', 'SONGS FOR {date}'].map((k) => escapeRe(app.t(k)).replace(/\\\{\w+\\\}/, '.+'));
  return eventDetail(app).getByRole('button', { name: new RegExp(`^${escapeRe(app.t('EDIT'))}: (${[...titles, ...dated, stem].join('|')})`) });
};

/**
 * 2.0: on phones, and on the day of the gig, what is still open is behind one press: the page's own
 * button ("See list", said "See list: See what's open") or, when that button is something else, the row that says how many.
 * Tablets have the list on the page (their button goes to it).
 */
export async function openReadiness(app: App): Promise<Locator> {
  const list = eventDetail(app).getByRole('region', { name: app.t('Show readiness') });
  const row = eventDetail(app).getByTestId('readiness-folded');
  const button = eventDetail(app).getByRole('button', { name: new RegExp(`${escapeRe(app.t('See what’s open'))}$`) });
  await expect(list.or(button).first()).toBeAttached();
  if (await row.count()) {
    if ((await row.getAttribute('aria-expanded')) !== 'true') await row.click();
    await expect(row).toHaveAttribute('aria-expanded', 'true');
  } else if (!(await list.count())) {
    await button.click();
    await expect(row).toHaveAttribute('aria-expanded', 'true');
  }
  await app.settle();
  return list;
}

/** The to-dos of a gig or rehearsal, on its page: the block with the field that adds one. */
export const todosOf = (app: App): Locator => eventDetail(app).locator('[data-todos]').filter({ visible: true }).first();
/** One of them, by its words: the row is a checkbox. */
export const todoRow = (app: App, title: string): Locator => todosOf(app).getByRole('checkbox', { name: new RegExp(escapeRe(title)) });
/** Types a to-do and presses Enter: saved at once, who and when open under it. */
export async function addTodo(app: App, title: string, host: Locator = todosOf(app)) {
  const field = host.getByRole('textbox', { name: app.t('Add a to-do') });
  await field.scrollIntoViewIfNeeded();
  await field.fill(title);
  await field.press('Enter');
  await expect(field).toHaveValue('');
}

/** The sheets over a gig or rehearsal: on a phone its page is a dialog too, and says "Lineup" and "Setlist · 11" itself. */
export const sheets = (app: App): Locator => app.page.locator('[role="dialog"]:not([data-bw-page]):not(.bw-event-detail)');

/** An overview edit sheet by its title (e.g. "Venue & location"). */
export function editSheet(app: App, title: string): Locator {
  return sheets(app).filter({ has: app.page.getByText(app.t(title), { exact: true }) }).last();
}

/** Opens an overview editor and returns its sheet. */
export async function openEditor(app: App, trigger: Locator, title: string): Promise<Locator> {
  await trigger.click();
  const sheet = editSheet(app, title);
  await expect(sheet).toBeVisible();
  await app.settle();
  return sheet;
}

/** Save in a sheet's footer; the sheet closes once it is saved. */
export async function saveSheet(app: App, sheet: Locator) {
  const save = sheet.getByRole('button', { name: app.t('Save'), exact: true });
  await expect(save).toBeEnabled();
  await save.click();
  await expect(sheet).toBeHidden();
  await app.settle();
}

/**
 * The lineup's editor: its EDIT on the page, or, when a gig's day has everyone going and the lineup
 * is a tile alone (phones, 2.0), "Edit lineup" in the sheet the tile opens.
 */
export async function openLineupEditor(app: App, section = 'LINEUP', title = 'Lineup'): Promise<Locator> {
  const edit = sectionEdit(app, section);
  const tile = eventDetail(app).getByTestId('tile-lineup');
  await expect(edit.or(tile).first()).toBeVisible();
  if (await edit.isVisible()) return openEditor(app, edit, title);
  await tile.click();
  return openEditor(app, app.page.getByRole('button', { name: app.t('Edit lineup'), exact: true }), title);
}

/** Who is in the lineup, read where everybody is listed: the sheet the page's lineup opens. */
export async function expectLineup(app: App, who: { has?: string[]; not?: string[] }) {
  await lineupList(app).or(eventDetail(app).getByTestId('tile-lineup')).first().click();
  const sheet = sheets(app).last();
  await expect(sheet).toBeVisible();
  for (const name of who.has ?? []) await expect(sheet).toContainText(name, { ignoreCase: true });
  for (const name of who.not ?? []) await expect(sheet).not.toContainText(name, { ignoreCase: true });
  await app.settle();
  await app.page.keyboard.press('Escape');
  await expect(sheet.getByText(app.t('Lineup'), { exact: true }).or(sheet.getByText(app.t('Attendance'), { exact: true }))).toHaveCount(0);
  await app.settle();
}

/** The lineup list on the overview (the button that opens its details). */
export const lineupList = (app: App) =>
  eventDetail(app).getByRole('button', { name: app.t('Open lineup details') });

/**
 * Everything a user could read on screen: the visible text plus accessible
 * names (amounts drawn as dots only exist as aria-labels).
 */
export async function readableText(app: App): Promise<string> {
  return app.page.evaluate(() => {
    const labels = [...document.querySelectorAll('[aria-label],[title]')]
      .filter((e) => {
        const r = e.getBoundingClientRect();
        const s = getComputedStyle(e);
        return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
      })
      .map((e) => `${e.getAttribute('aria-label') || ''} ${e.getAttribute('title') || ''}`);
    return `${document.body.innerText}\n${labels.join('\n')}`.replace(/\s+/g, ' ');
  });
}

/** "Start from a saved setlist" / "Replace with a saved setlist" (12-11 set blocks) in `host`. */
export function savedSetlistButton(app: App, host: Locator) {
  const names = [app.t('Start from a saved setlist'), app.t('Replace with a saved setlist')].map(escapeRe).join('|');
  return host.getByRole('button', { name: new RegExp(`^(${names})$`) });
}

/** The gig's setlist sheet ("Setlist · 10"), where phones edit the setlist (12-11). */
export function gigSetlistSheet(app: App): Locator {
  const title = escapeRe(app.t('Setlist · {count}', { count: 999 })).replace('999', '\\d+');
  return sheets(app).filter({ hasText: new RegExp(title) }).last();
}

/**
 * Opens the gig's setlist editor and returns where it is: phones keep a
 * read-only preview in the overview and edit in the setlist sheet (EDIT on
 * SETLIST, 12-11); tablets show the editor in the Setlist tab.
 */
export async function showGigSetlist(app: App): Promise<Locator> {
  const detail = eventDetail(app);
  // Tablets show the gig workspace as tabs (labels drawn in capitals).
  const tab = detail.getByRole('tab', { name: new RegExp(`^${escapeRe(app.t('Setlist'))}$`, 'i') });
  const edit = sectionEdit(app, 'SETLIST');
  await expect(detail.getByRole('tablist').or(edit).first()).toBeVisible();
  if (await tab.count()) {
    await tab.click();
    // Read first, as in Setlists (2.0): Edit, on the title's line, opens the editor. An empty one is the editor.
    const change = detail.locator('[data-gig-setlist-head]').getByRole('button', { name: app.t('Edit'), exact: true });
    await expect(change.or(savedSetlistButton(app, detail)).first()).toBeVisible();
    if (await change.count()) await change.click();
    await expect(savedSetlistButton(app, detail)).toBeVisible();
    await app.settle();
    return detail;
  }
  await edit.click();
  const sheet = gigSetlistSheet(app);
  await expect(savedSetlistButton(app, sheet)).toBeVisible();
  await app.settle();
  return sheet;
}

/**
 * The gig's Edit page from its setlist, for a list that can't be edited in place (a song missing from it): the
 * overview's EDIT on a phone; on a wide screen the Setlist tab, then Edit on the title's line (2.0), which keeps
 * the name "EDIT: SETLIST". The road a person takes.
 */
export async function openEditPageFromSetlist(app: App): Promise<void> {
  const tab = eventDetail(app).getByRole('tab', { name: new RegExp(`^${app.t('Setlist')}$`, 'i') });
  await expect(eventDetail(app).getByRole('tablist').or(sectionEdit(app, 'SETLIST')).first()).toBeVisible();
  if (await tab.count()) await tab.click();
  await sectionEdit(app, 'SETLIST').click();
}
