import { test, expect, type App } from '../fixtures';
import { DUO_BOOK, DUO_CLOSED_P, DUO_LAPTOP, type DuoRegions } from '../support/devices';
import { openHub, showHalf } from '../support/hub';
import { escapeRe } from '../support/flows';

/**
 * iPhone Duo turned while Settings is open (release gate, seen on the Duo
 * simulator). On two pages the app opens Settings' profile editor beside
 * "Who you are" by itself. Turned closed → book → Laptop with Band members
 * open, that editor stayed open on one page: full screen over the hub, and
 * the first Back closed the hidden hub. The editor the app opened leaves
 * when two pages become one, unless something in it was typed: then it
 * stays, so nothing is lost.
 */

const editor = (app: App) => app.page.locator('.bw-identity-detail').filter({ visible: true });
const whoYouAre = (app: App) => app.page.getByRole('searchbox', { name: app.t('Find a tool or a setting') });

/** The Duo changes posture, as the native shell reports it (window size + display regions). */
async function turn(app: App, w: number, h: number, regions: DuoRegions) {
  await app.page.setViewportSize({ width: w, height: h });
  await app.page.evaluate(
    ([r, vw, vh]) => {
      (window as unknown as { __bwApplyRegions: (x: unknown) => void }).__bwApplyRegions({ ...(r as object), viewport: { w: vw, h: vh } });
    },
    [regions, w, h] as const,
  );
  await app.settle();
}
const toClosed = (app: App) => turn(app, 466, 678, DUO_CLOSED_P);
const toBook = (app: App) => turn(app, 951, 669, DUO_BOOK);
const toLaptop = (app: App) => turn(app, 669, 951, DUO_LAPTOP);

test.beforeEach(async ({ app }, info) => {
  test.skip(info.project.name !== 'duo-book', 'turns the Duo from its book profile');
  await toClosed(app);
  await openHub(app);
});

test('@duo-book closed → book → Laptop with Band members open: the hub stays on top, not the profile editor', async ({ app }) => {
  const label = escapeRe(app.t('Members ({count})', { count: 'N' })).replace('N', '\\d+');
  await app.page.getByRole('button', { name: new RegExp(`^${label}$`) }).filter({ visible: true }).first().click();
  await app.settle();
  await toBook(app);
  await app.page.getByRole('button', { name: /Marta C\./ }).filter({ visible: true }).first().click();
  await app.settle();
  await toLaptop(app);

  await expect(editor(app)).toHaveCount(0);
  await expect(app.page.getByRole('heading', { name: app.t('Members') }).filter({ visible: true }).first()).toBeInViewport();
  // Back walks the pages on screen, never one hidden under the editor.
  const back = app.page
    .getByRole('button', { name: new RegExp(`^(${escapeRe(app.t('Go back'))}|${escapeRe(app.t('Back'))})$`) })
    .filter({ visible: true })
    .last();
  for (let i = 0; i < 3 && !(await whoYouAre(app).isVisible()); i++) {
    await back.click();
    await app.settle();
    await expect(editor(app)).toHaveCount(0);
  }
  await expect(whoYouAre(app)).toBeVisible();
});

test('@duo-book a profile with typed changes stays open when two pages become one', async ({ app }) => {
  // "Who you are" is the Band page's "You & settings" (2.0): the editor stands beside that tab.
  await showHalf(app, 'you');
  await toBook(app);
  // Two pages: the app opens the editor beside "Who you are".
  await expect(editor(app)).toHaveCount(1);
  await editor(app).getByRole('textbox', { name: app.t('Full name') }).fill('Leo Marchetti');
  await toLaptop(app);

  await expect(editor(app)).toHaveCount(1);
  await expect(editor(app).getByRole('textbox', { name: app.t('Full name') })).toHaveValue('Leo Marchetti');
});
