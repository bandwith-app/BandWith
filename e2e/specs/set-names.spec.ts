import path from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect, type App } from '../fixtures';
import { openSetlist } from '../support/practice';
import { eventDetail, intoLive, openEvent } from '../support/flows';
import { backToSong, liveTransport, nextSong, openSetlistView } from '../support/live';

/**
 * 366, the owner's drawing of Dec 30: a set's own name, and Spares (songs kept in reserve, last, not in
 * the total, and Live stops before them). Made-up demo band (New York).
 */
// The pictures in the dark theme too, on request.
if (process.env.E2E_DARK) test.use({ colorScheme: 'dark' });

async function shot(app: App, name: string) {
  await app.settle();
  const info = test.info();
  await app.page.screenshot({ path: path.join(process.env.E2E_SHOTS || path.join(info.project.outputDir, 'shots'), `${name}-${info.project.name}${process.env.E2E_DARK ? '-dark' : ''}.png`) });
}

// The seed's id(400).
const SL = '10000190-0000-4000-8000-000000000400';
const dialog = (app: App) => app.page.getByRole('dialog').filter({ visible: true }).last();
const moveName = (app: App) => new RegExp(app.t('Move {title} to another set', { title: '(.+)' }));

async function read(app: App) {
  return openSetlist(app, 'Rooftop set');
}
type Panel = Awaited<ReturnType<typeof read>>;
async function edit(app: App) {
  const panel = await read(app);
  await panel.getByRole('button', { name: app.t('Edit'), exact: true }).first().click();
  await app.settle();
  return panel;
}
const region = (panel: Panel, name: string) => panel.getByRole('region', { name, exact: true });
async function menu(app: App, panel: Panel, set: string) {
  await panel.getByRole('button', { name: app.t('{set} options', { set }), exact: true }).click();
  await app.settle();
  return dialog(app);
}
async function nameSet(app: App, panel: Panel, set: string, name: string) {
  await (await menu(app, panel, set)).getByRole('button', { name: new RegExp(`^${app.t('Name this set')}`) }).click();
  await app.settle();
  await app.page.getByRole('textbox', { name: app.t('Set name') }).fill(name);
  await dialog(app).getByRole('button', { name: app.t('Save'), exact: true }).click();
  await app.settle();
}
async function save(app: App, panel: Panel) {
  await panel.getByRole('button', { name: new RegExp(`^${app.t('Save')}`) }).filter({ visible: true }).last().click();
  await app.settle();
}
const marks = async (app: App, setlist = SL) =>
  ((await app.readDb()).setlist_songs as { setlist_id: string; set_name?: string | null; spare?: boolean | null }[])
    .filter((r) => r.setlist_id === setlist)
    .reduce((n, r) => ({ named: n.named + (r.set_name === 'Warm-up' ? 1 : 0), spares: n.spares + (r.spare ? 1 : 0) }), { named: 0, spares: 0 });

/** The demo's Rooftop set with a named first set and its third set as the Spares (three songs). */
async function withSpares(app: App) {
  await app.editDb((db) => {
    for (const r of db.setlist_songs.filter((x) => x.setlist_id === SL)) {
      if (r.set_number === 1) r.set_name = 'Warm-up';
      if (r.set_number === 3) r.spare = true;
    }
  });
  await app.page.reload();
  await app.settle();
}

