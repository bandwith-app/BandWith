import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test, expect, type App } from '../fixtures';
import { addLine, editorPart, openRepertoire, openSongOptions, openSuggest, songAction, songEditor, songPage, wordsBox } from '../support/songs';
import { back } from '../support/flows';

/**
 * Block 3, adding and copying songs (Dec 20 feedback, cases 43, 44, 305, 55,
 * 58, 59, 61, 65, 66). Each test ends on the "Dopo" drawing of its case and
 * saves e2e/.results/shots/<case>-<project>.png, on every device project.
 */

const SHOTS = fileURLToPath(new URL('../.results/shots/', import.meta.url));
const shot = async (app: App, name: string) => {
  await app.settle();
  mkdirSync(SHOTS, { recursive: true });
  await app.page.screenshot({ path: `${SHOTS}${name}-${test.info().project.name}.png` });
};

const dialog = (app: App, name: string) => app.page.getByRole('dialog', { name }).filter({ visible: true }).last();

// A made-up iReal Pro playlist (NY area): music shorter than 51 characters is not scrambled.
const MUSIC = '1r34LbKcu7{*AT44C^7 A-7 |D-7 G7 |C6 |x Z';
const field = (title: string, key: string, style: string, bpm: string) => [title, 'Doe Jane', '', style, key, '', MUSIC, `Jazz-${style}`, bpm, '1'].join('=');
const PLAYLIST = `irealb://${encodeURIComponent(
  [
    field('Harbor Lights', 'G', 'Ballad', '72'),
    field('Autumn in Queens', 'F', 'Medium Swing', '132'),
    field('Harbor Lights (live)', 'A', 'Swing', '160'),
    field('Night Train to Yonkers', 'Bb', 'Bossa Nova', '120'),
    'Hudson Book',
  ].join('==='),
)}`;

type DemoDb = { songs: Record<string, unknown>[] };
/** Lyrics saved by another admin: the demo's own data, with this page open (no reload). */
const otherAdminAdds = (app: App, title: string, line: string) =>
  app.page.evaluate(
    ([t, l]) => {
      const song = (globalThis as unknown as { __bwDemoDb: () => DemoDb }).__bwDemoDb().songs.find((s) => s.title === t)!;
      song.lyrics = `${song.lyrics}\n${l}`;
    },
    [title, line],
  );
/** What the demo's database has now. */
const lyricsNow = (app: App, title: string) =>
  app.page.evaluate((t) => (globalThis as unknown as { __bwDemoDb: () => DemoDb }).__bwDemoDb().songs.find((s) => s.title === t)!.lyrics as string, title);

/** Add song: the editor's own page, empty (Repertoire 2.0; the sheet with the three ways to start before). */
async function openAddSong(app: App, opened = false) {
  if (!opened) await openRepertoire(app);
  await app.page.getByRole('button', { name: new RegExp(`^${app.t('Add song')}`) }).filter({ visible: true }).first().click();
  await app.settle();
  return app.page.getByTestId('song-add-page');
}

/** Several songs at once, from iReal Pro: a row of Add song. */
async function irealList(app: App, search: string, opened = false) {
  const add = await openAddSong(app, opened);
  await add.getByRole('button', { name: new RegExp(`^${app.t('Several songs from iReal Pro')}`) }).click();
  await app.settle();
  const sheet = dialog(app, app.t('Several songs from iReal Pro'));
  await sheet.getByRole('textbox', { name: app.t('Search the forum') }).fill(search);
  await sheet.getByLabel(app.t('iReal Pro link')).fill(PLAYLIST);
  await app.settle();
  return sheet;
}

/** The editor's X: in its head on a phone and a tablet, in the side rail on the Duo, so it is looked for on the whole page. */
const closeEditor = (app: App) => app.page.getByRole('button', { name: app.t('Close the editor'), exact: true }).filter({ visible: true }).first().click();

