import { test, expect, type App } from '../fixtures';
import { openHub } from '../support/hub';
import { isWide } from '../support/flows';

/**
 * Part U · U1.5 hub shell on a tablet (designs a/20 landscape, a/21
 * portrait): Band members is no longer a 760 px column in the middle of the
 * window. Landscape: a rail (title, search, tabs with counts, the one primary
 * at its foot) | the list | the member beside it. Portrait: tabs across the
 * top, the list full width, the member sliding over from the right.
 */

const openMembers = async (app: App) => {
  await openHub(app);
  await app.page
    .getByRole('button', { name: new RegExp(`^${app.t('Members ({count})', { count: '\\d+' }).replace(/[()]/g, '\\$&')}`) })
    .filter({ visible: true })
    .first()
    .click();
  await app.settle();
};

const shell = (app: App) => app.page.locator('[data-bw-hub-shell]');
const tab = (app: App, name: string) => shell(app).getByRole('tab', { name: new RegExp(`^${app.t(name)}`) });
const rows = (app: App) => shell(app).getByRole('list', { name: app.t('All members') }).getByRole('listitem');
const detail = (app: App) => app.page.locator('.bw-member-detail').filter({ visible: true });

test('@smoke Band members on a tablet: rail or top tabs, the list, the member beside it', async ({ app }) => {
  test.skip(!(await isWide(app)), 'tablet windows only');
  const { width: W, height: H } = app.page.viewportSize()!;
  const landscape = W > H;
  await openMembers(app);

  await expect(shell(app)).toHaveAttribute('data-bw-hub-shell', landscape ? 'rail' : 'top');
  // The hub owns its detail column: nothing from Settings (the profile editor) shows there.
  await expect(app.page.locator('.bw-pane-detail').filter({ visible: true })).toHaveCount(0);
  for (const name of ['Everyone', 'Band', 'Subs', 'Admins']) await expect(tab(app, name)).toBeVisible();
  await expect(tab(app, 'Everyone')).toHaveAttribute('aria-selected', 'true');
  const invite = shell(app).getByRole('button', { name: app.t('Invite member') });
  await expect(invite).toHaveCount(1);

  const list = (await shell(app).locator('.bw-hub-list').boundingBox())!;
  if (landscape) {
    // The rail beside the nav rail, then the list; Invite member at the rail's foot.
    const railBox = (await shell(app).locator('.bw-hub-rail').boundingBox())!;
    expect(railBox.x).toBeGreaterThanOrEqual(84 - 1);
    expect(railBox.width).toBeGreaterThanOrEqual(230);
    expect(railBox.width).toBeLessThanOrEqual(272);
    expect(list.x).toBeGreaterThanOrEqual(railBox.x + railBox.width - 1);
    const inv = (await invite.boundingBox())!;
    expect(inv.x + inv.width).toBeLessThanOrEqual(railBox.x + railBox.width + 1);
  } else {
    expect(list.width).toBeGreaterThan(W * 0.85);
  }

  // Admins: only the admins.
  await tab(app, 'Admins').click();
  await expect(tab(app, 'Admins')).toHaveAttribute('aria-selected', 'true');
  const admins = await rows(app).count();
  expect(admins).toBeGreaterThan(0);
  await tab(app, 'Band').click();
  expect(await rows(app).count()).toBeGreaterThan(admins);

  // A member opens beside the list (landscape) or slides over (portrait).
  await rows(app).first().getByRole('button').first().click();
  await app.settle();
  await expect(detail(app)).toBeVisible();
  // The pane adds no bottom padding: MemberDetail keeps its own room for the
  // home indicator (padded twice, a bottom field jumped with the keyboard).
  expect(
    await detail(app).evaluate((e) => getComputedStyle(e.closest('.bw-pane-detail') ?? e).paddingBottom),
  ).toBe('0px');
  const d = (await detail(app).boundingBox())!;
  expect(Math.round(d.x + d.width)).toBe(W);
  if (landscape) {
    // Two columns (12-20 case 2): the rail folds, the detail follows the list.
    await expect(shell(app).locator('.bw-hub-rail')).toHaveCount(0);
    const folded = (await shell(app).locator('.bw-hub-list').boundingBox())!;
    expect(folded.x).toBeLessThan(list.x);
    expect(d.x).toBeGreaterThanOrEqual(folded.x + folded.width - 1);
    await expect(rows(app).first()).toBeVisible();
  } else {
    expect(d.width).toBeLessThanOrEqual(561);
    expect(d.x).toBeGreaterThan(0);
    // Over the tab bar, full height, with the bar dimmed under the scrim (a/18 a/21).
    expect(Math.round(d.y + d.height)).toBe(H);
    await expect.poll(() => app.page.evaluate((y) => document.elementFromPoint(20, y)?.classList.contains('bw-hub-scrim') ?? false, H - 30)).toBe(true);
    // The dimmed hub closes it (a spot with no control: a row or a tab
    // tapped there opens what it shows instead, owner 12-18).
    const heading = (await shell(app).getByRole('heading').first().boundingBox())!;
    await app.page.mouse.click(heading.x + 8, heading.y + heading.height / 2);
    await expect(detail(app)).toHaveCount(0);
  }
  await app.check('Members hub shell');
});