test('@smoke @desktop sets: name, clear, add Spares, move in and out, save, read back, duplicate', async ({ app }) => {
  test.slow();
  const page = app.page;
  let panel = await edit(app);
  const spares = region(panel, app.t('Spares'));

  // Opened and closed with nothing picked: no empty Spares, no empty set.
  for (const add of [app.t('Add spares'), app.t('New set')]) {
    await panel.getByRole('button', { name: add, exact: true }).click();
    await app.settle();
    await page.keyboard.press('Escape');
    await app.settle();
    await expect(spares).toHaveCount(0);
    await expect(region(panel, app.t('Set {n}', { n: 4 }))).toHaveCount(0);
  }

  // Name, clear the name, name again.
  const one = app.t('Set {n}', { n: 1 });
  await nameSet(app, panel, one, 'Warm-up');
  await expect(region(panel, 'Warm-up')).toBeVisible();
  await nameSet(app, panel, 'Warm-up', '');
  await expect(region(panel, one)).toBeVisible();
  await (await menu(app, panel, one)).getByRole('button', { name: new RegExp(`^${app.t('Name this set')}`) }).click();
  await app.settle();
  const field = page.getByRole('textbox', { name: app.t('Set name') });
  await expect(field).toHaveAttribute('maxlength', '40');
  await field.fill('Warm-up');
  await shot(app, 'name-sheet');
  await dialog(app).getByRole('button', { name: app.t('Save'), exact: true }).click();
  await app.settle();

  await panel.getByRole('button', { name: app.t('Add spares'), exact: true }).click();
  await app.settle();
  for (const song of ['Harbor Lights', 'Crazy in Love']) await dialog(app).getByText(song, { exact: true }).first().click();
  await shot(app, 'spares-picker');
  await dialog(app).locator('button').filter({ hasText: new RegExp(app.t('Add'), 'i') }).last().click();
  await app.settle();
  await expect(spares).toContainText(app.t('Not in the total'));
  await expect(spares).toContainText(app.t('For when there’s time. Live doesn’t start them by itself.'));
  // They are there now: the one left is theirs, in place of the one that starts them.
  await expect(spares.getByRole('button', { name: app.t('Add spares'), exact: true })).toHaveCount(1);
  await expect(panel.getByRole('button', { name: app.t('Add spares'), exact: true })).toHaveCount(1);
  await shot(app, 'sets-edit');

  // A song of a set goes to the Spares from its row, and back.
  const count = () => spares.getByRole('button', { name: moveName(app) }).count();
  const before = await count();
  await region(panel, app.t('Set {n}', { n: 2 })).getByRole('button', { name: moveName(app) }).first().click();
  await app.settle();
  await shot(app, 'move-sheet');
  await dialog(app).getByRole('button', { name: new RegExp(`^${app.t('Spares')}`) }).click();
  await app.settle();
  expect(await count()).toBe(before + 1);
  await spares.getByRole('button', { name: moveName(app) }).last().click();
  await app.settle();
  await dialog(app).getByRole('button', { name: new RegExp(`^${app.t('Set {n}', { n: 2 })}`) }).click();
  await app.settle();
  expect(await count()).toBe(before);
  await spares.scrollIntoViewIfNeeded();
  await shot(app, 'sets-edit-spares');
  // Its options: the line under "Remove spares" is said whole.
  const options = await menu(app, panel, app.t('Spares'));
  await shot(app, 'spares-options');
  const hint = options.getByText(app.t('Its songs leave the setlist and stay in the library.'));
  expect(await hint.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await page.keyboard.press('Escape');
  await app.settle();

  await save(app, panel);
  await expect.poll(async () => (await marks(app)).spares).toBe(before);
  expect((await marks(app)).named).toBeGreaterThan(0);
  // Right after the save too, the counts leave the Spares out (11 songs played, not 13).
  await expect(app.page.getByText(/(^|\D)13 songs/i).filter({ visible: true })).toHaveCount(0);
  await shot(app, 'sets-read');

  // Loaded again: the same.
  await page.reload();
  await app.settle();
  panel = await read(app);
  await expect(panel).toContainText('Warm-up');
  await expect(panel).toContainText(app.t('Not in the total'));

  // A copy keeps names and Spares.
  const had = await marks(app);
  // On the page, not in the pane: a Duo held as a laptop or closed sideways has it in the dock at the foot.
  await page.getByRole('button', { name: app.t('Options'), exact: true }).filter({ visible: true }).last().click();
  await app.settle();
  await dialog(app).getByRole('button', { name: new RegExp(`^${app.t('Duplicate setlist')}`) }).click();
  await app.settle();
  await expect.poll(async () => (await app.readDb()).setlists.filter((s) => String(s.name).includes('Rooftop set (')).length).toBe(1);
  const copy = (await app.readDb()).setlists.find((s) => String(s.name).includes('Rooftop set ('))!;
  expect(await marks(app, String(copy.id))).toEqual(had);
});

test('@smoke @desktop the gig shows the names and Spares, also on a repeated night', async ({ app }) => {
  await withSpares(app);
  await app.editDb((db) => {
    Object.assign(db.events.find((e) => e.title === 'Rooftop Session')!, { is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 } });
  });
  await openEvent(app, 'Rooftop Session');
  const detail = eventDetail(app);
  const tab = detail.getByRole('tab', { name: new RegExp(`^${app.t('Setlist')}$`, 'i') });
  if (await tab.count()) await tab.click();
  await app.settle();
  await expect(detail.getByText('Warm-up').filter({ visible: true }).first()).toBeVisible();
  await detail.getByText(app.t('Spares')).filter({ visible: true }).first().scrollIntoViewIfNeeded();
  await shot(app, 'gig');
});

