import { test, expect, type App } from '../fixtures';
import { inMenus } from '../support/practice';
import { openRepertoire, openSong, openSongOptions, songEditor, songPage } from '../support/songs';

/** Rhythm in the bar (3.27) and phrases on the staff (3.28): written in the editor, read on the song. */
const editChart = async (app: App) => {
  await app.page.evaluate(() => {
    localStorage.setItem('bw-song-page-v2', 'on');
    localStorage.setItem('bw-song-menus', JSON.stringify({ opened: 2, songs: [] }));
  });
  await openRepertoire(app);
  await openSong(app, 'Harbor Lights');
  await (await openSongOptions(app)).getByRole('button', { name: new RegExp(`^${app.t('Edit song')}`) }).first().click();
  const editor = songEditor(app);
  await expect(editor).toBeVisible();
  await editor.locator('[data-editor-tabs] [data-tab="chart"]').click();
  await editor.locator('[role="button"][data-cell="0:0"]').click();
  return editor;
};
const onScreen = (app: App) => app.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test('@smoke a rhythm is built over the bar’s chord, and a tapped figure changes', async ({ app }) => {
  const editor = await editChart(app);
  await editor.locator('[data-rhythm-open]').click();
  const box = editor.locator('[data-rhythmbox]');
  const key = (name: string) => box.getByRole('button', { name: app.t(name), exact: true });
  const written = box.locator('[data-rhythm-edit] svg');
  await key('Eighth').click();
  await key('Quarter').click();
  await expect(written).toHaveAttribute('data-rhythm', '8 4');
  await key('Tie to the next').click();
  await expect(written).toHaveAttribute('data-rhythm', '8 4~');
  await box.locator('[data-rhythm-edit] [data-hit="0"] rect').click();
  await key('Half').click();
  await expect(written).toHaveAttribute('data-rhythm', '2 4~');
  await expect(editor.locator('[role="button"][data-cell="0:0"] svg[data-rhythm="2 4~"]')).toBeVisible();
  expect(await onScreen(app)).toBeLessThanOrEqual(0);
  await app.check('rhythm in the bar');
  await box.getByRole('button', { name: app.t('Clear'), exact: true }).click();
  await expect(written).toHaveCount(0);
});

test('@smoke @desktop a phrase is written on the staff, saved, and read under its bars until it is hidden', async ({ app, profileId }) => {
  const editor = await editChart(app);
  await editor.locator('[data-bars-pad]').getByRole('button', { name: app.t('Phrase'), exact: true }).click();
  const box = editor.locator('[data-phrasebox]');
  await expect(box.locator('[data-staff="ready"]')).toBeVisible();
  const staff = box.locator('[data-sheet]');
  if (await box.locator('[data-piano]').count()) {
    for (const name of ['C4', 'E4', 'G4']) await box.locator('[data-piano]').getByRole('button', { name, exact: true }).click();
  } else {
    await staff.focus();
    for (const k of 'ceg') await app.page.keyboard.press(k);
  }
  // The engraver draws the rests that fill the bars as heads too: a quarter is a head with a stem.
  await expect(box.locator('[data-staff="ready"] .vf-stavenote:has(.vf-stem) .vf-notehead')).toHaveCount(3);
  await expect(box.locator('[data-staff="ready"] .vf-stavenote')).toHaveCount(5);
  // At 360 the staff stays inside the screen and every key can be reached (7.6).
  if (profileId === 'phone-portrait') {
    const size = app.page.viewportSize()!;
    await app.page.setViewportSize({ width: 360, height: 780 });
    expect(await onScreen(app)).toBeLessThanOrEqual(0);
    for (const b of await box.locator('[data-phrasebox] > div button[aria-pressed], [role="group"] button[aria-label]').all()) {
      const r = await b.boundingBox();
      if (r) expect(r.x + r.width).toBeLessThanOrEqual(360);
    }
    await app.page.setViewportSize(size);
  }
  await app.check('phrase on the staff');
  await editor.getByRole('button', { name: app.t('Save'), exact: true }).click();
  await expect(editor).toHaveCount(0);
  // Saved, the song's page is there again.
  await expect(songPage(app)).toBeVisible();
  const strip = app.page.locator('[data-phrase]');
  await inMenus(app, (p) => p.getByRole('tab', { name: app.t('Chart'), exact: true }).click({ timeout: 3_000 }));
  await expect(strip.first()).toBeVisible();
  await expect(strip.first().locator('[data-staff="ready"] .vf-stavenote:has(.vf-stem)')).toHaveCount(3);
});

test('@smoke the phrase’s tools never push Done or the bar off a short phone', async ({ app, profileId }) => {
  test.skip(profileId !== 'phone-portrait', 'the sizes are set here');
  const editor = await editChart(app);
  await editor.locator('[data-bars-pad]').getByRole('button', { name: app.t('Phrase'), exact: true }).click();
  await expect(editor.locator('[data-phrasebox]')).toBeVisible();
  for (const height of [740, 640, 560]) {
    await app.page.setViewportSize({ width: 360, height });
    // As in a longer language: the switch on two lines.
    await editor.locator('[data-bars-pad] [role="group"]').first().evaluate((e) => { (e as HTMLElement).style.minHeight = '92px'; });
    await expect.poll(() => editor.evaluate((e) => {
      const done = [...e.querySelectorAll('[data-bars-pad] button')].pop()!.getBoundingClientRect();
      const body = e.querySelector('[data-editor-body]')!.getBoundingClientRect();
      return done.bottom <= window.innerHeight && done.top >= body.bottom && body.height >= 80;
    })).toBe(true);
  }
});

test('@smoke @desktop a sign stands over its word, and the line keeps still, with Reduce Motion too', async ({ app }) => {
  await app.page.emulateMedia({ reducedMotion: 'reduce' });
  await app.page.evaluate(() => localStorage.setItem('bw-song-page-v2', 'on'));
  await openRepertoire(app);
  await openSong(app, 'Harbor Lights');
  const cue = app.page.locator('[data-song-over="words"] [data-cue]').first();
  await expect(cue).toBeVisible();
  // With Reduce Motion the line was measured before it had moved: another height at every frame, and the sign on the word.
  const seen = await app.page.evaluate(async () => {
    const over = document.querySelector('[data-song-over="words"]')!;
    const line = [...over.parentElement!.querySelectorAll<HTMLElement>('[data-line]')].find((l) => /sing it clear/.test(l.textContent ?? ''))!;
    await document.fonts.ready;
    const next = () => new Promise(requestAnimationFrame);
    for (let i = 0; i < 20; i++) await next();
    const styles = new Set<string>();
    for (let i = 0; i < 20; i++) { styles.add(`${line.getAttribute('style')} ${line.offsetHeight}`); await next(); }
    const walk = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
    let top = 0;
    while (walk.nextNode()) if (/clear/.test(walk.currentNode.textContent ?? '')) { const r = document.createRange(); r.selectNodeContents(walk.currentNode); top = Math.max(...[...r.getClientRects()].map((x) => x.top)); }
    return { styles: styles.size, gap: top - over.querySelector('[data-cue]')!.getBoundingClientRect().bottom };
  });
  expect(seen.styles).toBe(1);
  expect(seen.gap).toBeGreaterThan(-4);
  expect(seen.gap).toBeLessThan(8);
});
