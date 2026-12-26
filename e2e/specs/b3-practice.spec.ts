import { test, expect, type App } from '../fixtures';
import { caseShot, closeSheet, inMenus, leaveSong, nearTheEnd, openMySetup, openSetlist, openToPractise, playButton, playing, practise, pressPlay, scorePicture, serveTrack, setlistOf, steadyClock, stubPlayer } from '../support/practice';
import { openLiveSteps, openRepertoire, openSong, openSongMenus, songPage, turnTo } from '../support/songs';
import { FOCUS, openWithFocusSongs, type SeedNote } from '../support/live';

/**
 * Block 3, Practice (12-20 feedback): each case's "Dopo" on every device project, with a screenshot saved
 * for the hub (e2e/.results/shots/<case>-<project>.png). In 2.0 a song is played on its own page: the
 * same promises, kept there (the reader that Practice opened is gone).
 */

type SongRow = Record<string, unknown> & { title: string };
const songOf = (db: Record<string, unknown>, title: string) => (db.songs as SongRow[]).find((s) => s.title === title)!;

const bar = (c: string) => ({ chords: [c] });

test.describe('@smoke block 3 Practice', () => {
  test('47 Stop goes back to the start and the song stays open, its player with it', async ({ app }, info) => {
    test.slow();
    await serveTrack(app);
    await steadyClock(app);
    const page = await practise(app, 'Ferry Lights');
    const transport = page.locator('[data-song-transport]');
    await expect(transport).toContainText(/0:0[1-9] \/ 0:\d\d/, { timeout: 20_000 });
    await inMenus(app, () => transport.getByRole('button', { name: app.t('Stop'), exact: true }).click({ timeout: 3_000 }));
    // Back at the start, Play ready, in the same place. (Nothing to close any more: the player is the page's.)
    await expect(playButton(app)).toHaveAttribute('data-play', 'stopped');
    await expect(playButton(app)).toBeVisible();
    await expect(page.locator('[data-song-body] [data-follow-now]')).toHaveCount(0);
    await expect(page.locator('[data-line]').filter({ hasText: /\w/ }).first()).toBeInViewport();
    await caseShot(app, info.project.name, '47');
    // From the start again, not from where it was.
    await pressPlay(app);
    await playing(app);
    await expect(transport).toContainText(/0:0\d \/ 0:\d\d/);
  });

  test('48 the count-in is a card at the bottom, over the song; bars, sound and vibration are chosen in My setup', async ({ app }, info) => {
    // A slow song: the card stays up long enough to be looked at (2 bars at 50 = 9.6 s).
    await app.editDb((db) => {
      songOf(db, 'Last Train to Bay Ridge').bpm = 50;
    });
    await openRepertoire(app);
    await openSong(app, 'Last Train to Bay Ridge');
    const page = songPage(app);
    const setup = await openMySetup(app);
    await setup.getByRole('tablist', { name: app.t('Count-in') }).getByRole('tab', { name: app.t('2 bars'), exact: true }).click();
    await expect(setup.getByRole('tab', { name: app.t('2 bars'), exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(setup.getByRole('switch', { name: app.t('Count-in sound') })).toBeChecked();
    await closeSheet(app);
    await pressPlay(app);
    const card = page.locator('[data-song-count]').filter({ visible: true });
    await expect(card).toBeVisible();
    // No black full screen over the song: its first words are still read, above the card.
    await expect(app.page.locator('.bw-countin')).toHaveCount(0);
    const first = page.locator('[data-line]').filter({ hasText: /\w/ }).first();
    await expect(first).toBeInViewport({ ratio: 1 });
    // The card counts: its number is there (empty only for the moment before the first beat).
    await expect(card.locator('[data-song-count-number]')).toHaveText(/^\d+$/);
    await caseShot(app, info.project.name, '48');
    // And it says how to stop: back to ready, nothing started.
    // (On the card; on the Duo as a laptop it is the wide button under it, where Play was. One either way.)
    await page.getByRole('button', { name: app.t('Stop the count-in'), exact: true }).filter({ visible: true }).click();
    await expect(card).toHaveCount(0);
    await expect(playButton(app)).toHaveAttribute('data-play', 'stopped');
  });

  test('68 an intro with its own tempo left out of the order: the count-in is at the song tempo', async ({ app }, info) => {
    await app.editDb((db) => {
      const s = songOf(db, 'Last Train to Bay Ridge');
      s.bpm = 52;
      s.chord_chart = {
        v: 1,
        source: 'ireal',
        title: 'Last Train to Bay Ridge',
        time: '4/4',
        sections: [
          { label: 'Intro = 40', bars: [bar('G'), bar('G')] },
          { label: 'Verse', bars: [bar('C'), bar('D'), bar('G'), bar('G')] },
        ],
      };
      // The band's order starts on the verse: the intro is skipped.
      s.arrangement = { v: 1, order: [{ at: 1, label: 'Verse' }] };
    });
    await openRepertoire(app);
    await openSong(app, 'Last Train to Bay Ridge');
    await pressPlay(app);
    const card = songPage(app).locator('[data-song-count]').filter({ visible: true });
    await expect(card).toContainText(app.t('Count-in · {bpm} BPM', { bpm: 52 }));
    await expect(card).not.toContainText(app.t('Count-in · {bpm} BPM', { bpm: 40 }));
    await caseShot(app, info.project.name, '68');
  });

  test('46 the score is a view like the others, with Play under it', async ({ app }, info) => {
    await serveTrack(app);
    await app.page.route('**/ferry-lights-score.png*', (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: scorePicture('Ferry Lights') }));
    await app.editDb((db) => {
      songOf(db, 'Ferry Lights').chart_url = 'https://files.example.com/ferry-lights-score.png';
    });
    await openRepertoire(app);
    await openSong(app, 'Ferry Lights');
    const page = songPage(app);
    await inMenus(app, (p) => p.getByRole('tablist', { name: app.t('Song view') }).getByRole('tab', { name: app.t('Score'), exact: true }).click({ timeout: 3_000 }));
    const view = page.getByTestId('score-view');
    await expect(view).toBeVisible();
    // The page itself shows, not a card with a button that opens it elsewhere.
    const sheet = view.getByRole('img', { name: app.t('Score · {title}', { title: 'Ferry Lights' }) });
    await expect(sheet).toBeVisible();
    await expect.poll(() => sheet.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await app.settle();
    await caseShot(app, info.project.name, '46');
    // It is played from here too, and stays the score.
    await pressPlay(app);
    await playing(app);
    await expect(view).toBeVisible();
  });

  test('51 an opened setlist: Play setlist for everyone, Edit apart for admins, durations on the rows', async ({ app }, info) => {
    await rooftopOfThree(app);
    const panel = await openSetlist(app, 'Rooftop set');
    // How long it is, large, and "3 songs" beside it; on the Duo as a laptop, "3 songs · 9 min" over the name.
    await expect(panel).toContainText(app.t('{count} songs', { count: 3 }), { ignoreCase: true });
    if (info.project.name !== 'duo-laptop') await expect(panel.getByTestId('setlist-display').getByRole('img')).toHaveAccessibleName(app.t('Total running time {duration}', { duration: '9 min' }));
    for (const [title, time] of [['Superstition', '4:05'], ['Ferry Lights', '0:32'], ['Valerie', '3:53']]) {
      // Its row: on the Duo as a laptop the first song is large on the Display too.
      await expect(panel.getByText(title, { exact: true }).filter({ visible: true }).last()).toBeVisible();
      await expect(panel).toContainText(time);
    }
    await expect(panel.getByRole('button', { name: app.t('Play setlist'), exact: true })).toBeVisible();
    await expect(panel.getByRole('button', { name: app.t('Edit'), exact: true })).toBeVisible();
    // Reading it changes nothing: no name field, no Save until Edit.
    await expect(panel.getByRole('button', { name: app.t('Save setlist') })).toHaveCount(0);
    await caseShot(app, info.project.name, '51');
    await panel.getByRole('button', { name: app.t('Edit'), exact: true }).click();
    await expect(panel.getByRole('button', { name: app.t('Save setlist') })).toBeVisible();
  });

  test('52 playing a setlist: where I am, next and previous by name, the next one starts by itself', async ({ app }, info) => {
    test.slow();
    await serveTrack(app);
    await steadyClock(app);
    // Superstition has nothing to play here; the other two have a recording.
    await setlistOf(app, 'Rooftop set', ['Superstition', 'Ferry Lights', 'Valerie'], (of) => {
      of('Valerie').audio_url = of('Ferry Lights').audio_url;
    });
    const panel = await openSetlist(app, 'Rooftop set');
    await panel.getByRole('button', { name: app.t('Play setlist'), exact: true }).click();
    const page = songPage(app);
    const on = async (n: number, title: string) => {
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(title, { timeout: 30_000 });
      await expect(page.locator('[data-set-place]').first()).toContainText(app.t('{n} of {total}', { n, total: 3 }));
    };
    await on(1, 'Superstition');
    // No words and no recording here: it says so, and goes on by itself. (Next tapped here as well would
    // go one song further.)
    await expect(page.locator('[data-song-soon="nothing"]').filter({ visible: true })).toContainText('Ferry Lights');
    await on(2, 'Ferry Lights');
    // What comes next, by name, where the way there is. (On a phone on its side the position takes that row while
    // the song plays: the name is the arrow's own.)
    await inMenus(app, () => expect(turnTo(app, 1).and(page.getByRole('button', { name: app.t('Go on to {title}', { title: 'Valerie' }) }))).toBeVisible({ timeout: 2_000 }));
    await caseShot(app, info.project.name, '52');
    // Ferry Lights' recording plays to its end: Valerie opens and starts by itself.
    await playing(app);
    await nearTheEnd(app);
    await on(3, 'Valerie');
    await playing(app);
    await inMenus(app, () => turnTo(app, -1).click({ timeout: 3_000 }));
    await on(2, 'Ferry Lights');
    await inMenus(app, () => turnTo(app, 1).click({ timeout: 3_000 }));
    await on(3, 'Valerie');
  });

  test('53 Who sings what: a color and a name for each singer, Add a voice', async ({ app }, info) => {
    await ferrySingers(app);
    await openRepertoire(app);
    await openSong(app, 'Ferry Lights');
    await songPage(app).getByRole('group', { name: app.t('Voice parts') }).getByRole('button', { name: app.t('Who sings what') }).click();
    const sheet = app.page.getByRole('dialog', { name: app.t('Who sings what') }).filter({ visible: true });
    await expect(sheet).toContainText(app.t('Each singer gets a color. Tap a name, then their lines.'));
    const singers = sheet.getByRole('group', { name: app.t('Singers') });
    await expect(singers.locator('button[data-singer-color]')).toHaveCount(3);
    await expect(singers).toContainText('Harmony above');
    await expect(sheet.getByRole('button', { name: app.t('Add a voice') })).toBeVisible();
    await caseShot(app, info.project.name, '53');
  });

  test('54 on the song page, each line says who sings it, with Everyone / My part', async ({ app }, info) => {
    await ferrySingers(app);
    await openRepertoire(app);
    await openSong(app, 'Ferry Lights');
    const page = songPage(app);
    const legend = page.getByRole('group', { name: app.t('Voice parts') });
    await expect(legend.getByRole('button', { name: app.t('My part') })).toHaveAttribute('aria-pressed', 'true');
    await expect(legend.getByRole('button', { name: app.t('Everyone') })).toBeVisible();
    const tags = page.locator('[data-line] [data-singer]');
    await expect(tags.filter({ hasText: 'Marta C.' }).first()).toBeVisible();
    await expect(tags.filter({ hasText: 'Sam O.' }).first()).toBeVisible();
    await tags.filter({ hasText: 'Marta C.' }).first().scrollIntoViewIfNeeded();
    await caseShot(app, info.project.name, '54');
  });

  test('49 a song with only a YouTube link: the video stays small and visible next to the lyrics', async ({ app }, info) => {
    await stubPlayer(app, 'https://www.youtube-nocookie.com/embed/**', 'YouTube');
    await app.editDb((db) => {
      Object.assign(songOf(db, 'Last Train to Bay Ridge'), { audio_url: null, spotify_id: null, youtube_url: 'https://youtu.be/Hx7kP2bQm9A' });
    });
    await openRepertoire(app);
    await openSong(app, 'Last Train to Bay Ridge');
    const page = songPage(app);
    await pressPlay(app);
    const video = page.locator(`[data-song-outside="youtube"] iframe[title="${app.t('Video · {title}', { title: 'Last Train to Bay Ridge' })}"]`);
    await expect(video).toBeVisible();
    await expect(video).toHaveAttribute('src', /^https:\/\/www\.youtube-nocookie\.com\/embed\/Hx7kP2bQm9A/);
    // Small: the lyrics are there under it, on every screen.
    const box = (await video.boundingBox())!;
    expect(box.height).toBeLessThanOrEqual(201);
    await expect(page.locator('[data-line]').filter({ hasText: /\w/ }).first()).toBeInViewport();
    // The song's title keeps its room.
    const title = page.getByRole('heading', { level: 1 });
    await expect(title).toBeVisible();
    expect((await title.boundingBox())?.width ?? 0).toBeGreaterThan(100);
    await caseShot(app, info.project.name, '49');
  });

  test('50 Spotify plays in its own player; a Dropbox share link plays like a file', async ({ app }, info) => {
    test.slow();
    await stubPlayer(app, 'https://open.spotify.com/embed/**', 'Spotify');
    await app.editDb((db) => {
      Object.assign(songOf(db, 'Last Train to Bay Ridge'), { audio_url: null, youtube_url: null, spotify_id: '4uLU6hMCjMI75M1A2tKUQC' });
    });
    await openRepertoire(app);
    await openSong(app, 'Last Train to Bay Ridge');
    await pressPlay(app);
    const sp = songPage(app).locator(`[data-song-outside="spotify"] iframe[title="${app.t('Spotify · {title}', { title: 'Last Train to Bay Ridge' })}"]`);
    await expect(sp).toBeVisible();
    await expect(sp).toHaveAttribute('src', /^https:\/\/open\.spotify\.com\/embed\/track\/4uLU6hMCjMI75M1A2tKUQC/);
    await caseShot(app, info.project.name, '50-spotify');

    // Dropbox: the share page ("dl=0") is read as the file itself ("dl=1").
    const asked: string[] = [];
    app.page.on('request', (req) => {
      if (new URL(req.url()).hostname === 'www.dropbox.com') asked.push(req.url());
    });
    await serveTrack(app, /www\.dropbox\.com\/s\/k3x9\/ferry-lights\.m4a\?dl=1$/);
    await app.editDb((db) => {
      songOf(db, 'Ferry Lights').audio_url = 'https://www.dropbox.com/s/k3x9/ferry-lights.m4a?dl=0';
    });
    await steadyClock(app);
    const page = await practise(app, 'Ferry Lights');
    await expect(page.locator('[data-song-error]')).toHaveCount(0);
    expect(asked.some((u) => u.endsWith('?dl=1'))).toBe(true);
    expect(asked.some((u) => u.endsWith('?dl=0'))).toBe(false);
    await caseShot(app, info.project.name, '50-dropbox');
  });

  test('67 a new recording: bar 1 is asked again for the new file', async ({ app }, info) => {
    await app.page.evaluate(() => localStorage.setItem('bw-live-v2', 'on'));
    await serveTrack(app, '**/new-take.mp3');
    // Bar 1 was set on the old file (the demo's tempo map is for it); the recording is replaced.
    await app.editDb((db) => {
      songOf(db, 'Ferry Lights').audio_url = 'sb://song-files/demo-fixtures/tempo/new-take.mp3';
    });
    await openRepertoire(app);
    await openLiveSteps(app, 'Ferry Lights');
    const again = app.page.getByRole('group', { name: app.t('Bar 1'), exact: true }).filter({ visible: true });
    await expect(again).toContainText('new-take.mp3');
    await expect(again).toContainText(app.t('Tap it again for this file'));
    await expect(app.page.locator('[data-tempo-map-row]').filter({ visible: true })).not.toContainText(app.t('Bar 1 at {time}', { time: '0:01.000' }));
    await again.scrollIntoViewIfNeeded();
    // Its words read on two lines at most, beside the button.
    const words = (await again.getByText(app.t('Tap it again for this file')).boundingBox())!;
    const button = (await again.getByRole('button', { name: app.t('Play and tap') }).boundingBox())!;
    expect(words.height, 'the words are not squeezed').toBeLessThanOrEqual(48);
    expect(words.x + words.width, 'the button never covers the words').toBeLessThanOrEqual(button.x + 1);
    await caseShot(app, info.project.name, '67');
    await again.getByRole('button', { name: app.t('Play and tap') }).click();
    await app.settle();
    await expect(app.page.getByRole('dialog', { name: new RegExp(app.t('Tempo changes')) }).filter({ visible: true })).toBeVisible();
  });

  test('57 To practice offline: the copy on this phone opens; a slow network shows it loading', async ({ app, context }, info) => {
    test.slow();
    await openWithFocusSongs(app, undefined, PRACTISE_NOTES);
    // Repertoire opened once: its songs are kept on this phone.
    await openRepertoire(app);
    await app.editDb(() => {});
    const song = FOCUS[1];
    const page = songPage(app);
    const words = page.locator('[data-line]').filter({ hasText: /\w/ }).first();

    // Slow: a tap is answered at once, with the song's page or with one that says it is loading; then the song.
    await app.page.evaluate(() => ((window as unknown as { __bwDemoReads?: Record<string, string> }).__bwDemoReads = { songs: 'slow' }));
    await openToPractise(app, song);
    await expect(page.or(app.page.getByRole('status').filter({ hasText: app.t('Loading…'), visible: true })).first()).toBeVisible();
    await expect(words).toBeVisible({ timeout: 10_000 });
    await leaveSong(app);
    await app.page.evaluate(() => delete (window as unknown as { __bwDemoReads?: unknown }).__bwDemoReads);

    // No network: the song's own page, whole. (Its "Offline copy" label is gone with the reader: the app
    // says once, at the top, that there is no signal, and the page is the one the phone always opens.)
    await context.setOffline(true);
    await openToPractise(app, song);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(song);
    await expect(words).toBeVisible();
    // Ready to play: Harbor Lights has no recording, it counts in at its BPM.
    await openSongMenus(app);
    await caseShot(app, info.project.name, '57');
    await pressPlay(app);
    await expect(page.locator('[data-song-count]').filter({ visible: true })).toContainText(app.t('Count-in · {bpm} BPM', { bpm: 88 }));
    await context.setOffline(false);
  });
});

/** The demo's Rooftop set cut to the three songs of the drawing. */
const rooftopOfThree = (app: App) => setlistOf(app, 'Rooftop set', ['Superstition', 'Ferry Lights', 'Valerie']);

/** Ferry Lights with its singers: Leo (lead), Marta (harmony above), Sam (backing), lines given by name. */
async function ferrySingers(app: App) {
  await app.editDb((db, { me }) => {
    const people = db.profiles as { id: string; full_name: string }[];
    const who = (name: string) => people.find((x) => x.full_name.startsWith(name))!.id;
    const marta = who('Marta');
    const sam = who('Sam');
    songOf(db, 'Ferry Lights').vocal_parts = {
      lead: [me],
      singers: [
        { id: me, parts: ['lead'] },
        { id: marta, parts: [], label: 'Harmony above' },
        { id: sam, parts: [], label: 'Backing' },
      ],
      lines: { 'hold the rail and sing it home': marta, 'all the way back home': sam },
    };
  });
}


/** A note from last week's rehearsal on a song to practice, for me. */
const PRACTISE_NOTES: SeedNote[] = [{ id: '20000000-0000-4000-8000-000000000b01', song: FOCUS[1], preset: 'tempo', body: 'Tempo: 96', forMe: true, byOther: true, daysBefore: 7 }];
