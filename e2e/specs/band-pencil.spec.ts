import { test, expect, type App } from '../fixtures';
import { cutText, largeText } from '../support/largeText';
import { openRepertoire, openSong, openSongMenus, openSongOptions, songEditor, songPage } from '../support/songs';

/**
 * The pencil for the whole band (365): an admin writes for everyone (blue) or for themselves (pink)
 * with the tool every member has; members read the band's and write their own over it.
 */
const open = async (app: App, title = 'Paper Boats') => {
  await app.page.evaluate(() => {
    localStorage.setItem('bw-song-page-v2', 'on');
    localStorage.setItem('bw-song-menus', JSON.stringify({ opened: 2, songs: [] }));
  });
  await openRepertoire(app);
  await openSong(app, title);
};
const bar = (app: App) => app.page.locator('[data-pencil-bar]');
const words = (app: App) => songPage(app).locator('p[data-line]');
const take = async (app: App) => {
  const options = await openSongOptions(app);
  await options.locator('[data-action="pencil"]').click();
  await expect(bar(app)).toBeVisible();
  await app.settle();
};
const who = (app: App, name: 'For the band' | 'Only me') => bar(app).getByRole('tab', { name: app.t(name), exact: true });
const tool = async (app: App, k: string) => {
  await bar(app).locator(`[data-tool="${k}"]`).click();
  await app.settle();
};
/** A tap on the word at `x` px of a line. */
const tapAt = async (app: App, line: number, x = 14) => {
  const b = (await words(app).nth(line).boundingBox())!;
  await app.page.mouse.click(b.x + x, b.y + b.height - 12);
  await app.settle();
};
const marks = (app: App, band: boolean) => songPage(app).getByRole('list', { name: app.t(band ? 'The band’s marks' : 'My pencil'), exact: true }).locator('li');
const rows = async (app: App, table: 'song_band_pencil_marks' | 'song_personal_marks') => ((await app.readDb()) as unknown as Record<string, unknown[]>)[table] ?? [];
const done = async (app: App) => {
  await bar(app).getByRole('button', { name: app.t('Done'), exact: true }).click();
  await app.settle();
};

test('the pencil in the head, Edit song under its row, For the band first and said on the help line @smoke @desktop', async ({ app }) => {
  await open(app);
  const options = await openSongOptions(app);
  const names = await options.locator('[data-action]').evaluateAll((e) => e.map((x) => x.getAttribute('data-action')));
  expect(names.slice(0, 2)).toEqual(['pencil', 'edit']);
  await options.locator('[data-action="pencil"]').click();
  await expect(bar(app)).toBeVisible();
  await expect(who(app, 'For the band')).toHaveAttribute('aria-selected', 'true');
  await expect(bar(app).locator('[data-pencil-help]')).toContainText(app.t('Everyone in the band sees it.'));
  await who(app, 'Only me').click();
  await expect(bar(app).locator('[data-pencil-help]')).not.toContainText(app.t('Everyone in the band sees it.'));
  // Kept while on the same song.
  await done(app);
  await take(app);
  await expect(who(app, 'Only me')).toHaveAttribute('aria-selected', 'true');
  await app.check('pencil bar, two choices');
});

test('each list has its own eraser and Undo; members read the band’s and can’t touch them @smoke @desktop', async ({ app }) => {
  await open(app);
  await take(app);
  await tool(app, 'circle');
  await tapAt(app, 0);
  await expect(marks(app, true)).toHaveCount(1);
  await tool(app, 'marker');
  await tapAt(app, 1);
  await expect(marks(app, true)).toHaveCount(2);
  // The circle and the highlight: each has the band's line under it, never told by the color alone.
  await expect(songPage(app).locator('[data-band-line]')).toHaveCount(2);
  await expect(songPage(app).locator('[data-band-ink]').first()).toHaveCSS('color', /rgb\((1, 71, 255|111, 149, 255)\)/);

  await who(app, 'Only me').click();
  await expect(bar(app).getByRole('button', { name: app.t('Undo'), exact: true })).toBeDisabled();
  await expect(bar(app).getByRole('button', { name: app.t('Eraser'), exact: true })).toBeDisabled();
  await tool(app, 'circle');
  await tapAt(app, 0);
  // Over the band's circle, my own: theirs stays.
  await expect(marks(app, true)).toHaveCount(2);
  await expect(marks(app, false)).toHaveCount(1);
  await bar(app).getByRole('button', { name: app.t('Eraser'), exact: true }).click();
  await tapAt(app, 0);
  await expect(marks(app, false)).toHaveCount(0);
  await expect(marks(app, true)).toHaveCount(2);
  await done(app);
  await expect.poll(async () => (await rows(app, 'song_band_pencil_marks')).length).toBe(2);

  await app.setRole('member', { keepOfflineCache: true });
  await open(app);
  await expect(marks(app, true)).toHaveCount(2);
  await take(app);
  await expect(bar(app).getByRole('tab')).toHaveCount(0);
  await expect(bar(app).locator('[data-pencil-help]')).not.toContainText(app.t('Everyone in the band sees it.'));
  await expect(bar(app).getByRole('button', { name: app.t('Eraser'), exact: true })).toBeDisabled();
  await tool(app, 'circle');
  await tapAt(app, 0);
  await expect(marks(app, false)).toHaveCount(1);
  await tapAt(app, 0);
  await expect(marks(app, false)).toHaveCount(0);
  await expect(marks(app, true)).toHaveCount(2);
  await done(app);

  // My setup's switch for what the band wrote.
  await openSongMenus(app);
  await songPage(app).getByRole('button', { name: app.t('My setup'), exact: true }).click();
  await app.settle();
  await app.page.getByRole('switch', { name: new RegExp(app.t('Band marks')) }).click();
  await app.page.keyboard.press('Escape');
  await app.settle();
  await expect(marks(app, true)).toHaveCount(0);
  // With the pencil in hand they are back, not to be drawn over; put down, they are off again.
  await take(app);
  await expect(marks(app, true)).toHaveCount(2);
  await done(app);
  await expect(marks(app, true)).toHaveCount(0);
});

