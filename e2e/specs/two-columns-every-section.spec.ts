import { test, expect, type App } from '../fixtures';
import { openChatTab, openHub, openHubPage, hubRow } from '../support/hub';

/**
 * Wide screens (tablets on their side, computers, the open Duo): one layout for every section. The list keeps its
 * column, and the right one is never empty: what is open, or what to start. The list is in the same place and as
 * wide when the section has just opened and when something is open beside it.
 */

/** The pages of To-dos, Riders and Sub gigs follow on their own branch: switched on when the two are together. */
const LISTS_MERGED = false;

const LIST = '.bw-hub-shell .bw-hub-column, .bw-pane-hub, .bw-pane-main[data-bw-main-tab="Chat"]';
const RIGHT = '.bw-pane-start, .bw-pane-detail, .bw-hub-detail-slot, .bw-hub-book-empty, [data-bw-beside]';

const button = (app: App, name: RegExp | string) => app.page.getByRole('button', { name }).filter({ visible: true }).first();
const calendar = async (app: App, name: RegExp | string) => {
  await app.tab('Calendar');
  await button(app, name).click();
};

interface Section {
  name: string;
  open: (app: App) => Promise<void>;
  /** Opens something beside the list; left out where something is open from the start. */
  pick?: (app: App) => Promise<void>;
  later?: boolean;
}

const hubPage = (name: string): Section => ({ name, open: (app) => openHubPage(app, name) });

const SECTIONS: Section[] = [
  { name: 'Chat', open: (a) => openChatTab(a), pick: (a) => button(a, /^Velvet Static(,|$)/).click() },
  {
    name: 'Inbox',
    open: async (a) => {
      await a.tab('Home');
      await button(a, /^Notifications(,|$)/).click();
    },
  },
  {
    name: 'Past events',
    open: (a) => calendar(a, /Past events archive/),
    pick: (a) => a.page.getByTestId('past-events').first().getByRole('button').first().click(),
  },
  { name: 'Search events', open: (a) => calendar(a, a.t('Search events')) },
  { name: 'To-do lists', open: (a) => openHubPage(a, 'To-do lists'), pick: (a) => button(a, a.t('New list')).click() },
  { name: 'Quotes', open: async (a) => { await a.tab('Home'); await button(a, /quotes/i).click(); } },
  ...['Members', 'Repertoire', 'Gear & inventory', 'Contracts & docs', 'Band settings'].map(hubPage),
  ...['My songs', 'Band files', 'My money', 'Edit profile', 'Edit band details', 'App settings'].map(
    (name): Section => ({ name, open: async (a) => { await openHub(a); await hubRow(a, name).click(); } }),
  ),
  ...['To-dos', 'Riders & stage', 'Sub gigs'].map((name): Section => ({ name, open: (a) => openHubPage(a, name), later: true })),
];

/** As useSideBySide: two columns, and not a tablet held upright. */
const twoColumns = async (app: App) => {
  const side = await app.page.evaluate(() => {
    const at = (a: string) => document.querySelector(`[${a}]`)?.getAttribute(a);
    return at('data-bw-two-pane') != null && (at('data-bw-wide') == null || at('data-bw-nav-dock') === 'left');
  });
  test.skip(!side, 'two columns side by side only');
};

const listBox = async (app: App) => (await app.page.locator(LIST).filter({ visible: true }).last().boundingBox())!;

/** Something with words stands to the right of the list. */
const rightSays = async (app: App, list: { x: number; width: number }, name: string) => {
  await expect
    .poll(
      () =>
        app.page.locator(RIGHT).evaluateAll(
          (found, from) =>
            found.some((e) => {
              const b = e.getBoundingClientRect();
              return b.x >= from - 4 && b.width > 200 && !!(e as HTMLElement).innerText?.trim();
            }),
          list.x + list.width,
        ),
      { message: `${name}: the right column is empty` },
    )
    .toBe(true);
};

for (const section of SECTIONS)
  test(`@smoke @desktop two columns, every section: ${section.name}`, async ({ app }) => {
    test.fixme(!!section.later && !LISTS_MERGED, 'on feat/cols-lists');
    await twoColumns(app);
    await section.open(app);
    await app.settle();
    const before = await listBox(app);
    expect(before.width, `${section.name}: the list is one column`).toBeLessThan(app.page.viewportSize()!.width * 0.62);
    await rightSays(app, before, section.name);
    if (!section.pick) return;
    await section.pick(app);
    await app.settle();
    const after = await listBox(app);
    expect(Math.abs(after.x - before.x), `${section.name}: the list moved`).toBeLessThan(2);
    expect(Math.abs(after.width - before.width), `${section.name}: the list changed width`).toBeLessThan(2);
    await rightSays(app, after, section.name);
  });

test('@smoke @desktop two columns: Chat starts beside the list, and each way opens New chat on its own tab', async ({ app }) => {
  await twoColumns(app);
  await openChatTab(app);
  const start = app.page.getByRole('region', { name: app.t('Start a conversation') });
  // One New chat: the one at the foot of this column.
  await expect(app.page.getByRole('button', { name: app.t('New chat'), exact: true }).filter({ visible: true })).toHaveCount(1);
  await start.getByRole('button', { name: new RegExp(`^${app.t('The people on a gig')}`) }).click();
  await expect(app.page.getByRole('dialog').getByRole('tab', { name: app.t('EVENT') })).toHaveAttribute('aria-selected', 'true');
});
