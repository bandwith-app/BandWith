import { readFileSync } from 'node:fs';
import { test, expect } from '../fixtures';
import { caseShot } from '../support/practice';
import { drawnScore, openWithScores, SCORE_FILE } from '../support/scores';
import { big, member, state } from '../support/liveBand';
import { openEvent, SEED } from '../support/flows';
import { editOpenSong, openMoreTools, openRepertoire, openSong, openSongMenus, openSongOptions, pagePlay } from '../support/songs';

/**
 * Digital scores (320): each player's own part in the song, the sheet where
 * an admin gives the parts out, and the part in Live.
 */
test.describe('Digital scores: the song page', () => {
  test('@smoke a song opens on my part; the other parts and the full score are one tap away', async ({ app }, info) => {
    await openWithScores(app);
    await openRepertoire(app);
    await openSong(app, 'Night Ferry');
    const mine = await drawnScore(app, 'P1');
    await expect(mine.locator('[data-cell]')).toHaveCount(16);
    await caseShot(app, info.project.name, 'score-song');
    await app.check('song page, my part');

    // The part's own button is in the page's head, not in what scrolls.
    const partButton = (name: string) => app.page.getByRole('button', { name: app.t('Part: {name}. Change', { name }) }).filter({ visible: true });
    await partButton('Voice').click();
    await app.settle();
    await caseShot(app, info.project.name, 'score-song-parts');
    await app.page.getByRole('dialog', { name: app.t('Parts') }).getByRole('button', { name: /^Trumpet in B ?♭/ }).click();
    await drawnScore(app, 'P2');
    await partButton('Trumpet in B♭').click();
    await app.page.getByRole('dialog', { name: app.t('Parts') }).getByRole('button', { name: app.t('Full score') }).click();
    await drawnScore(app, '*full');
    await caseShot(app, info.project.name, 'score-song-full');
    await app.check('song page, full score');
  });

  test('@smoke transposed for the band, the notes move with the key', async ({ app }, info) => {
    await openWithScores(app);
    await openRepertoire(app);
    await openSong(app, 'Night Ferry');
    const mine = await drawnScore(app, 'P1');
    /** How far each of the first notes sits under the first one's staff place. */
    const notes = () => mine.locator('.vf-notehead').evaluateAll((all) => all.slice(0, 6).map((n) => Math.round(n.getBoundingClientRect().y - n.closest('svg')!.getBoundingClientRect().y)));
    const before = await notes();
    const editor = await editOpenSong(app);
    await openMoreTools(app);
    const up = editor.getByRole('button', { name: app.t('Transpose the band up') });
    await up.click();
    await up.click();
    await expect(app.page.getByText(app.t('Key, chords and score'))).toBeVisible();
    await caseShot(app, info.project.name, 'score-transpose');
    await editor.getByRole('button', { name: app.t('Save'), exact: true }).click();
    await expect.poll(async () => ((await app.readDb()).songs as { title: string; key: string }[]).find((x) => x.title === 'Night Ferry')).toMatchObject({ key: 'G' });
    await app.settle();
    await drawnScore(app, 'P1');
    await expect.poll(notes).not.toEqual(before);
    await caseShot(app, info.project.name, 'score-transposed');
  });

  test('halfway down the score, the part’s button is there with the menu', async ({ app }) => {
    await openWithScores(app);
    await openRepertoire(app);
    await openSong(app, 'Night Ferry');
    await drawnScore(app, 'P1');
    await app.page.getByRole('button', { name: app.t('Part: {name}. Change', { name: 'Voice' }) }).filter({ visible: true }).click();
    await app.page.getByRole('dialog', { name: app.t('Parts') }).getByRole('button', { name: app.t('Full score') }).click();
    const pane = await drawnScore(app, '*full');
    const button = app.page.getByRole('button', { name: app.t('Part: {name}. Change', { name: app.t('Full score') }) }).filter({ visible: true });
    const y = (await button.boundingBox())!.y;
    const body = app.page.locator('[data-song-body]').filter({ has: pane });
    await body.evaluate((el) => el.scrollTo(0, 400));
    expect(await body.evaluate((el) => el.scrollTop), 'the full score is longer than the page').toBeGreaterThan(100);
    await openSongMenus(app);
    await expect(button).toHaveCount(1);
    await expect(button).toBeInViewport({ ratio: 1 });
    await app.settle(); // the menu slides in
    // Where it was: opening the menu moves nothing.
    expect(Math.abs((await button.boundingBox())!.y - y)).toBeLessThanOrEqual(1);
    await button.click();
    await expect(app.page.getByRole('dialog', { name: app.t('Parts') })).toBeVisible();
  });

  test('@smoke an admin adds a score, checks who plays what and shares the parts', async ({ app }, info) => {
    await openWithScores(app);
    await openRepertoire(app);
    await openSong(app, 'Superstition');
    // A song's files are in Options → Files (Repertoire 2.0).
    const addScore = async () => {
      const options = await openSongOptions(app);
      await options.getByRole('button', { name: new RegExp(`^${app.t('Files')}`) }).click();
      await app.settle();
      return app.page.getByRole('button', { name: app.t('Add a digital score') }).filter({ visible: true });
    };
    const add = await addScore();
    await add.scrollIntoViewIfNeeded();
    await caseShot(app, info.project.name, 'score-song-file');
    await add.click();
    const sheet = app.page.getByRole('dialog').filter({ has: app.page.getByTestId('score-parts') });
    await expect(sheet).toBeVisible();
    await app.settle();
    await caseShot(app, info.project.name, 'score-add');
    await app.check('add a digital score');
    // Only a PDF: to where the song takes it.
    await sheet.getByRole('button', { name: app.t('Add a PDF') }).click();
    await expect(sheet).toBeHidden();
    await expect(app.page.getByText(app.t('PDF or photos · max 20 MB each'))).toBeInViewport();
    await app.page.getByRole('button', { name: app.t('Close the editor'), exact: true }).filter({ visible: true }).first().click();
    await app.settle();
    await (await addScore()).click();
    // A notation app's own file: what to do instead.
    await sheet.getByTestId('score-file').setInputFiles({ name: 'tune.mscz', mimeType: 'application/octet-stream', buffer: Buffer.from('PK\u0003\u0004 not a score') });
    await expect(sheet.getByRole('alert')).toContainText('MusicXML');
    await sheet.getByTestId('score-file').setInputFiles(SCORE_FILE);
    await expect(sheet.getByText(app.t('{n} parts found', { n: 6 }))).toBeVisible();
    // Filled in from each member's instrument; nobody plays the trumpet.
    await expect(sheet.getByRole('button', { name: /^Piano/ })).toContainText('Lena P.');
    await expect(sheet.getByRole('button', { name: /^Trumpet in B ?♭/ })).toContainText(app.t('Choose a player'));
    await sheet.getByRole('button', { name: /^Trumpet in B ?♭/ }).click();
    await app.settle();
    await caseShot(app, info.project.name, 'score-parts');
    await app.check('who plays what');
    await sheet.getByRole('button', { name: /^Lena P\./ }).click();
    await expect(sheet.getByRole('button', { name: /^Piano/ })).toContainText(app.t('Choose a player'));
    await sheet.getByRole('button', { name: app.t('Share the parts'), exact: true }).click();
    await expect(sheet).toBeHidden();
    await drawnScore(app, 'P1');
    await expect
      .poll(async () => ((await app.readDb()).song_score_players as { part_id: string; song_id: string }[]).filter((p) => !p.song_id.startsWith('ce')).map((p) => p.part_id).sort())
      .toEqual(['P1', 'P2', 'P3', 'P5', 'P6']);
  });
});