/** The dot's middle is the capitals' middle, at whatever size they are. */
const onCapitals = async (app: App) => {
  for (const name of ['For the band', 'Only me'] as const) {
    const off = await who(app, name).locator('[data-dot]').evaluate((dot) => {
      const line = dot.parentElement!;
      const base = document.createElement('span');
      base.style.cssText = 'display:inline-block;width:0;height:0';
      line.append(base);
      const c = getComputedStyle(line);
      const pen = document.createElement('canvas').getContext('2d')!;
      pen.font = `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`;
      const middle = base.getBoundingClientRect().bottom - pen.measureText('H').actualBoundingBoxAscent / 2;
      base.remove();
      const d = dot.getBoundingClientRect();
      return Math.abs(d.y + d.height / 2 - middle);
    });
    expect(off, `${name}: px off the capitals' middle`).toBeLessThanOrEqual(1);
  }
};

test('the two choices are whole with larger text and in German @smoke @desktop', async ({ app }) => {
  await open(app);
  await take(app);
  // A plain dot, with room before the words: lighter on the chosen (black) tab.
  const dot = who(app, 'For the band').locator('[data-dot]');
  await expect(dot).toHaveCSS('box-shadow', 'none');
  await expect(dot).toHaveCSS('background-color', 'rgb(111, 149, 255)');
  await expect(who(app, 'Only me').locator('[data-dot]')).toHaveCSS('background-color', 'rgb(194, 0, 78)');
  expect(await dot.evaluate((d) => parseFloat(getComputedStyle(d).marginRight))).toBeGreaterThanOrEqual(8);
  await onCapitals(app);
  await largeText(app);
  await onCapitals(app);
  await expect(who(app, 'For the band')).toBeInViewport();
  expect(await cutText(bar(app).getByRole('tablist', { name: app.t('Who sees it') }))).toEqual([]);
});

const field = (app: App) => bar(app).getByRole('textbox', { name: app.t('What to write') });
const gone = async (app: App) => {
  await expect(bar(app)).toBeHidden();
  await expect(songPage(app)).toBeVisible();
};
const head = (app: App) => songPage(app).getByRole('button', { name: app.t('My pencil'), exact: true });
const half = async (app: App, line: number, text: string) => {
  await tool(app, 'text');
  await tapAt(app, line);
  await field(app).fill(text);
};

test('it opens the same from the head and from Options, and closes with Done and Esc without leaving the song @smoke @desktop', async ({ app }) => {
  await open(app);
  await take(app);
  await done(app);
  await gone(app);
  await openSongMenus(app);
  await head(app).click();
  await expect(who(app, 'For the band')).toHaveAttribute('aria-selected', 'true');
  // Where the head stays (beside the list, a wide window) its sheets open over the pencil, and closing them leaves it in hand.
  // On a phone the head is away with the menus: nothing to open.
  for (const name of ['Options', 'My setup']) {
    const button = songPage(app).getByRole('button', { name: app.t(name), exact: true });
    if (!(await button.isVisible())) continue;
    await button.click();
    await app.settle();
    await expect(app.page.getByRole('dialog', { name: name === 'Options' ? 'Paper Boats' : app.t('My setup') }).last()).toBeVisible();
    await app.page.keyboard.press('Escape');
    await app.settle();
    await expect(bar(app)).toBeVisible();
  }
  await app.page.keyboard.press('Escape');
  await gone(app);
});