test.describe('Adding songs (admin)', () => {
  test.use({ role: 'admin' });

  // "How do you start?" is gone: a title is enough from the first screen. Write it is the page itself, From a file
  // is Import (in Lyrics & chords), From iReal Pro is a row. The rest is one tap away, or in view on a big screen.
  test('@smoke 43: Add song asks only for a title; every way in is on the same page', async ({ app }) => {
    const add = await openAddSong(app);
    await expect(add.getByRole('textbox', { name: app.t('Title'), exact: true })).toBeFocused();
    await expect(add.getByText(app.t('Only the title is needed.'))).toBeVisible();
    await expect(add.getByRole('button', { name: new RegExp(`^${app.t('Several songs from iReal Pro')}`) })).toHaveCount(1);
    const more = add.locator('button[data-more]');
    if (await more.count()) await expect(add.getByRole('group', { name: app.t('Status') })).toHaveCount(0);
    else await expect(add.getByRole('group', { name: app.t('Status') })).toBeVisible();
    await app.check('Add song: the title is enough');
    await shot(app, '43');
    await add.locator('[data-editor-tabs] [data-tab="words"]').click();
    await expect(add.getByRole('button', { name: app.t('Import', { context: 'verb' }), exact: true })).toBeVisible();
  });

  test('@smoke 44: several songs of a playlist, the ones named like the search ticked, imported together', async ({ app }) => {
    await openRepertoire(app);
    const before = await app.page.getByTestId('rep-song-row').filter({ visible: true }).count();
    const sheet = await irealList(app, 'Harbor Lights', true);
    await expect(sheet.getByRole('checkbox', { name: /^Harbor Lights Doe/ })).toHaveAttribute('aria-checked', 'true');
    await expect(sheet.getByRole('checkbox', { name: /^Harbor Lights \(live\)/ })).toHaveAttribute('aria-checked', 'true');
    await expect(sheet.getByRole('checkbox', { name: /^Autumn in Queens/ })).toHaveAttribute('aria-checked', 'false');
    await expect(sheet.getByText(/right-click|Copy Link/i)).toHaveCount(0);
    await app.check('iReal Pro playlist, two ticked');
    await shot(app, '44');
    await sheet.getByRole('button', { name: app.t('Import {count} songs', { count: 2 }) }).click();
    await app.settle();
    await expect(app.page.getByTestId('rep-song-row').filter({ visible: true })).toHaveCount(before + 2);
  });

  test('@smoke 305: a playlist opens whole, never "No songs match"', async ({ app }) => {
    const sheet = await irealList(app, 'Ferry Lights');
    await expect(sheet.locator('[data-no-match]').getByRole('heading')).toHaveCount(0);
    for (const t of ['Harbor Lights', 'Autumn in Queens', 'Night Train to Yonkers']) await expect(sheet.getByRole('checkbox', { name: new RegExp(`^${t}`) }).first()).toBeVisible();
    await app.check('iReal Pro playlist, whole');
    await shot(app, '305');
  });

  test('@smoke 55: copy a song to my other bands where I am admin', async ({ app }) => {
    const B = (n: number) => `00000000-0000-4000-8000-00000000b55${n}`;
    await app.editDb((db, { me }) => {
      const now = new Date().toISOString();
      const names = ['Night Owls', 'Brooklyn Brass', 'Hudson Trio', 'Sunday Jam'];
      names.forEach((name, i) => {
        db.bands.push({ id: B(i), name, slug: name.toLowerCase().replace(/ /g, '-'), created_by: me, created_at: now, updated_at: now, plan: 'unlimited' });
        db.band_members.push({ id: `${B(i)}-m`, band_id: B(i), user_id: me, role: i === 3 ? 'member' : 'admin', is_active: true, joined_at: now, created_at: now });
      });
      const sup = db.songs.find((s) => s.title === 'Superstition')!;
      db.songs.push({ ...sup, id: `${B(2)}-song`, band_id: B(2) });
    });
    await openRepertoire(app);
    await songAction(app, 'Superstition', 'Copy to my bands');
    const sheet = dialog(app, app.t('Copy to my bands'));
    await expect(sheet.getByRole('checkbox', { name: /Hudson Trio/ })).toContainText(app.t('Already has this song'));
    await expect(sheet.getByRole('checkbox', { name: /Sunday Jam/ })).toHaveCount(0);
    await sheet.getByRole('checkbox', { name: /Night Owls/ }).click();
    await sheet.getByRole('checkbox', { name: /Brooklyn Brass/ }).click();
    await app.check('Copy to my bands');
    await shot(app, '55');
    await sheet.getByRole('button', { name: app.t('Copy to {count} bands', { count: 2 }) }).click();
    await app.settle();
    const db = await app.readDb();
    for (const b of [B(0), B(1)]) expect(db.songs.filter((s) => s.band_id === b && s.title === 'Superstition')).toHaveLength(1);
  });

  test('@smoke 59: a suggested new song opens its lyrics, chart and recording before Accept', async ({ app }) => {
    await app.editDb((db) => {
      const harbor = db.songs.find((s) => s.title === 'Harbor Lights')!;
      const lantern = db.songs.find((s) => s.title === 'Lantern Street')!;
      Object.assign(lantern, { lyrics: harbor.lyrics, chord_chart: harbor.chord_chart, audio_url: 'https://example.com/lantern-street.mp3', duration_seconds: 178 });
    });
    await openRepertoire(app);
    await app.page.getByRole('button', { name: new RegExp(`^${app.t('Suggestions')}`) }).filter({ visible: true }).first().click();
    await app.settle();
    const view = app.page.getByRole('dialog', { name: app.t('Suggestions') });
    await view.getByRole('button', { name: /Lantern Street/ }).first().click();
    await app.settle();
    await expect(view.getByRole('button', { name: new RegExp(`^${app.t('Lyrics')}.*${app.t('Open')}`) })).toBeVisible();
    await expect(view.getByRole('button', { name: new RegExp(`^${app.t('Recording')}.*2:58`) })).toBeVisible();
    await app.check('new song suggestion, files to open');
    await shot(app, '59');
  });

  test('@smoke 61: Accept with changes asks before my edits go; a failed read says so', async ({ app }) => {
    await openRepertoire(app);
    await app.page.getByRole('button', { name: new RegExp(`^${app.t('Suggestions')}`) }).filter({ visible: true }).first().click();
    await app.settle();
    const view = app.page.getByRole('dialog', { name: app.t('Suggestions') });
    await view.getByRole('button', { name: /Paper Boats/ }).first().click();
    await view.getByRole('button', { name: app.t('Accept with changes'), exact: true }).click();
    // The song's own editor, on what was suggested, with Accept where Save is.
    const editor = view.getByTestId('song-editor');
    await expect(editor.getByRole('button', { name: app.t('Accept with these changes'), exact: true })).toBeVisible();
    await addLine(app, editor, 'One more line from the admin');
    const box = wordsBox(editor, app);
    const leave = () => closeEditor(app);
    await leave();
    await expect(app.page.getByText(app.t('Keep your edits?'))).toBeVisible();
    await app.check('Keep your edits?');
    await shot(app, '61');
    await app.page.getByRole('button', { name: app.t('Keep'), exact: true }).click();
    await expect(box).toHaveValue(/One more line from the admin/);

    // The list read fails: it says so, with Try again, never "Nothing to review".
    await app.page.evaluate(() => ((window as unknown as { __bwDemoReads?: Record<string, string> }).__bwDemoReads = { song_suggestions: 'fail' }));
    await leave();
    await app.page.getByRole('button', { name: app.t('Discard'), exact: true }).click();
    await app.settle();
    // Discarded: back on the suggestion, still to answer.
    await expect(view.getByRole('button', { name: app.t('Accept'), exact: true })).toBeVisible();
    await back(app);
    await app.settle();
    await back(app);
    await app.settle();
    await app.page.getByRole('button', { name: new RegExp(`^${app.t('Suggestions')}`) }).filter({ visible: true }).first().click();
    await expect(app.page.getByText(app.t('Couldn’t load the suggestions'))).toBeVisible();
    await expect(app.page.getByRole('button', { name: app.t('Try again'), exact: true }).filter({ visible: true }).first()).toBeVisible();
    await expect(app.page.getByText(/^Nothing to review/)).toHaveCount(0);
    await shot(app, '61-failed');
  });

  // Audit of #725, M5: Accept used to replace the lyrics another admin had just saved, without a word.
  test('@smoke 725-M5: the lyrics changed while I was reading the suggestion: both versions, I choose', async ({ app }) => {
    await openRepertoire(app);
    await app.page.getByRole('button', { name: new RegExp(`^${app.t('Suggestions')}`) }).filter({ visible: true }).first().click();
    await app.settle();
    const view = app.page.getByRole('dialog', { name: app.t('Suggestions') });
    await view.getByRole('button', { name: /Paper Boats/ }).first().click();
    await app.settle();
    const NEWER = 'A line the other admin just wrote';
    await otherAdminAdds(app, 'Paper Boats', NEWER);
    await view.getByRole('button', { name: app.t('Accept'), exact: true }).click();
    const sheet = dialog(app, app.t('The song changed meanwhile'));
    await expect(sheet.getByText(new RegExp(NEWER))).toBeVisible();
    await app.check('the song changed meanwhile: two versions');
    await shot(app, '725-m5');
    expect(await lyricsNow(app, 'Paper Boats')).toContain(NEWER);
    await sheet.getByRole('button', { name: app.t('Keep the song as it is now') }).click();
    await expect(view.getByRole('button', { name: app.t('Accept'), exact: true })).toBeVisible();
    expect(await lyricsNow(app, 'Paper Boats')).toContain(NEWER);
    // Compared, the suggestion chosen: it goes in now.
    await view.getByRole('button', { name: app.t('Accept'), exact: true }).click();
    await app.settle();
    expect(await lyricsNow(app, 'Paper Boats')).not.toContain(NEWER);
  });

  test('@smoke 65: a song list import that failed keeps the preview, with Try again', async ({ app }) => {
    await openRepertoire(app);
    await app.page.evaluate(() => ((window as unknown as { __bwDemoWrites?: Record<string, string> }).__bwDemoWrites = { songs: 'fail' }));
    await app.page.getByRole('button', { name: app.t('Options'), exact: true }).filter({ visible: true }).first().click();
    const chooser = app.page.waitForEvent('filechooser');
    await app.page.getByRole('dialog', { name: app.t('Options') }).filter({ visible: true }).getByRole('button', { name: app.t('Import song list') }).click();
    const list = ['Hudson Nights', 'Brooklyn Rain', 'Route 9 Diner'].join('\n');
    await (await chooser).setFiles({ name: 'setlist.txt', mimeType: 'text/plain', buffer: Buffer.from(list, 'utf-8') });
    await app.settle();
    const preview = dialog(app, app.t('Import song list'));
    await preview.getByRole('checkbox', { name: /Route 9 Diner/ }).click();
    await preview.getByRole('button', { name: app.t('Add {count} songs', { count: 2 }) }).click();
    await expect(preview.getByRole('alert')).toContainText(app.t('Couldn’t import'));
    await expect(preview.getByRole('checkbox', { name: /Route 9 Diner/ })).toHaveAttribute('aria-checked', 'false');
    await app.check('song list import failed');
    await shot(app, '65');
    await app.page.evaluate(() => ((window as unknown as { __bwDemoWrites?: Record<string, string> }).__bwDemoWrites = {}));
    await preview.getByRole('alert').getByRole('button', { name: app.t('Try again') }).click();
    await app.settle();
    await expect(app.page.getByTestId('rep-song-row').filter({ hasText: 'Hudson Nights', visible: true })).toHaveCount(1);
  });

  test('@smoke 66: a chart from another app, the songs did not load: a real Try again', async ({ app }) => {
    await app.page.evaluate(() => ((window as unknown as { __bwDemoReads?: Record<string, string> }).__bwDemoReads = { songs: 'fail' }));
    await app.page.evaluate(() =>
      (window as unknown as { __bwReceiveChart?: (c: unknown) => void }).__bwReceiveChart?.({
        v: 1, source: 'musicxml', title: 'Coney Island Baby', key: 'C', sections: [{ label: 'A', bars: [{ chords: ['C'] }, { chords: ['G7'] }] }],
      }),
    );
    const sheet = dialog(app, app.t('Attach the chord chart'));
    await expect(sheet.getByRole('alert')).toContainText(app.t('Couldn’t load your songs'));
    await expect(sheet.getByText(app.t('No songs in the repertoire yet.'))).toHaveCount(0);
    await app.check('received chart, songs did not load');
    await shot(app, '66');
    await app.page.evaluate(() => ((window as unknown as { __bwDemoReads?: Record<string, string> }).__bwDemoReads = {}));
    await sheet.getByRole('button', { name: app.t('Try again') }).click();
    await expect(sheet.getByRole('button', { name: /Superstition/ })).toBeVisible();
  });
});