test.describe('Digital scores: playing on the page, and no signal', () => {
  // Practice (the reader) is gone: the song plays on its own page, on my part.
  test('@smoke the song plays on my part and follows it', async ({ app }, info) => {
    await openWithScores(app);
    await openRepertoire(app);
    await openSong(app, 'Night Ferry');
    const mine = await drawnScore(app, 'P1');
    await openSongMenus(app);
    await pagePlay(app).click();
    await expect(mine.locator('[data-cell][data-follow-now]')).toHaveCount(1, { timeout: 25_000 });
    await drawnScore(app, 'P1');
    await caseShot(app, info.project.name, 'score-practice');
    await app.check('song page playing, my part');
  });

  test('a score seen once opens with no signal', async ({ app }) => {
    await openWithScores(app);
    await openRepertoire(app);
    await openSong(app, 'Night Ferry');
    await drawnScore(app, 'P1');
    await app.page.context().unroute('**/e2e/assets/scores/*');
    await app.page.context().route('**/e2e/assets/scores/*', (r) => r.abort());
    await app.page.reload();
    await app.settle();
    await openRepertoire(app);
    await openSong(app, 'Night Ferry');
    await drawnScore(app, 'P1');
  });
});

test.describe('Digital scores: no signal, and the file is not here', () => {
  test('it says so at once, with no spinner, and opens by itself when the signal is back', async ({ app }, info) => {
    await openWithScores(app);
    // The song and its score are known; the file never came down.
    await app.page.context().unroute('**/e2e/assets/scores/*');
    await app.page.context().route('**/e2e/assets/scores/*', (r) => r.abort());
    await openRepertoire(app);
    await openSong(app, 'Night Ferry');
    const pane = app.page.getByTestId('score-pane').filter({ visible: true }).last();
    const notHere = pane.getByRole('alert').filter({ hasText: app.t('This score isn’t on this device yet. It opens as soon as you’re online.') });
    await expect(notHere).toBeVisible();
    await app.page.context().setOffline(true);
    await pane.getByRole('button', { name: app.t('Try again') }).click();
    await expect(notHere).toBeVisible();
    await expect(pane.getByRole('status')).toHaveCount(0);
    await caseShot(app, info.project.name, 'score-no-signal');
    await app.page.context().unroute('**/e2e/assets/scores/*');
    await app.page.context().route('**/e2e/assets/scores/*', (r) => r.fulfill({ body: readFileSync(SCORE_FILE), contentType: 'application/xml' }));
    await app.page.context().setOffline(false);
    await drawnScore(app, 'P1');
  });
});

