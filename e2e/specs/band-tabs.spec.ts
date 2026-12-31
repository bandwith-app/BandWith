import { test, expect, type App } from '../fixtures';
import { hubRow, openHub, showHalf } from '../support/hub';
import { pressItself } from '../support/tabs';
import { escapeRe } from '../support/flows';

/**
 * The Band page in two tabs, "The band" and "You & settings": which one each way in opens, that Back returns to
 * it, that each keeps its own place, and what stands beside The band on two columns.
 */
const hub = (app: App) => app.page.locator('.bw-pane-hub').filter({ visible: true }).first();
const tab = (app: App, name: 'The band' | 'You & settings') => hub(app).getByRole('tab', { name: app.t(name) });
const selected = (app: App, name: 'The band' | 'You & settings') => expect(tab(app, name)).toHaveAttribute('aria-selected', 'true');
const sideBySide = (app: App) =>
  app.page.evaluate(() => {
    const at = (a: string) => document.querySelector(`[${a}]`)?.getAttribute(a);
    return at('data-bw-two-pane') != null && (at('data-bw-wide') == null || at('data-bw-nav-dock') === 'left');
  });
const rail = (app: App) => app.page.locator('.bw-duo-rail').filter({ visible: true }).count();
const scrollTop = (app: App) => hub(app).evaluate((e) => e.scrollTop);

test('@smoke @desktop Band in the menu opens The band; Back from a page comes back to its tab', async ({ app }) => {
  await openHub(app);
  await selected(app, 'The band');
  await expect(hubRow(app, 'Repertoire')).toBeVisible();
  await showHalf(app, 'you');
  await hubRow(app, 'App settings').click();
  await app.settle();
  await app.page.keyboard.press('Escape');
  await app.settle();
  await selected(app, 'You & settings');
  await showHalf(app, 'band');
  await hubRow(app, 'To-dos').click();
  await app.settle();
  await app.page.keyboard.press('Escape');
  await app.settle();
  await selected(app, 'The band');
});

test('@smoke @desktop your face on Home opens You & settings; the Duo rail’s face is its Band item', async ({ app }) => {
  await app.tab('Home');
  const name = (await rail(app)) ? 'Open Band' : 'Open Identity and Account Hub';
  await pressItself(app.page.getByRole('button', { name: new RegExp(`(^|, )${escapeRe(app.t(name))}(,|$)`) }).filter({ visible: true }).first());
  await app.settle();
  await selected(app, (await rail(app)) ? 'The band' : 'You & settings');
});

test('@smoke a search finds the other tab’s rows, and Back returns to where that row is', async ({ app }) => {
  await openHub(app);
  await app.page.getByRole('searchbox', { name: app.t('Find a tool or a setting') }).filter({ visible: true }).first().fill('notifications');
  await hub(app).getByRole('button', { name: new RegExp(`^${app.t('Notifications')}`) }).first().click();
  await app.settle();
  await app.page.keyboard.press('Escape');
  await app.settle();
  await selected(app, 'You & settings');
});

test('@smoke each tab keeps its own place in the scroll', async ({ app }) => {
  await openHub(app);
  test.skip(await hub(app).evaluate((e) => e.scrollHeight - e.clientHeight < 60), 'the whole tab fits');
  const scrollTo = async (y: number) => {
    await hub(app).evaluate((e, top) => e.scrollTo({ top }), y);
    await app.page.waitForTimeout(200);
  };
  await scrollTo(40);
  // Clicked where it is, without scrolling it back into sight.
  await tab(app, 'You & settings').dispatchEvent('click');
  await selected(app, 'You & settings');
  await expect.poll(() => scrollTop(app)).toBe(0);
  await tab(app, 'The band').dispatchEvent('click');
  await expect.poll(() => scrollTop(app)).toBe(40);
  // Scrolled and left at once, before the page has told of the scroll.
  await hub(app).evaluate((e, name) => {
    e.scrollTo({ top: 55 });
    [...e.querySelectorAll<HTMLElement>('[role="tab"]')].find((x) => x.textContent === name)!.click();
  }, app.t('You & settings'));
  await selected(app, 'You & settings');
  await tab(app, 'The band').dispatchEvent('click');
  await expect.poll(() => scrollTop(app)).toBe(55);
});

test('@smoke @desktop two columns: what needs a look and who plays; a person tapped opens in Members', async ({ app }) => {
  await openHub(app);
  test.skip(!(await sideBySide(app)), 'two columns side by side only');
  const start = app.page.getByTestId('band-start');
  await expect(start.getByRole('heading', { name: app.t('Needs a look') })).toBeVisible();
  await start.getByRole('button', { name: /Marta C\./ }).click();
  await app.settle();
  await expect(app.page.getByRole('heading', { name: app.t('Marta C.') }).or(app.page.locator('.bw-pane-detail').getByText('Marta C.')).filter({ visible: true }).first()).toBeVisible();
  await app.check('Marta’s page, from Who plays');
});

test('@smoke @desktop two columns: Invite opens the invite sheet in Members', async ({ app }) => {
  await openHub(app);
  test.skip(!(await sideBySide(app)), 'two columns side by side only');
  await app.page.getByTestId('band-start').getByRole('button', { name: app.t('Invite', { context: 'verb' }) }).click();
  await app.page.getByRole('button', { name: app.t('One person by email') }).filter({ visible: true }).first().click();
  await expect(app.page.getByPlaceholder(app.t('Name or email address…')).filter({ visible: true }).first()).toBeVisible();
});

test('@smoke @desktop two columns: the profile stands beside You & settings only', async ({ app }) => {
  await openHub(app);
  test.skip(!(await sideBySide(app)), 'two columns side by side only');
  const name = app.page.getByLabel(app.t('Full name'), { exact: true });
  await expect(name).toHaveCount(0);
  await showHalf(app, 'you');
  await expect(name).toBeVisible();
  await expect(app.page.getByTestId('band-start')).toHaveCount(0);
  await showHalf(app, 'band');
  await expect(name).toHaveCount(0);
  await expect(app.page.getByTestId('band-start')).toBeVisible();
});
