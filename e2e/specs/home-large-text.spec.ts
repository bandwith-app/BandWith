import type { Locator } from '@playwright/test';
import { test, expect, type App } from '../fixtures';
import { brokenWords, cutText, largeText } from '../support/largeText';

/**
 * Home with the phone's text at its largest (hub, Dec 22): "Coming up" keeps
 * its words whole, the band's name is not cut in the header, the names in the
 * bottom bar stay apart. At the normal size nothing of it is switched on.
 */

const shot = async (app: App, name: string) => {
  if (process.env.SHOTS_DIR) await app.page.screenshot({ path: `${process.env.SHOTS_DIR}/${test.info().project.name}-${name}.png` });
};
/** Settled at the larger size. What is drawn again after the words grew (a fitted name) has its own size back: it grows again. */
const enlarge = async (app: App, scale = 2) => {
  await largeText(app, scale);
  await app.settle();
  await app.page.evaluate(() => document.body.classList.toggle('grow-again'));
  await app.settle();
};
const comingUp = (app: App) => app.page.getByTestId('coming-up').filter({ visible: true }).last();
/** The Duo has a side rail instead of the bar; in the Laptop pose Home has no header. */
const isDuo = () => test.info().project.name.startsWith('duo');
const headerName = async (app: App) => {
  if (test.info().project.name === 'duo-laptop') return null;
  const name = app.page.locator('header h1').filter({ visible: true }).first();
  await expect(name).toBeVisible();
  return name;
};
/** All of it is drawn: no line behind a "…". (Letters taller than a tight line count as height in Chromium: half a line is a line.) */
const whole = (l: Locator) =>
  l.evaluate((el) => el.scrollHeight - el.clientHeight < parseFloat(getComputedStyle(el).fontSize) / 2 && el.scrollWidth <= el.clientWidth + 1);
/** "Switch band" is only read there, not seen: the arrow says it. */
const cutHeader = async (app: App) => (await cutText(app.page.locator('header').filter({ visible: true }).first())).filter((what) => !what.endsWith(app.t('Switch band')));
const tabs = (app: App) => app.page.locator('[data-tab-key]').filter({ visible: true });

test.beforeEach(async ({ app }) => {
  await expect(comingUp(app)).toBeVisible();
  await app.settle();
});

test('@smoke at the normal text size nothing changes', async ({ app }) => {
  await expect(app.page.locator('body')).not.toHaveClass(/bw-large-text/);
  await shot(app, 'home-normal');
  await comingUp(app).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await app.settle();
  await shot(app, 'coming-up-normal');
});

for (const scale of [2, 1.3]) {
  test(`@smoke the phone's text at ${scale * 100}%: Coming up, the band's name and the bottom bar are whole`, async ({ app }) => {
    await enlarge(app, scale);
    await expect.soft(app.page.locator('body')).toHaveClass(/bw-large-text/);
    await shot(app, `home-${scale * 100}`);

    const name = await headerName(app);
    if (name) {
      expect.soft(await whole(name), "the band's name, no …").toBe(true);
      expect.soft(await brokenWords(name), "the band's name, on two lines").toEqual([]);
      expect.soft(await cutHeader(app), 'the header').toEqual([]);
    }

    const list = comingUp(app);
    expect.soft(await brokenWords(list), 'words of Coming up on two lines').toEqual([]);
    expect.soft(await cutText(list), 'Coming up').toEqual([]);

    // Each name inside its own tab, and the tab as big as ever.
    await expect(tabs(app)).toHaveCount(isDuo() ? 0 : 4);
    for (const tab of await tabs(app).all()) {
      expect.soft(await cutText(tab), 'the bottom bar').toEqual([]);
      for (const label of await tab.locator('[data-nav-label]').all()) expect.soft(await whole(label), 'a name in the bar, no …').toBe(true);
      const box = (await tab.boundingBox())!;
      expect.soft(Math.min(box.width, box.height), 'room for the finger').toBeGreaterThanOrEqual(43);
    }

    // Scrolled, the header stays whole.
    await list.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await app.settle();
    if (name) expect.soft(await cutHeader(app), 'the header, scrolled').toEqual([]);
    await shot(app, `coming-up-${scale * 100}`);
  });
}

test('at 200%: a long band name, a long title and a fee', async ({ app }) => {
  await app.editDb((db) => {
    const wedding = db.events.find((e) => e.title === 'Hudson Valley Wedding')!;
    wedding.title = 'Anniversary Fundraiser Extravaganza';
    db.bands.find((b) => b.name === 'Velvet Static')!.name = 'The Metropolitan Philharmonic Underground';
  });
  await expect(comingUp(app)).toContainText('Extravaganza');
  await enlarge(app);
  expect.soft(await brokenWords(comingUp(app)), 'words on two lines').toEqual([]);
  expect.soft(await cutText(comingUp(app)), 'Coming up').toEqual([]);
  const name = (await headerName(app))!;
  expect.soft(await brokenWords(name)).toEqual([]);
  // Two lines at most, then "…": the whole name, and what the button does, are still read.
  await expect.soft(name).toHaveText('The Metropolitan Philharmonic Underground');
  await expect.soft(app.page.getByRole('button', { name: /Metropolitan Philharmonic Underground.*Switch band/i })).toBeVisible();
  await shot(app, 'long-200');
});

test.describe('German: the longest name in the bottom bar', () => {
  test.use({ lang: 'de' });
  test('@smoke whole at 200%', async ({ app }) => {
    await enlarge(app);
    await expect(tabs(app)).toHaveCount(isDuo() ? 0 : 4);
    for (const tab of await tabs(app).all()) {
      expect.soft(await cutText(tab)).toEqual([]);
      for (const label of await tab.locator('[data-nav-label]').all()) {
        expect.soft(await whole(label), 'the whole name').toBe(true);
        expect.soft(await label.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)), 'big enough to read').toBeGreaterThanOrEqual(8);
      }
    }
    expect.soft(await brokenWords(comingUp(app))).toEqual([]);
    await shot(app, 'german-200');
  });
});

/** A browser's own larger text is another thing: the spaces grow, the words stay. On a narrow phone the words were cut in two ("Hudso / n Valley"). */
test.describe('German, on a phone 320 wide', () => {
  test.use({ lang: 'de' });
  for (const root of [16, 20]) {
    test(`a browser's text at ${root / 0.16}%: the names of the dates are whole`, async ({ app }) => {
      test.skip(isDuo(), 'the Duo has its own width');
      await app.page.setViewportSize({ width: 320, height: 700 });
      await app.page.addStyleTag({ content: `:root{font-size:${root}px}` });
      await app.settle();
      expect.soft(await brokenWords(comingUp(app)), 'Coming up').toEqual([]);
    });
  }
});

test('two columns: Your turn and Next up start level', async ({ app }) => {
  await app.editDb((db) => {
    // No gig today: Your turn comes first.
    for (const e of db.events) if (e.title === 'Rooftop Session') e.event_date = '2027-01-22';
  });
  await app.settle();
  test.skip(!(await app.page.locator('[data-home-columns="2"]').count()), 'one column');
  const cards = await app.page.locator('[data-home-columns="2"]').evaluate((el) =>
    [...el.children].filter((c) => c.tagName === 'DIV').map((c) => c.querySelector('h2')!.parentElement!.nextElementSibling!.getBoundingClientRect().top));
  expect(Math.abs(cards[0] - cards[1])).toBeLessThan(1);
});
