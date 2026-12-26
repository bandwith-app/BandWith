import { expect, type Locator } from '@playwright/test';
import { escapeRe } from '../support/flows';
import type { Person } from './people';

/**
 * What one person has in front of them right now, read off the three pages everybody lives in:
 * Home's "Your turn", the Inbox and the Calendar, and the bell's number. After every step of a
 * journey each person is asked, not only the one who did something.
 */
export interface Seen {
  /** Home's rows: "vote: Extra night". */
  home: string[];
  /** The Inbox's rows: "ask: Harbor Party", with the unread ones marked "*". */
  inbox: string[];
  /** The Calendar's dates, "2026-12-01 Harbor Party". */
  calendar: string[];
  bell: number;
}

const visible = (l: Locator) => l.filter({ visible: true });
const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
const bellOf = (p: Person) => visible(p.page.getByRole('button', { name: new RegExp(`^${escapeRe(p.t('Notifications'))}(,|$)`) })).first();

export async function openHome(p: Person) {
  await p.tab('Home');
}

/** Every row of "Your turn", the ones under "n more" too. */
export async function turnRows(p: Person): Promise<Locator> {
  const list = visible(p.page.getByTestId('your-turn')).last();
  // After "what they see" the person is on Calendar: the rows are on Home.
  if (!(await list.isVisible().catch(() => false))) await openHome(p);
  const more = list.getByRole('button', { name: new RegExp(`^${escapeRe(p.t('{count} more', { count: '__' })).replace('__', '\\d+')}$`) });
  if (await more.isVisible().catch(() => false)) await more.click();
  return list.locator('[data-turn]');
}
/** One row by its kind and its words. */
export const turnRow = async (p: Person, kind: string, words: string | RegExp) => (await turnRows(p)).and(p.page.locator(`[data-turn="${kind}"]`)).filter({ hasText: words });

/** "I'm in" or "I can't" on a row. With more than one row its name says which date too. */
export const answerOn = (p: Person, row: Locator, word: "I'm in" | "I can't") => {
  const name = new RegExp(`^${escapeRe(p.t(word))}(:|$)`);
  return row.getByRole('radio', { name }).or(row.getByRole('button', { name })).first();
};

export async function openInbox(p: Person) {
  await p.tab('Home');
  await bellOf(p).click();
  await expect(visible(p.page.getByRole('heading', { name: p.t('Inbox'), exact: true })).first()).toBeVisible();
  await p.settle();
}
export const inboxRows = (p: Person) => visible(p.page.locator('[data-inbox-row]'));
export async function closeInbox(p: Person) {
  await visible(p.page.getByRole('button', { name: p.t('Close notifications'), exact: true })).first().click();
  await p.settle();
}

export async function look(p: Person): Promise<Seen> {
  await p.tab('Home');
  const rows = await turnRows(p);
  const home = (await rows.evaluateAll((els) => els.map((e) => `${e.getAttribute('data-turn')}: ${(e as HTMLElement).innerText}`))).map(flat);
  const bell = Number(((await bellOf(p).getAttribute('aria-label')) ?? '').match(/\d+/)?.[0] ?? 0);
  await openInbox(p);
  const inbox = (await inboxRows(p).evaluateAll((els) => els.map((e) => `${e.getAttribute('data-inbox-row')}${e.querySelector('[role="img"]') ? '*' : ''}: ${(e as HTMLElement).innerText}`))).map(flat);
  await closeInbox(p);
  await p.tab('Calendar');
  const calendar = (
    await visible(p.page.locator('[data-testid="date-row"], [data-testid="series-card"], [data-testid="hold-row"]')).evaluateAll((els) => els.map((e) => `${e.getAttribute('data-date') ?? ''} ${(e as HTMLElement).innerText}`))
  ).map(flat);
  return { home, inbox, calendar, bell };
}

type Want = string | RegExp;
/** `home`, `inbox`, `calendar`: each of these is there; `no…`: none is. */
export interface Wants {
  home?: Want[];
  inbox?: Want[];
  calendar?: Want[];
  noHome?: Want[];
  noInbox?: Want[];
  noCalendar?: Want[];
  bell?: number | 'some' | 'none';
}
const has = (list: string[], w: Want) => list.some((x) => (typeof w === 'string' ? x.toLowerCase().includes(w.toLowerCase()) : w.test(x)));

function missing(s: Seen, w: Wants): string[] {
  const out: string[] = [];
  for (const [where, list] of [['home', s.home], ['inbox', s.inbox], ['calendar', s.calendar]] as const) {
    for (const x of w[where] ?? []) if (!has(list, x)) out.push(`${where} hasn’t ${x}`);
    const no = w[`no${where[0].toUpperCase()}${where.slice(1)}` as 'noHome'] ?? [];
    for (const x of no) if (has(list, x)) out.push(`${where} still has ${x}`);
  }
  if (typeof w.bell === 'number' && s.bell !== w.bell) out.push(`the bell says ${s.bell}, not ${w.bell}`);
  if (w.bell === 'some' && !s.bell) out.push('the bell says nothing');
  if (w.bell === 'none' && s.bell) out.push(`the bell says ${s.bell}`);
  return out;
}

/** What this person must (and must not) see now. The app gets a moment to hear the news by itself: nothing is reloaded. */
export async function sees(p: Person, w: Wants, note?: (line: string) => void, within = 30_000) {
  const until = Date.now() + within;
  let seen: Seen;
  let left: string[];
  for (;;) {
    seen = await look(p);
    left = missing(seen, w);
    if (!left.length || Date.now() > until) break;
    await p.page.waitForTimeout(2_000);
  }
  note?.(`  - ${p.who} sees: bell ${seen.bell} | Home: ${seen.home.join(' // ') || 'nothing'} | Inbox: ${seen.inbox.slice(0, 5).join(' // ') || 'nothing'} | Calendar: ${seen.calendar.slice(0, 6).join(' // ') || 'nothing'}`);
  expect(left, `${p.who} (${p.role})\n${JSON.stringify(seen, null, 1)}`).toEqual([]);
}

/** Opens a notice from the Inbox by its words. */
export async function openNotice(p: Person, words: string | RegExp) {
  await openInbox(p);
  await inboxRows(p).filter({ hasText: words }).first().locator('[data-card-primary]').click();
  await p.settle();
}

/** Does something that opens a page and says what that page lit on arrival (lib/spotlight: ~2 s), and what page it is. */
export async function litBy(p: Person, act: () => Promise<void>): Promise<string[]> {
  await p.page.evaluate(() => {
    const w = window as unknown as { twoLit: string[]; twoWatch?: MutationObserver };
    w.twoLit = [];
    w.twoWatch?.disconnect();
    w.twoWatch = new MutationObserver((all) => {
      for (const m of all) if (m.target instanceof HTMLElement && m.target.hasAttribute('data-spotlight')) w.twoLit.push(m.target.innerText.replace(/\s+/g, ' ').trim().slice(0, 200));
    });
    w.twoWatch.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-spotlight'] });
  });
  await act();
  const read = () => p.page.evaluate(() => (window as unknown as { twoLit: string[] }).twoLit);
  await expect.poll(async () => (await read()).length, { message: `${p.who}: something is lit`, timeout: 10_000 }).toBeGreaterThan(0);
  return read();
}
