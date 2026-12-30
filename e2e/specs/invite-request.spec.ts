import { test, expect, type App } from '../fixtures';
import { hubRow, openHub } from '../support/hub';

/** Invite pressed on the Band page: the sheet comes with Members however long that takes, and never on a later visit. */
const sideBySide = (app: App) =>
  app.page.evaluate(() => {
    const at = (a: string) => document.querySelector(`[${a}]`)?.getAttribute(a);
    return at('data-bw-two-pane') != null && (at('data-bw-wide') == null || at('data-bw-nav-dock') === 'left');
  });

/** The Members page's code does not arrive until `arrive()`: a slow connection. */
async function slowMembers(app: App) {
  let arrive = () => {};
  const gate = new Promise<void>((resolve) => { arrive = resolve; });
  await app.page.context().route(/BandMembersView[^/]*\.js/, async (route) => {
    await gate;
    await route.fallback();
  });
  await app.page.reload();
  await app.settle();
  return () => arrive();
}

const inviteSheet = (app: App) => app.page.getByRole('dialog', { name: app.t('Invite the band') });
const invite = (app: App) => app.page.getByTestId('band-start').getByRole('button', { name: app.t('Invite', { context: 'verb' }) });

test('@smoke @desktop two columns: Members arriving late still opens the Invite sheet', async ({ app }) => {
  const arrive = await slowMembers(app);
  await openHub(app);
  await app.settle();
  test.skip(!(await sideBySide(app)), 'two columns side by side only');
  await invite(app).click();
  await app.page.waitForTimeout(6_500);
  arrive();
  await expect(inviteSheet(app)).toBeVisible();
});

test('@smoke @desktop two columns: another page opened before Members arrived: no sheet on a later visit', async ({ app }) => {
  const arrive = await slowMembers(app);
  await openHub(app);
  await app.settle();
  test.skip(!(await sideBySide(app)), 'two columns side by side only');
  await invite(app).click();
  await app.tab('Home');
  await app.settle();
  arrive();
  await openHub(app);
  await hubRow(app, 'Members').click();
  await expect(app.page.getByRole('button', { name: /Sam|Marta/ }).first()).toBeVisible();
  await app.settle();
  await expect(inviteSheet(app)).toHaveCount(0);
});