test.describe('Digital scores: Live', () => {
  test('@smoke the bar being played lights on everyone’s own part, though the song has no chords', async ({ app }, info) => {
    test.slow();
    await openWithScores(app);
    await app.page.evaluate(() => localStorage.setItem('bw-live-v2', 'on'));
    await app.page.reload();
    await app.settle();
    await openEvent(app, SEED.gigToday);
    await app.button('Open Live', { exact: true }).first().click();
    await app.settle();
    const mine = await drawnScore(app, 'P1');
    await caseShot(app, info.project.name, 'score-live-stopped');
    await app.check('Live, my part');

    await big(app.page).click();
    await state(app.page, 'going');
    const lit = mine.locator('[data-cell][data-follow-now]');
    await expect(lit).toHaveAttribute('data-cell', '0:2', { timeout: 25_000 });
    await expect(lit).toHaveCount(1);
    // Held anywhere, the rest is its first bar.
    const rest = mine.locator('[data-cell="0:1"]');
    expect(await rest.evaluate((el) => {
      const b = el.getBoundingClientRect();
      return document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.closest('[data-cell]')?.getAttribute('data-cell');
    })).toBe('0:1');
    // The second of three bars of rest.
    await expect(lit.getByText('2/3', { exact: true })).toBeVisible();
    await caseShot(app, info.project.name, 'score-live-playing');
    await expect(lit).toHaveAttribute('data-cell', '0:4', { timeout: 10_000 });

    // "From B!": everyone is there.
    await mine.getByRole('button', { name: app.t('Take everyone to…') }).click();
    const to = app.page.getByRole('dialog', { name: app.t('Take everyone to') });
    await expect(to).toBeVisible();
    await app.settle();
    await caseShot(app, info.project.name, 'score-live-jump');
    await to.getByRole('button', { name: 'B', exact: true }).click();
    await expect(lit).toHaveAttribute('data-cell', /^1:[01]$/, { timeout: 5_000 });
    await mine.getByRole('button', { name: app.t('Take everyone to…') }).click();
    await to.getByLabel(app.t('Bar number')).fill('3');
    await to.getByRole('button', { name: app.t('Go to bar {n}', { n: 3 }) }).click();
    await expect(lit).toHaveAttribute('data-cell', /^0:[23]$/, { timeout: 5_000 });

    // A bandmate's phone: the same bar.
    const page = await member(app, SEED.gigToday);
    await state(page, 'following');
    const theirs = page.locator('[data-cell][data-follow-now]').filter({ visible: true }).first();
    await expect(theirs).toBeAttached({ timeout: 15_000 });
    await expect.poll(async () => (await theirs.getAttribute('data-cell')) === (await lit.getAttribute('data-cell')), { timeout: 15_000 }).toBe(true);
    await page.close();
  });
});