test('@smoke @desktop offline: a name and a spare changed with no signal arrive when it is back', async ({ app, context }) => {
  test.slow();
  const panel = await edit(app);
  await context.setOffline(true);
  await nameSet(app, panel, app.t('Set {n}', { n: 1 }), 'Warm-up');
  await region(panel, app.t('Set {n}', { n: 2 })).getByRole('button', { name: moveName(app) }).first().click();
  await app.settle();
  await dialog(app).getByRole('button', { name: new RegExp(`^${app.t('Spares')}`) }).click();
  await app.settle();
  await save(app, panel);
  await shot(app, 'offline-saved');
  expect(await marks(app)).toEqual({ named: 0, spares: 0 });
  await context.setOffline(false);
  await expect.poll(async () => marks(app), { timeout: 30_000 }).toEqual({ named: 4, spares: 1 });
});

test('@smoke @desktop Live stops before the Spares, and calls one', async ({ app }) => {
  test.slow();
  await withSpares(app);
  await openEvent(app, 'Rooftop Session');
  await intoLive(app);
  await app.settle();
  const next = (page: Page) => liveTransport(page).getByRole('button', { name: app.t('Next song'), exact: true });
  // Eight songs in the two sets.
  for (let i = 0; i < 7; i++) await nextSong(app);
  await expect(next(app.page)).toBeDisabled();
  await shot(app, 'live-last');
  await openSetlistView(app);
  const list = app.page.getByRole('list', { name: app.t('Setlist') }).filter({ visible: true }).first();
  await expect(list.locator('[data-set-head]')).toHaveText(['Warm-up', app.t('Set {n}', { n: 2 }), app.t('Spares')], { ignoreCase: true });
  const spare = list.getByRole('button', { name: new RegExp(`^${app.t('Go to {title}', { title: '' }).trim()}`) }).last();
  await spare.scrollIntoViewIfNeeded();
  await shot(app, 'live-list');
  await spare.click();
  await app.settle();
  await backToSong(app).catch(() => {});
  await shot(app, 'live-spare');
  await expect(next(app.page)).toBeEnabled();
});

test.describe('member', () => {
  test.use({ role: 'member' });
  test('@smoke @desktop a member reads the names and Spares, and changes nothing', async ({ app }) => {
    await withSpares(app);
    const panel = await read(app);
    await expect(panel).toContainText('Warm-up');
    await expect(panel).toContainText(app.t('Not in the total'));
    await expect(panel.getByRole('button', { name: app.t('Edit'), exact: true })).toHaveCount(0);
    await shot(app, 'member');
  });
});

test('@smoke @desktop a long set name leaves the songs\' titles whole when choosing', async ({ app }) => {
  const panel = await edit(app);
  await nameSet(app, panel, app.t('Set {n}', { n: 1 }), 'Last set, after the cake and the speeches');
  await panel.getByRole('button', { name: app.t('Add spares') }).filter({ visible: true }).first().click();
  await app.settle();
  const picker = dialog(app);
  await expect(picker.getByText(/after the cake/).first()).toBeVisible();
  await shot(app, 'long-set-name');
  // A title stands on the lines its own words need, never one letter under the other, and nothing goes past the edge.
  const titles = await picker.locator('button[aria-pressed]').evaluateAll((rows) =>
    rows.map((r) => {
      const title = r.querySelector<HTMLElement>('.break-words, [class*="bw-"]')!;
      const box = r.getBoundingClientRect();
      const words = [...r.querySelectorAll<HTMLElement>('span')].find((x) => x.childElementCount === 0 && !!x.textContent?.trim())!;
      const line = parseFloat(getComputedStyle(words).lineHeight) || parseFloat(getComputedStyle(words).fontSize) * 1.3;
      return { said: words.textContent, lines: Math.round(words.getBoundingClientRect().height / line), needs: words.textContent!.trim().split(/\s+/).length, past: Math.round(r.scrollWidth - box.width), t: !!title };
    }),
  );
  expect(titles.length).toBeGreaterThan(3);
  expect(titles.filter((x) => x.lines > Math.min(3, x.needs) || x.past > 1), JSON.stringify(titles)).toEqual([]);
});
