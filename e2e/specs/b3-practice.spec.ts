import { test, expect, type App } from '../fixtures';
import { caseShot, practise, practiceReader, serveTrack, steadyClock, stubPlayer, scorePicture } from '../support/practice';
import { openLiveSteps, openRepertoire, openSong, songPage } from '../support/songs';
import { FOCUS, isLaptop, openWithFocusSongs, type SeedNote } from '../support/live';

/**
 * Block 3, Practice (12-20 feedback): each case's "Dopo" on every device
 * project, with a screenshot saved for the hub (e2e/.results/shots/<case>-<project>.png).
 */

type SongRow = Record<string, unknown> & { title: string };
const songOf = (db: Record<string, unknown>, title: string) => (db.songs as SongRow[]).find((s) => s.title === title)!;

const bar = (c: string) => ({ chords: [c] });

test.describe('@smoke block 3 Practice', () => {
  test('47 Stop goes back to 0:00 and the player stays; X closes it', async ({ app }, info) => {
    test.slow();
    await serveTrack(app);
    await steadyClock(app);
    const r = await practise(app, 'Ferry Lights');
    const player = r.getByRole('region', { name: app.t('Practice player') });
    await expect(player.getByRole('button', { name: app.t('Pause'), exact: true })).toBeVisible({ timeout: 20_000 });
    await player.getByRole('button', { name: app.t('Stop'), exact: true }).click();
    // Back at the start, the player still there, Play ready.
    await expect(player).toContainText(/0:00 \/ 0:\d\d/);
    await expect(player.getByRole('button', { name: app.t('Play'), exact: true })).toBeVisible();
    // The lyrics stay open: Stop is reached without closing them.
    await expect(r).toBeVisible();
    await caseShot(app, info.project.name, '47');
    await player.getByRole('button', { name: app.t('Close the player') }).click();
    await expect(player).toHaveCount(0);
  });

  test('48 the count-in is a strip at the top, the first line lit, bars and sound chosen there', async ({ app }, info) => {
    // A slow song: the strip stays up long enough to be looked at (2 bars at 50 = 9.6 s).
    await app.editDb((db) => {
      songOf(db, 'Last Train to Bay Ridge').bpm = 50;
    });
    const r = await practise(app, 'Last Train to Bay Ridge');
    await r.getByRole('button', { name: app.t('Play at {bpm} BPM, after a count-in', { bpm: 50 }) }).click();
    const strip = r.getByTestId('practice-countin');
    await expect(strip).toBeVisible();
    await strip.getByRole('button', { name: app.t('2 bars'), exact: true }).click();
    await expect(strip.getByRole('button', { name: app.t('2 bars'), exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(strip.getByRole('button', { name: app.t('Sound'), exact: true })).toHaveAttribute('aria-pressed', 'true');
    // No black full screen over the song; its first line is already lit.
    await expect(app.page.locator('.bw-countin')).toHaveCount(0);
    await expect(r.locator('[data-practice-first]')).toHaveCount(1);
    // The strip counts: its number is there (empty only for the moment before the first beat).
    await expect(strip.getByTestId('practice-countin-number')).not.toHaveText('');
    await caseShot(app, info.project.name, '48');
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
    const r = await practise(app, 'Last Train to Bay Ridge');
    await r.getByRole('button', { name: /^Play at/ }).first().click();
    const strip = r.getByTestId('practice-countin');
    await expect(strip).toBeVisible();
    await expect(strip).toContainText(app.t('Count-in · {bpm} BPM', { bpm: 52 }));
    await expect(strip).not.toContainText(app.t('Count-in · {bpm} BPM', { bpm: 40 }));
    await caseShot(app, info.project.name, '68');
  });

  test('46 the score is a view like the others in Practice', async ({ app }, info) => {
    await serveTrack(app);
    await app.page.route('**/ferry-lights-score.png*', (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: scorePicture('Ferry Lights') }));
    await app.editDb((db) => {
      songOf(db, 'Ferry Lights').chart_url = 'https://files.example.com/ferry-lights-score.png';
    });
    const r = await practise(app, 'Ferry Lights');
    const tab = r.getByRole('tab', { name: app.t('Score'), exact: true }).or(r.getByRole('button', { name: app.t('Score'), exact: true }));
    // On a small phone the views sit in the reader's controls.
    if (!(await tab.first().isVisible())) {
      const header = r.getByTestId('reader-header');
      await header.getByRole('button', { name: app.t('Show controls'), exact: true }).click();
    }
    await tab.first().click();
    const view = r.getByTestId('score-view');
    await expect(view).toBeVisible();
    // The page itself shows, not a card with a button that opens it elsewhere.
    const sheet = view.getByRole('img', { name: app.t('Score · {title}', { title: 'Ferry Lights' }) });
    await expect(sheet).toBeVisible();
    await expect.poll(() => sheet.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await app.settle();
    await caseShot(app, info.project.name, '46');
  });

  test('51 an opened setlist: Practice setlist for everyone, Edit apart for admins, durations on the rows', async ({ app }, info) => {
    await rooftopOfThree(app);
    const panel = await openRooftop(app);
    // "3 songs · 9 min" under the name.
    await expect(panel).toContainText(new RegExp(`${app.t('{count} songs', { count: 3 })} · \\d+ min`));
    for (const [title, time] of [['Superstition', '4:05'], ['Ferry Lights', '0:32'], ['Valerie', '3:53']]) {
      await expect(panel.getByText(title, { exact: true })).toBeVisible();
      await expect(panel).toContainText(time);
    }
    await expect(panel.getByRole('button', { name: app.t('Practice setlist') })).toBeVisible();
    await expect(panel.getByRole('button', { name: app.t('Edit'), exact: true })).toBeVisible();
    // Reading it changes nothing: no name field, no Save until Edit.
    await expect(panel.getByRole('button', { name: app.t('Save setlist') })).toHaveCount(0);
    await caseShot(app, info.project.name, '51');
    await panel.getByRole('button', { name: app.t('Edit'), exact: true }).click();
    await expect(panel.getByRole('button', { name: app.t('Save setlist') })).toBeVisible();
  });

  test('52 practicing a setlist: where I am, next and previous, the next one starts by itself', async ({ app }, info) => {
    test.slow();
    await serveTrack(app);
    await steadyClock(app);
    await rooftopOfThree(app);
    const panel = await openRooftop(app);
    await panel.getByRole('button', { name: app.t('Practice setlist') }).click();
    await app.settle();
    let r = practiceReader(app, 'Superstition');
    await expect(r).toBeVisible();
    await expect(r).toContainText(app.t('{n} of {total} · {name}', { n: 1, total: 3, name: 'Rooftop set' }));
    await r.getByRole('button', { name: app.t('Next song') }).click();
    r = practiceReader(app, 'Ferry Lights');
    await expect(r).toBeVisible();
    await expect(r).toContainText(app.t('{n} of {total} · {name}', { n: 2, total: 3, name: 'Rooftop set' }));
    await expect(r.getByTestId('practice-next')).toContainText(app.t('Next: {title}', { title: 'Valerie' }));
    await expect(r.getByTestId('practice-next')).toContainText(app.t('Starts by itself'));
    await caseShot(app, info.project.name, '52');
    // Ferry Lights' recording (32 s) plays to its end: Valerie opens by itself.
    await r.getByRole('region', { name: app.t('Practice player') }).getByRole('slider', { name: app.t('Position') }).fill('30');
    await expect(practiceReader(app, 'Valerie')).toBeVisible({ timeout: 30_000 });
    await expect(practiceReader(app, 'Valerie')).toContainText(app.t('{n} of {total} · {name}', { n: 3, total: 3, name: 'Rooftop set' }));
    await practiceReader(app, 'Valerie').getByRole('button', { name: app.t('Previous song') }).click();
    await expect(practiceReader(app, 'Ferry Lights')).toBeVisible();
  });

  test('53 Who sings what: a color and a name for each singer, Add a voice', async ({ app }, info) => {
    await ferrySingers(app);
    await openRepertoire(app);
    await openSong(app, 'Ferry Lights');
    await songPage(app).getByRole('button', { name: new RegExp(`^${app.t('Practice')}`) }).click();
    await app.settle();
    const r = practiceReader(app, 'Ferry Lights');
    await r.getByRole('group', { name: app.t('Voice parts') }).getByRole('button', { name: app.t('Who sings what') }).click();
    const sheet = app.page.getByRole('dialog', { name: app.t('Who sings what') }).filter({ visible: true });
    await expect(sheet).toContainText(app.t('Each singer gets a color. Tap a name, then their lines.'));
    const singers = sheet.getByRole('group', { name: app.t('Singers') });
    await expect(singers.locator('button[data-singer-color]')).toHaveCount(3);
    await expect(singers).toContainText('Harmony above');
    await expect(sheet.getByRole('button', { name: app.t('Add a voice') })).toBeVisible();
    await caseShot(app, info.project.name, '53');
  });

  test('54 in Practice, each line says who sings it, with Everyone / My part', async ({ app }, info) => {
    await ferrySingers(app);
    const r = await practise(app, 'Ferry Lights');
    const legend = r.getByRole('group', { name: app.t('Voice parts') });
    await expect(legend.getByRole('button', { name: app.t('My part') })).toHaveAttribute('aria-pressed', 'true');
    await expect(legend.getByRole('button', { name: app.t('Everyone') })).toBeVisible();
    const tags = r.locator('[data-line] [data-singer]');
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
    const r = await practise(app, 'Last Train to Bay Ridge');
    const video = r.locator(`iframe[title="${app.t('Video · {title}', { title: 'Last Train to Bay Ridge' })}"]`);
    await expect(video).toBeVisible();
    await expect(video).toHaveAttribute('src', /^https:\/\/www\.youtube-nocookie\.com\/embed\/Hx7kP2bQm9A/);
    // Small: the lyrics are there under it, on every screen.
    const box = (await video.boundingBox())!;
    expect(box.height).toBeLessThanOrEqual(201);
    await expect(r.locator('[data-line]').filter({ hasText: /\w/ }).first()).toBeInViewport();
    // The song's title keeps its room beside the video.
    const title = r.getByTestId('reader-header').getByText('Last Train to Bay Ridge');
    expect((await title.boundingBox())?.width ?? 0).toBeGreaterThan(100);
    await caseShot(app, info.project.name, '49');
  });

  test('50 Spotify plays in its own player; a Dropbox share link plays like a file', async ({ app }, info) => {
    test.slow();
    await stubPlayer(app, 'https://open.spotify.com/embed/**', 'Spotify');
    await app.editDb((db) => {
      Object.assign(songOf(db, 'Last Train to Bay Ridge'), { audio_url: null, youtube_url: null, spotify_id: '4uLU6hMCjMI75M1A2tKUQC' });
    });
    const r = await practise(app, 'Last Train to Bay Ridge');
    const sp = r.locator(`iframe[title="${app.t('Spotify · {title}', { title: 'Last Train to Bay Ridge' })}"]`);
    await expect(sp).toBeVisible();
    await expect(sp).toHaveAttribute('src', 'https://open.spotify.com/embed/track/4uLU6hMCjMI75M1A2tKUQC');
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
    const f = await practise(app, 'Ferry Lights');
    const player = f.getByRole('region', { name: app.t('Practice player') });
    await expect(player.getByRole('button', { name: app.t('Pause'), exact: true })).toBeVisible({ timeout: 20_000 });
    await expect(player).not.toContainText(app.t("Can't play this recording here."));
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

  test('57 To practice offline: the copy on this phone opens, marked Offline copy; a slow network shows it loading', async ({ app, context }, info) => {
    test.slow();
    await openWithFocusSongs(app, undefined, PRACTISE_NOTES);
    // Repertoire opened once: its songs are kept on this phone.
    await openRepertoire(app);
    await app.editDb(() => {});
    const song = FOCUS[1];

    // Slow: the reader is there at once, saying it is loading, then the song.
    await app.page.evaluate(() => ((window as unknown as { __bwDemoReads?: Record<string, string> }).__bwDemoReads = { songs: 'slow' }));
    await openToPractise(app, song);
    const r = practiceReader(app, song);
    await expect(r.getByRole('status')).toContainText(app.t('Loading…'));
    await expect(r.locator('[data-line]').filter({ hasText: /\w/ }).first()).toBeVisible({ timeout: 10_000 });
    // Closed ("Close lyrics", or "Close" on the chords).
    await r.getByRole('button', { name: new RegExp(`^(${app.t('Close lyrics')}|${app.t('Close')})$`) }).click();
    await expect(r).toHaveCount(0);
    await app.page.evaluate(() => delete (window as unknown as { __bwDemoReads?: unknown }).__bwDemoReads);

    // No network: the copy on this phone, said plainly.
    await context.setOffline(true);
    await openToPractise(app, song);
    await expect(r.getByTestId('offline-copy')).toHaveText(app.t('Offline copy'));
    await expect(r.locator('[data-line]').filter({ hasText: /\w/ }).first()).toBeVisible();
    // Ready to practice: Harbor Lights has no recording, it plays at its BPM.
    await expect(r.getByRole('button', { name: app.t('Play at {bpm} BPM, after a count-in', { bpm: 88 }) })).toBeVisible();
    await app.settle();
    await caseShot(app, info.project.name, '57');
    await context.setOffline(false);
  });
});

/** The demo's Rooftop set cut to the three songs of the drawing (Superstition, Ferry Lights, Valerie). */
async function rooftopOfThree(app: App) {
  await app.editDb((db) => {
    const songs = db.songs as SongRow[];
    const setlist = (db.setlists as { id: string; name: string; song_count?: number; total_duration_seconds?: number }[]).find((x) => x.name === 'Rooftop set')!;
    const ids = ['Superstition', 'Ferry Lights', 'Valerie'].map((t) => songs.find((x) => x.title === t)!.id as string);
    const rows = (db.setlist_songs as { setlist_id: string }[]).filter((x) => x.setlist_id !== setlist.id);
    db.setlist_songs = [
      ...rows,
      ...ids.map((song_id, i) => ({ id: `b3-row-${i}`, setlist_id: setlist.id, song_id, position: i + 1, set_number: 1, notes: null, created_at: '2026-11-01T12:00:00.000Z' })),
    ];
    setlist.song_count = 3;
    setlist.total_duration_seconds = ids.reduce((n, id) => n + Number(songs.find((x) => x.id === id)!.duration_seconds ?? 0), 0);
  });
}

/** Repertoire › Setlists › Rooftop set: the opened setlist. */
async function openRooftop(app: App) {
  await openRepertoire(app);
  await app.page
    .getByRole('tab', { name: new RegExp(`^${app.t('Setlists')}`) })
    .or(app.page.getByRole('button', { name: new RegExp(`^${app.t('Setlists')}`) }))
    .filter({ visible: true })
    .first()
    .click();
  await app.settle();
  await app.page.getByRole('button').filter({ hasText: 'Rooftop set', visible: true }).first().click();
  await app.settle();
  const panel = app.page.locator('.bw-pane-detail').filter({ visible: true }).last();
  await expect(panel).toBeVisible();
  return panel;
}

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

/** Home's Your turn (Band desk in Laptop pose) → Open: the song to practice. */
async function openToPractise(app: App, title: string) {
  const name = `${app.t('Open')}: ${app.t('To practice: {title}', { title })}`;
  const where = isLaptop() ? app.page.getByRole('region', { name: app.t('Band desk') }).getByTestId('your-turn') : app.page.getByTestId('your-turn');
  const more = where.getByRole('button', { name: /^\d+ / }).filter({ hasText: /\d/ }).last();
  if (!(await where.getByRole('button', { name }).isVisible()) && (await more.isVisible())) await more.click();
  await where.getByRole('button', { name }).click();
}