test.describe('Suggesting a change (member)', () => {
  test.use({ role: 'member' });

  const leave = async (app: App) => {
    await closeEditor(app);
    await app.settle();
    await expect(songEditor(app)).toHaveCount(0);
  };

  test('@smoke 58: the song’s own editor; closed, the draft is kept; sent, everything goes together and the song stays', async ({ app }) => {
    await openRepertoire(app);
    const editor = await openSuggest(app, 'Paper Boats');
    const send = editor.getByRole('button', { name: new RegExp(`^${app.t('Send to the admins')}$`) });
    await expect(send).toHaveAttribute('aria-disabled', 'true');
    // Never used on this device: Details, as "Edit song".
    await expect(editor).toHaveAttribute('data-editor', 'details');
    await editorPart(app, 'words');
    // As the song reads: nobody sees brackets.
    expect(await wordsBox(editor, app).inputValue()).not.toMatch(/\[[A-G]/);
    const before = (await app.readDb()).songs.find((s) => s.title === 'Paper Boats')!.lyrics;
    await addLine(app, editor, 'Every horn a bit louder');
    await editorPart(app, 'details');
    await editor.getByRole('textbox', { name: new RegExp(app.t('Note for the whole band')) }).fill('We end on the chorus twice');
    await app.check('Suggest a change: Details');
    await shot(app, '58');
    await leave(app);
    await expect(app.page.getByText(app.t('Draft kept. Not sent yet.')).filter({ visible: true }).first()).toBeVisible();
    await expect(songPage(app)).toBeVisible();

    await openSongOptions(app).then((o) => o.getByRole('button', { name: new RegExp(`^${app.t('Suggest a change')}`) }).click());
    await app.settle();
    await expect(editor.getByText(app.t('Your draft is back. Not sent yet.'))).toBeVisible();
    // On the part used last, which has some of it (the note); the words are in theirs.
    await expect(editor).toHaveAttribute('data-editor', 'details');
    await expect(editor.getByRole('textbox', { name: new RegExp(app.t('Note for the whole band')) })).toHaveValue('We end on the chorus twice');
    await editorPart(app, 'words');
    await expect(wordsBox(editor, app)).toHaveValue(/Every horn a bit louder/);
    await app.check('Suggest a change: the draft is back');
    await send.click();
    await expect(app.page.getByText(app.t('Sent. The band’s song changes when the admins accept it.')).filter({ visible: true }).first()).toBeVisible();
    await expect(songEditor(app)).toHaveCount(0);
    const db = await app.readDb();
    const mine = db.song_suggestions.filter((x) => x.song_title === 'Paper Boats' && JSON.stringify(x.proposed).match(/Every horn a bit louder|We end on the chorus twice/));
    expect(mine.map((x) => x.kind).sort()).toEqual(['lyrics', 'note']);
    expect(db.songs.find((s) => s.title === 'Paper Boats')!.lyrics).toBe(before);
  });

  // Audit of #725, M4: the draft was gone without a word when the song had changed since.
  test('@smoke 725-M4: the song changed since my draft: the draft is back, and it says what sending it does', async ({ app }) => {
    await openRepertoire(app);
    const editor = await openSuggest(app, 'Paper Boats');
    await editorPart(app, 'words');
    await addLine(app, editor, 'Every horn a bit louder');
    await leave(app);
    await app.editDb((db) => {
      const song = db.songs.find((s) => s.title === 'Paper Boats')!;
      song.lyrics = `${song.lyrics}\nA line the admin just wrote`;
    });
    await openRepertoire(app);
    await openSuggest(app, 'Paper Boats');
    await expect(wordsBox(editor, app)).toHaveValue(/Every horn a bit louder/);
    await expect(editor.getByText(app.t('Your draft is back. The band changed the song since: sent like this, your version takes the place of the new one.'))).toBeVisible();
    await app.check('Suggest a change: a draft older than the song');
    await shot(app, '725-m4');
    await editor.getByRole('button', { name: app.t('Discard'), exact: true }).click();
    await expect(wordsBox(editor, app)).toHaveValue(/A line the admin just wrote/);
  });
});
