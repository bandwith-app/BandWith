import { test, expect, type App } from '../fixtures';
import { halfOf, openHub, openHubPage, showHalf } from '../support/hub';
import { SEED, eventOption, openEvent } from '../support/flows';
import { EVENT_IDS } from '../support/event';

/**
 * Two columns: a list, and ONE page beside it (owner, Dec 29: Band details stayed lit and in front, and the row
 * tapped next opened under it or in the list's column). Whatever is open beside the list, the row tapped next
 * shows its own page in its own column, and it is the only row lit. On one column a page covers the list:
 * Back returns to it.
 * The rule for pages outside the navigation: src/app/nav/useLeavesWithList.ts.
 */
/** The Band list, whichever of its tabs is on. */
const HUB = '[data-left-scroll^="identity "]';
const twoPane = (app: App) => app.page.evaluate(() => document.documentElement.hasAttribute('data-bw-two-pane'));

/** The headings nothing covers in the right column, and the rows lit in the list on screen. */
const shown = (app: App) =>
  app.page.evaluate(() => {
    const over = (el: Element) => {
      const r = el.getBoundingClientRect();
      const [x, y] = [r.left + Math.min(r.width / 2, 20), r.top + Math.min(r.height / 2, 12)];
      if (r.width < 2 || r.height < 2 || x < 0 || y < 0 || x > innerWidth || y > innerHeight) return false;
      const hit = document.elementFromPoint(x, y);
      return !!hit && (el.contains(hit) || hit.contains(el));
    };
    // A row counts by its middle, where it is tapped: its top may be under the list's pinned head.
    const seen = (el: Element) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !!hit && (el.contains(hit) || hit.contains(el));
    };
    const text = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();
    // Where the right column starts: the pages in it know (tablet.css, duo-panes.css).
    const edge = Math.min(...[...document.querySelectorAll('.bw-pane-detail')].map((p) => p.getBoundingClientRect().left).filter((x) => x > 40), innerWidth);
    const heads = [...document.querySelectorAll('h1, h2')].filter(over);
    return {
      right: heads.filter((h) => h.getBoundingClientRect().left >= edge).map(text),
      left: heads.filter((h) => h.getBoundingClientRect().left < edge).map(text),
      lit: [...document.querySelectorAll('[data-hub-row][aria-current="true"]')].filter((b) => b.getBoundingClientRect().left < edge && seen(b)).map((b) => b.getAttribute('aria-label') ?? text(b)),
    };
  });

/** The pages that stand beside the Band list: the start of their row's name, and their title. */
const BESIDE: Array<[row: string, title: string]> = [
  ['Edit band details', 'Edit band details'],
  ['Prices & quotes', 'Prices & quotes'],
  ['Band files', 'Band files'],
  ['My money', 'My money'],
  ['Edit profile', 'Edit profile'],
];
/** The rows whose page takes the list's column. */
const INSTEAD: Array<[row: string, title: string]> = [
  ['Members', 'Members'],
  ['To-dos', 'To-dos'],
  ['Contracts', 'Contracts'],
  ['Repertoire', 'Repertoire'],
  ['Gear', 'Gear'],
  ['Riders', 'Riders'],
];
const row = (app: App, name: string) => app.page.locator(`${HUB} [data-hub-row]`).filter({ visible: true }).and(app.page.getByRole('button', { name: new RegExp(`^${name}`, 'i') })).first();

/** A row of the Band page tapped, on its own tab. */
async function tapRow(app: App, name: string) {
  await showHalf(app, halfOf(name));
  await row(app, name).click();
}

async function onlyPage(app: App, name: string, title: string, after: string) {
  await expect
    .poll(async () => {
      const s = await shown(app);
      return { page: s.right.some((h) => h.toLowerCase() === title.toLowerCase()), others: BESIDE.filter(([, t]) => t !== title && s.right.some((h) => h.toLowerCase() === t.toLowerCase())).map(([, t]) => t), lit: s.lit.map((l) => l.toLowerCase().startsWith(name.toLowerCase())) };
    }, { message: `${after} → ${name}` })
    .toEqual({ page: true, others: [], lit: [true] });
}