test('a word half typed: Esc drops the word alone, then the pencil; Done, Back and a turn of the screen keep it @smoke @desktop', async ({ app }) => {
  await open(app);
  await take(app);
  await half(app, 0, 'soft');
  // No changing sides in the middle of a word.
  await expect(bar(app).getByRole('tab')).toHaveCount(0);
  await app.page.keyboard.press('Escape');
  await expect(field(app)).toBeHidden();
  await expect(bar(app)).toBeVisible();
  await expect(marks(app, true)).toHaveCount(0);

  await half(app, 0, 'soft');
  const size = app.page.viewportSize()!;
  await app.page.setViewportSize({ width: size.height, height: size.width });
  await app.settle();
  await expect(field(app)).toHaveValue('soft');
  await app.page.setViewportSize(size);
  await app.settle();
  await expect(field(app)).toHaveValue('soft');
  await done(app);
  await gone(app);
  await expect(marks(app, true)).toHaveCount(1);

  await take(app);
  await half(app, 1, 'loud');
  await field(app).blur();
  await app.page.keyboard.press('Escape');
  await gone(app);
  await expect(marks(app, true)).toHaveCount(2);
});

test('changing side keeps the tool, puts the eraser down and gives each side its own Undo back @smoke @desktop', async ({ app }) => {
  await open(app);
  await take(app);
  await tool(app, 'circle');
  await tapAt(app, 0);
  await bar(app).getByRole('button', { name: app.t('Eraser'), exact: true }).click();
  await who(app, 'Only me').click();
  await expect(bar(app).getByRole('button', { name: app.t('Eraser'), exact: true })).toHaveAttribute('aria-pressed', 'false');
  await expect(bar(app).locator('[data-tool="circle"]')).toHaveAttribute('aria-pressed', 'true');
  await tapAt(app, 1);
  await who(app, 'For the band').click();
  await bar(app).getByRole('button', { name: app.t('Undo'), exact: true }).click();
  await expect(marks(app, true)).toHaveCount(0);
  await expect(marks(app, false)).toHaveCount(1);
  await who(app, 'Only me').click();
  await bar(app).getByRole('button', { name: app.t('Undo'), exact: true }).click();
  await expect(marks(app, false)).toHaveCount(0);
});

test('Edit song from Options comes back to the song, with the marks on it @smoke @desktop', async ({ app }) => {
  await open(app);
  await take(app);
  await tool(app, 'circle');
  await tapAt(app, 0);
  await done(app);
  const options = await openSongOptions(app);
  await options.locator('[data-action="edit"]').click();
  await expect(songEditor(app)).toBeVisible();
  await app.page.keyboard.press('Escape');
  await app.settle();
  await expect(songEditor(app)).toBeHidden();
  await gone(app);
  await expect(marks(app, true)).toHaveCount(1);
});

test('another song picked in the list, or Edit song opened over it: the word being typed is not lost @smoke @desktop', async ({ app }) => {
  await open(app);
  const list = app.page.getByRole('button', { name: /^Rehab/ }).first();
  await take(app);
  await half(app, 0, 'soft');
  const options = songPage(app).getByRole('button', { name: app.t('Options'), exact: true });
  test.skip(!(await options.isVisible()), 'one page at a time: nothing else to tap while the pencil is in hand');
  await options.click();
  await app.settle();
  await app.page.locator('[data-action="edit"]').click();
  await expect(songEditor(app)).toBeVisible();
  await app.page.keyboard.press('Escape');
  await app.settle();
  await expect(songEditor(app)).toBeHidden();
  // Back on the song, the pencil down, the word written.
  await gone(app);
  await expect(marks(app, true)).toHaveCount(1);
  // Beside the song only where there are two columns.
  if (await list.click({ trial: true, timeout: 1500 }).then(() => true, () => false)) {
    await take(app);
    await half(app, 1, 'loud');
    await list.click();
    await app.settle();
    await expect.poll(async () => JSON.stringify(await rows(app, 'song_band_pencil_marks'))).toContain('loud');
  }
});

test('the app killed with a word half typed: the word is back in its field, for whom it was begun @smoke @desktop', async ({ app }) => {
  await open(app);
  await take(app);
  await who(app, 'Only me').click();
  await half(app, 0, 'soft');
  // Closed by the phone: nothing of the page gets to run its goodbyes.
  await app.page.waitForTimeout(300);
  const kill = async () => {
    await app.page.evaluate(() => {
      const kept = Object.entries(localStorage);
      addEventListener('pagehide', () => { localStorage.clear(); for (const [k, v] of kept) localStorage.setItem(k, v); });
    });
    await app.page.reload();
    await app.settle();
    await openRepertoire(app);
    await openSong(app, 'Paper Boats');
    await take(app);
  };
  await kill();
  await expect(field(app)).toHaveValue('soft');
  await field(app).press('Enter');
  await expect(marks(app, false)).toHaveCount(1);
  await expect(marks(app, true)).toHaveCount(0);
  // Written: it is not asked about again.
  await kill();
  await expect(field(app)).toBeHidden();
});

test.describe('in German', () => {
  test.use({ lang: 'de' });
  test('the two choices are whole @smoke', async ({ app }) => {
    await open(app);
    await take(app);
    expect(await cutText(bar(app).getByRole('tablist', { name: app.t('Who sees it') }))).toEqual([]);
    await largeText(app, 1.5);
    expect(await cutText(bar(app).getByRole('tablist', { name: app.t('Who sees it') }))).toEqual([]);
  });
});
