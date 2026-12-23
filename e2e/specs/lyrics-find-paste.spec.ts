import { fileURLToPath } from 'node:url';
import type { TestInfo } from '@playwright/test';
import { test, expect, type App } from '../fixtures';
import { cutText, largeText } from '../support/largeText';
import { openRepertoire, openSong, songPage } from '../support/songs';

/**
 * Lyrics in two taps (owner, 12-22): Find lyrics opens a web search with the
 * song in it, Paste lyrics brings back what was copied, cleaned and split,
 * with a preview. Made-up words only; nothing leaves the test for the web.
 */
const SHOTS = fileURLToPath(new URL('../.results/shots/', import.meta.url));
async function shot(app: App, info: TestInfo, name: string) {
  await app.settle();
  await app.page.screenshot({ path: `${SHOTS}${name}-${info.project.name}.png` });
}

const COPIED = [
  '12 Contributors',
  'Harbor lanterns on the water',
  'Counting every passing train',
  '',
  'Hold the light, hold the light',
  'Till the morning comes again',
  'You might also like',
  '',
  'Silver ferries for my daughter',
  'Folding letters in the rain',
  '',
  'Hold the light, hold the light',
  'Till the morning comes again34Embed',
].join('\n');

/** The clipboard as this browser gives it (or refuses it), and the search page the app opens. */
async function stub(app: App, clipboard: string | null) {
  await app.page.evaluate((text) => {
    const w = window as unknown as { __opened: string[] };
    w.__opened = [];
    window.open = ((url: string) => (w.__opened.push(String(url)), {})) as unknown as typeof window.open; // null would send the app itself to the link
    Object.defineProperty(navigator, 'clipboard', {
      value: { readText: async () => { if (text === null) throw new Error('NotAllowedError'); return text; }, writeText: async () => {} },
      configurable: true,
    });
  }, clipboard);
}
const opened = (app: App) => app.page.evaluate(() => (window as unknown as { __opened: string[] }).__opened);
const editor = (app: App) => app.page.getByTestId('song-editor').filter({ visible: true });

/** Nothing cut or pushed off the side. */
async function fits(app: App) {
  expect(await app.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
}

async function openEditor(app: App, title = 'Paper Boats') {
  await openRepertoire(app);
  await openSong(app, title);
  await songPage(app).getByRole('button', { name: app.t('Editor'), exact: true }).click();
  await app.settle();
  await expect(editor(app)).toBeVisible();
  await editor(app).getByRole('group', { name: app.t('Editor mode') }).getByRole('button', { name: app.t('Easy'), exact: true }).click();
  await editor(app).getByRole('button', { name: app.t('Edit the words'), exact: true }).click();
}

test.describe('Find and paste lyrics', () => {
  test('@smoke the editor: search, paste, preview, use, undo', async ({ app }, info) => {
    await openEditor(app);
    await stub(app, COPIED);
    const ed = editor(app);
    const words = ed.getByRole('textbox', { name: app.t('Lyrics'), exact: true });
    const before = await words.inputValue();

    const find = ed.getByRole('button', { name: app.t('Find lyrics'), exact: true });
    await find.scrollIntoViewIfNeeded();
    await shot(app, info, 'lyrics-tools');
    await fits(app);
    await find.click();
    await expect.poll(() => opened(app)).toHaveLength(1);
    expect(new URL((await opened(app))[0]).searchParams.get('q')).toMatch(/^Paper Boats .*lyrics$/);

    await ed.getByRole('button', { name: app.t('Paste lyrics'), exact: true }).click();
    const sheet = app.page.getByRole('dialog', { name: app.t('Paste lyrics') });
    await expect(sheet.getByText('Harbor lanterns on the water')).toBeVisible();
    await expect(sheet.locator('[data-left-out]')).toContainText('12 Contributors · You might also like · 34Embed');
    // The song has words already: the sheet says they are replaced, and nothing changed yet.
    await expect(sheet.getByText(app.t('These lyrics replace the ones the song has now.'))).toBeVisible();
    await shot(app, info, 'lyrics-preview');
    await fits(app);
    const use = sheet.getByRole('button', { name: app.t('Use these lyrics'), exact: true });
    await use.scrollIntoViewIfNeeded();
    await expect(use).toBeInViewport({ ratio: 0.99 });
    await use.click();
    await expect(words).toHaveValue(/^# Verse 1\nHarbor lanterns[\s\S]*# Chorus\nHold the light[\s\S]*# Verse 2\nSilver[\s\S]*# Chorus\nHold the light[^\n]*\nTill the morning comes again$/);
    await shot(app, info, 'lyrics-in');

    await app.page.locator('[data-lyrics-undo]').filter({ visible: true }).getByRole('button', { name: app.t('Undo'), exact: true }).click();
    await expect(words).toHaveValue(before);
  });

  test('a clipboard the browser refuses: a box to paste into', async ({ app }, info) => {
    await openEditor(app);
    await stub(app, null);
    await editor(app).getByRole('button', { name: app.t('Paste lyrics'), exact: true }).click();
    const sheet = app.page.getByRole('dialog', { name: app.t('Paste lyrics') });
    await expect(sheet.getByRole('alert')).toContainText(app.t('Could not read the clipboard: paste into the box below.'));
    await sheet.getByRole('textbox', { name: app.t('Lyrics'), exact: true }).fill(COPIED);
    await shot(app, info, 'lyrics-box');
    await sheet.getByRole('button', { name: app.t('Preview'), exact: true }).click();
    await expect(sheet.getByText('Silver ferries for my daughter')).toBeVisible();
  });

  test('the phone closed the app while searching: the editor opens with the work', async ({ app }, info) => {
    await openEditor(app);
    await editor(app).getByLabel(app.t('Title'), { exact: true }).fill('Paper Boats (live)');
    await app.page.reload();
    await app.settle();
    await openRepertoire(app);
    await openSong(app, 'Paper Boats');
    await songPage(app).getByRole('button', { name: app.t('Editor'), exact: true }).click();
    await expect(editor(app).getByLabel(app.t('Title'), { exact: true })).toHaveValue('Paper Boats (live)');
    await expect(app.page.locator('[data-kept-edit]').filter({ visible: true })).toBeVisible();
    await shot(app, info, 'lyrics-kept');
    await fits(app);
    await app.page.locator('[data-kept-edit]').filter({ visible: true }).getByRole('button', { name: app.t('Discard'), exact: true }).click();
    await expect(editor(app).getByLabel(app.t('Title'), { exact: true })).toHaveValue('Paper Boats');
  });

  test('@smoke 200% text: every button and note whole, in the editor and in the preview', async ({ app }, info) => {
    await openEditor(app);
    await stub(app, COPIED);
    await largeText(app);
    expect(await cutText(editor(app).locator('[data-lyrics-tools]')), 'the buttons over the words').toEqual([]);
    await editor(app).getByRole('button', { name: app.t('Paste lyrics'), exact: true }).click();
    const sheet = app.page.getByRole('dialog', { name: app.t('Paste lyrics') });
    await expect(sheet.locator('[data-lyrics-preview]')).toBeVisible();
    await shot(app, info, 'lyrics-large');
    expect(await cutText(sheet), 'the preview').toEqual([]);
    await fits(app);
  });
});