test('@smoke @desktop Band: every page beside the list takes the place of the one before', async ({ app }) => {
  test.setTimeout(150_000);
  await openHub(app);
  await app.settle();
  if (!(await twoPane(app))) {
    // One column: the page covers the list, and Back shows the list again with nothing over it.
    for (const [name, title] of BESIDE) {
      await tapRow(app, name);
      await expect(app.page.getByRole('heading', { name: title, exact: true }).filter({ visible: true }).first(), name).toBeVisible();
      await app.settle();
      await app.page.keyboard.press('Escape');
      await expect(app.page.locator('.bw-pane-detail').filter({ visible: true }), `${name}: gone`).toHaveCount(0);
      await expect(row(app, name)).toBeVisible();
      await app.settle();
    }
    return;
  }
  // Every page after every other one, in one walk.
  const n = BESIDE.length;
  let last = 'the list';
  for (let step = 1; step < n; step++)
    for (let start = 0; start < n; start++) {
      for (const at of [start, (start + step) % n]) {
        const [name, title] = BESIDE[at];
        if (name === last) continue;
        await tapRow(app, name);
        await onlyPage(app, name, title, last);
        last = name;
      }
    }
});

test('@desktop Band: a page that takes the list leaves nothing beside it, and comes up in the list\'s column', async ({ app }) => {
  await openHub(app);
  await app.settle();
  test.skip(!(await twoPane(app)), 'two columns only');
  for (const [i, [name, title]] of INSTEAD.entries()) {
    const [beside, besideTitle] = BESIDE[i % BESIDE.length];
    await tapRow(app, beside);
    await onlyPage(app, beside, besideTitle, 'the list');
    await tapRow(app, name);
    await expect
      .poll(async () => {
        const s = await shown(app);
        return { there: s.left.some((h) => h.toLowerCase().startsWith(title.toLowerCase())), stayed: s.right.some((h) => h.toLowerCase() === besideTitle.toLowerCase()) };
      }, { message: `${beside} → ${name}` })
      .toEqual({ there: true, stayed: false });
    await openHub(app);
    await app.settle();
    // And it is not there when the list is.
    if (besideTitle !== 'Edit profile') expect((await shown(app)).right, `${beside}: not back with the list`).not.toContain(besideTitle);
  }
});

test('@smoke @desktop Band details with something typed: asks first, then the row opens', async ({ app }) => {
  await openHub(app);
  await app.settle();
  test.skip(!(await twoPane(app)), 'two columns only');
  await tapRow(app, 'Edit band details');
  await app.page.getByRole('textbox', { name: 'Band name' }).fill('Velvet Static Trio');
  await row(app, 'Band files').click();
  await app.page.getByRole('button', { name: 'Keep editing' }).click();
  await expect(app.page.getByRole('textbox', { name: 'Band name' })).toHaveValue('Velvet Static Trio');
  await row(app, 'Band files').click();
  await app.page.getByRole('button', { name: 'Discard' }).click();
  await onlyPage(app, 'Band files', 'Band files', 'Band details typed in');
});

test('@desktop a file downloaded, or a tap that opens nothing, leaves the page where it is', async ({ app }) => {
  await openHub(app);
  await app.settle();
  test.skip(!(await twoPane(app)), 'two columns only');
  await tapRow(app, 'My money');
  await onlyPage(app, 'My money', 'My money', 'the list');
  await app.page.getByRole('button', { name: /^Download PDF/ }).click();
  await app.page.waitForTimeout(1500);
  await onlyPage(app, 'My money', 'My money', 'its PDF');
  // Its own row again: it stays as it is.
  await row(app, 'My money').click();
  await app.page.waitForTimeout(1500);
  expect((await shown(app)).right).toContain('My money');
});

for (const [what, menu] of [[SEED.wedding, 'Edit quote'], [SEED.personal, 'Edit']])
  test(`@smoke @desktop ${menu} (${what}): another day tapped in the list is seen`, async ({ app }) => {
    const { page } = app;
    await app.tab('Calendar');
    await app.settle();
    test.skip(!(await twoPane(app)), 'two columns only');
    if (what === SEED.wedding)
      await app.editDb((db) => {
        db.events.find((e) => e.id === EVENT_IDS.wedding)!.status = 'tentative';
      });
    await openEvent(app, what);
    await eventOption(app, menu);
    const save = page.getByRole('button', { name: /^Save(?! as)/ }).filter({ visible: true });
    await expect(save.first()).toBeVisible();
    await app.settle();
    await page.getByRole('button', { name: new RegExp(SEED.rehearsalTomorrow) }).filter({ visible: true }).first().click();
    await expect(save).toHaveCount(0);
    await expect.poll(async () => (await shown(app)).right.join()).toMatch(/Weekly rehearsal/i);
  });

