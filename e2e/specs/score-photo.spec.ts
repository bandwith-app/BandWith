import { test, expect, type App } from '../fixtures';

/**
 * A paper score read from a photo (score_photo, off for everyone until its row
 * says otherwise): the made-up page "Porch Light" of the demo and its two
 * stored readings (src/lib/demo/demoScorePhoto.ts). They differ in bar 3, both
 * miss the dot in bar 5, and in bar 7 one chord is read differently.
 */
const flag = (app: App, enabled: boolean) =>
  app.editDb((db) => {
    (db as unknown as Record<string, unknown>).app_flags = [{ key: 'score_photo', enabled, min_app_version: null }];
  });

const open = async (app: App, fault?: string) => {
  await flag(app, true);
  await app.page.evaluate((f) => {
    if (f) localStorage.setItem('bw-e2e-fn-faults', JSON.stringify({ 'score-photo': f }));
    else localStorage.removeItem('bw-e2e-fn-faults');
  }, fault);
  await app.page.goto('/?score-photo=1');
  await expect(app.page.locator('[data-rights]')).toBeVisible({ timeout: 30_000 });
  await app.settle();
};
const button = (app: App, name: string) => app.page.getByRole('button', { name: app.t(name), exact: true });

/** The sample page, its corners as found, and the word that the music may be used. */
const onePage = async (app: App) => {
  await button(app, 'Use a sample page').click();
  await expect(app.page.locator('[data-corners]')).toBeVisible({ timeout: 20_000 });
  await button(app, 'Use this page').click();
  await expect(app.page.locator('[data-scan-page]')).toBeVisible({ timeout: 20_000 });
  await expect(button(app, 'Read the page')).toBeDisabled();
  await app.page.locator('[data-rights]').click();
};
const read = async (app: App) => {
  await button(app, 'Read the page').click();
  await expect(app.page.locator('[data-check-bar]')).toBeVisible({ timeout: 20_000 });
};
const drawn = (app: App) => expect(app.page.locator('[data-notes-picture="ready"]').first()).toBeVisible({ timeout: 20_000 });

/** Nothing to press lies under another layer (the Duo's rail, a tab bar). */
const reachable = async (app: App, name: string) => {
  const b = button(app, name);
  await expect(b).toBeInViewport({ ratio: 1 });
  await b.click({ trial: true });
};

const wholeWay = async (app: App) => {
  await open(app);
  await app.check('score photo: empty');
  await onePage(app);
  await app.check('score photo: one page');
  await read(app);
  await drawn(app);

  // Bar 3: the readings differ, and the photo shows the same bar.
  const bar = app.page.locator('[data-check-bar]');
  await expect(bar).toHaveAttribute('data-check-bar', '0:2');
  await expect(app.page.getByText(app.t('{count} bars to check', { count: 3 }))).toBeVisible();
  await expect(app.page.getByText(app.t('The two readings found different notes.'))).toBeVisible();
  await reachable(app, 'Fix the note');
  await reachable(app, 'It’s right');
  await app.check('score photo: a doubtful bar');

  // The second reading has it right.
  await app.page.getByRole('tab', { name: app.t('Second reading') }).click();
  await button(app, 'It’s right').click();

  // Bar 5: both missed the dot, so the bar is too short. Put it back.
  await expect(bar).toHaveAttribute('data-check-bar', '0:4');
  await button(app, 'Fix the note').click();
  await expect(app.page.locator('[data-edit-bar]')).toBeVisible();
  await drawn(app);
  await reachable(app, 'Bar done');
  await app.check('score photo: fixing a bar');
  await app.page.locator('[data-note="notes:0"]').click();
  await button(app, 'Dotted').click();
  await expect(app.page.locator('[data-bar-note="odd"]')).toHaveCount(0);
  await button(app, 'Undo').click();
  await expect(app.page.locator('[data-bar-note="odd"]')).toHaveCount(1);
  await button(app, 'Dotted').click();
  await button(app, 'Bar done').click();

  await expect(bar).toHaveAttribute('data-check-bar', '0:6');
  await button(app, 'It’s right').click();

  await expect(app.page.getByText(app.t('Every doubtful bar checked'))).toBeVisible();
  await drawn(app);
  await expect(app.page.locator('[data-bar="0:7"]')).toBeVisible();
  await reachable(app, 'Use this score');
  await app.check('score photo: the whole score');
  await button(app, 'Use this score').click();
  const got = await app.page.waitForFunction(() => (window as unknown as { __bwScorePhoto?: { xml: string; pages: number; doubts: unknown[] } }).__bwScorePhoto);
  const result = await got.jsonValue();
  expect(result).toMatchObject({ pages: 1 });
  expect(result!.doubts).toHaveLength(3);
  expect(result!.xml.match(/<measure /g)).toHaveLength(8);
};

test('a photo of a score: corners, two readings, the doubtful bars, the whole score @smoke @desktop', async ({ app }) => {
  await wholeWay(app);
});

test.describe('in de', () => {
  test.use({ lang: 'de' });
  test('the longest words fit on every step @smoke', async ({ app }) => {
    expect(app.t('Use this score')).not.toBe('Use this score');
    await wholeWay(app);
  });
});

test('left half-way: the page and what was checked are there after a restart; deleting lets go of it', async ({ app }) => {
  await open(app);
  await onePage(app);
  await read(app);
  await button(app, 'It’s right').click();
  await expect(app.page.locator('[data-check-bar]')).toHaveAttribute('data-check-bar', '0:4');
  await app.page.waitForTimeout(900); // the draft is written a moment after the last change
  await app.page.goto('/?score-photo=1');
  await expect(app.page.locator('[data-check-bar]')).toHaveAttribute('data-check-bar', '0:4', { timeout: 30_000 });
  await app.settle();

  await button(app, 'Back').first().click();
  await app.page.getByRole('button', { name: app.t('Delete the photos') }).click();
  await app.check('score photo: delete the photos?');
  await button(app, 'Delete').click();
  await expect(app.page.locator('[data-check-bar]')).toHaveCount(0);
  await app.page.goto('/?score-photo=1');
  await expect(app.page.locator('[data-rights]')).toBeVisible({ timeout: 30_000 });
  await expect(app.page.locator('[data-scan-page]')).toHaveCount(0);
});

for (const [fault, says] of [
  ['off', 'Reading photos isn’t available right now.'],
  ['allowance', 'Your band has no pages left this month.'],
] as const)
  test(`the reading says why it can't go on: ${fault}`, async ({ app }) => {
    await open(app, fault);
    await onePage(app);
    await button(app, 'Read the page').click();
    await expect(app.page.getByText(app.t(says))).toBeVisible();
    await app.check(`score photo: ${fault}`);
    await button(app, 'Back to the photos').click();
    await expect(app.page.locator('[data-scan-page]')).toBeVisible();
  });

test('switched off: nothing opens', async ({ app }) => {
  await flag(app, false);
  await app.page.goto('/?score-photo=1');
  await expect(button(app, 'Home').first()).toBeVisible({ timeout: 30_000 });
  await app.settle();
  await expect(app.page.locator('[data-rights]')).toHaveCount(0);
});