/** Pages opened from inside a list or its page, and the row tapped next. `gone`: what must leave. */
const DEEP: Array<{ name: string; open: (app: App) => Promise<void>; gone: (app: App) => ReturnType<App['page']['locator']>; next: RegExp; page: RegExp }> = [
  {
    name: 'the guide over Home',
    open: async (app) => {
      await app.tab('Home');
      await app.page.getByRole('button', { name: 'Help for this screen' }).filter({ visible: true }).first().click();
    },
    gone: (app) => app.page.getByRole('dialog', { name: 'BandWith Academy' }),
    next: /Vocal lesson/,
    page: /^Vocal lesson$/i,
  },
  {
    name: 'a new personal gig',
    open: async (app) => {
      await app.tab('Home');
      await app.page.getByRole('button', { name: /^(Create|New|Add)/ }).filter({ visible: true }).last().click();
      await app.page.getByText('New personal gig').first().click();
    },
    gone: (app) => app.page.getByRole('dialog', { name: 'New personal gig' }),
    next: /Vocal lesson/,
    page: /^Vocal lesson$/i,
  },
  {
    name: 'sharing a quote',
    open: async (app) => {
      await app.tab('Home');
      await app.page.getByRole('button', { name: /Possible gig.*Jazz Club Night/i }).filter({ visible: true }).first().click();
      await app.page.getByRole('button', { name: 'Share quote' }).filter({ visible: true }).first().click();
    },
    gone: (app) => app.page.getByRole('heading', { name: 'Share quote via' }),
    next: /Vocal lesson/,
    page: /^Vocal lesson$/i,
  },
  {
    name: 'a message from a musician\'s page',
    open: async (app) => {
      await openHubPage(app, 'Members');
      await app.page.getByRole('button', { name: /^Open Sam O/ }).first().click();
      await app.settle();
      await app.page.locator('.bw-member-detail').getByRole('button', { name: 'Message' }).first().click();
    },
    gone: (app) => app.page.locator('.bw-chat-detail').first(),
    next: /^Open Marta C/,
    page: /^Marta C/i,
  },
  {
    name: 'the guide over a song',
    open: async (app) => {
      await openHubPage(app, 'Repertoire');
      await app.page.getByRole('button', { name: /Harbor Lights/ }).filter({ visible: true }).first().click();
      await app.settle();
      await app.page.getByRole('button', { name: 'Help for this screen' }).filter({ visible: true }).last().click();
    },
    gone: (app) => app.page.getByRole('dialog', { name: 'BandWith Academy' }),
    next: /^Suggestions from members/,
    page: /^Suggestions/i,
  },
  {
    name: 'the Terms',
    open: async (app) => {
      await openHubPage(app, 'Settings & account');
      await app.page.getByRole('button', { name: /^Privacy & account/ }).filter({ visible: true }).first().click();
      await app.page.getByRole('button', { name: /^Terms of Service/ }).filter({ visible: true }).first().click();
    },
    gone: (app) => app.page.getByRole('dialog', { name: 'Terms of Service' }),
    next: /^Appearance/,
    page: /^Appearance$/i,
  },
];
for (const { name, open, gone, next, page } of DEEP)
  test(`@smoke @desktop ${name}: the row tapped next takes its place`, async ({ app }) => {
    test.skip(!(await twoPane(app)), 'two columns only');
    await open(app);
    await app.settle();
    await expect(gone(app)).toBeVisible();
    await app.page.getByRole('button', { name: next }).filter({ visible: true }).first().click();
    await expect(gone(app)).toHaveCount(0);
    await expect.poll(async () => (await shown(app)).right.some((h) => page.test(h)), { message: 'the page of the row tapped' }).toBe(true);
  });
