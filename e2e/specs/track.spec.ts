import { test, expect, type App } from '../fixtures';
import { nearTheEnd, openSetlist, playing, pressPlay, serveTrack, setlistOf } from '../support/practice';
import { editOpenSong, openSongMenus, openRepertoire, openSong, openTrack, pagePlay, saveSongSection, songEditor, songPage } from '../support/songs';

/**
 * Track (src/app/components/songs/track): the song on its bars. Tempo, Sections, Lyrics, each confirmed once; on the
 * backing track, on the recording, or on no file. Then the song page follows them.
 */
const RATE = 11025;
/** 4 sticks at 120 from 0.5 s, then the band from 2.5 s for 16 bars, a beat each 0.5 s, the 1 louder. */
function bandTrack(seconds = 34.5): Buffer {
  const n = Math.round(seconds * RATE);
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + n * 2, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24);
  b.writeUInt32LE(RATE * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(n * 2, 40);
  const tick = (t: number, t0: number) => (t >= t0 && t < t0 + 0.02 ? 0.8 * Math.sin(2 * Math.PI * 1500 * t) * (1 - (t - t0) / 0.02) : 0);
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    let v = 0;
    if (t < 2.5) v = [0.5, 1, 1.5, 2].reduce((s, t0) => s + tick(t, t0), 0);
    else {
      const at = t - 2.5;
      const beat = at % 0.5;
      const one = Math.floor(at / 0.5 + 1e-6) % 4 === 0;
      const hit = beat < 0.06 ? 1 - beat / 0.06 : 0;
      v = 0.2 * (Math.sin(2 * Math.PI * 110 * t) + 0.5 * Math.sin(2 * Math.PI * 220 * t)) + (one ? 0.6 : 0.3) * hit * Math.sin(2 * Math.PI * (one ? 70 : 180) * t);
    }
    b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32000), 44 + i * 2);
  }
  return b;
}
const songOf = async (app: App, title: string) => (await app.readDb()).songs.find((s) => s.title === title)! as Record<string, unknown>;
type Plan = { file: string; bpm: number; bar1: number; ok: { grid: boolean; sections: boolean; lyrics: boolean }; sections: { name: string; bars: number; lines: unknown[] }[]; skip?: number[] };
const planOf = async (app: App, title: string) => (await songOf(app, title)).track_plan as Plan | null;

async function edit(app: App, title: string) {
  await app.page.evaluate(() => localStorage.setItem('bw-live-v2', 'on'));
  await openRepertoire(app);
  await openSong(app, title);
  return editOpenSong(app);
}
const say = (app: App, page: ReturnType<App['page']['locator']>, key: string) => page.getByRole('button', { name: app.t(key), exact: true });

test('@smoke a backing track: the tempo found and heard, the sections and the lyrics confirmed, saved, and the song page follows it', async ({ app }) => {
  test.slow();
  const editor = await edit(app, 'Paper Boats');
  const [picker] = await Promise.all([app.page.waitForEvent('filechooser'), editor.getByRole('button', { name: new RegExp(`^${app.t('Add a backing track')}`) }).click()]);
  await picker.setFiles({ name: 'paper-boats-track.wav', mimeType: 'audio/wav', buffer: bandTrack() });
  await expect(editor.getByTestId('slot-track')).toBeVisible();
  await expect(editor.getByRole('switch', { name: app.t('Play over it') })).toBeChecked();
  await app.check('Editor: the backing track is in');

  const track = await openTrack(app);
  await expect(track.locator('[data-track]')).toHaveAttribute('data-track', 'tempo');
  await app.check('Track: Tempo');
  await track.getByRole('button', { name: app.t('Play'), exact: true }).first().click();
  await expect(track.locator('[data-place]')).toContainText(app.t('Bar {n}', { n: 2 }), { timeout: 10_000 });
  await track.getByRole('button', { name: app.t('Pause'), exact: true }).first().click();
  // The song's own BPM is offered beside what was found: heard, then chosen, before anything is confirmed.
  const which = track.locator('[data-which]');
  if (await which.count()) await say(app, which, 'Keep').click();
  await say(app, track, 'In time').click();
  // The song said another tempo: which one is right is asked.
  const clash = track.locator('[data-clash]');
  if (await clash.count()) {
    await app.check('Track: the song says another tempo');
    await say(app, track, 'Track tempo').click();
  }
  await expect(track.locator('[data-track]')).toHaveAttribute('data-track', 'sections');
  await app.check('Track: Sections');
  await expect(track, 'the sections fill the track').toContainText(app.t('{n} bars, the whole track.', { n: 16 }));
  await say(app, track, 'They match').click();
  await expect(track.locator('[data-track]')).toHaveAttribute('data-track', 'lyrics');
  await expect(say(app, track, 'Tap along'), 'the guessed places are tapped along').toBeVisible();
  await app.check('Track: Lyrics');
  await say(app, track, 'They follow').click();
  await expect(track).toHaveCount(0);
  await expect(songEditor(app).locator('[data-editor-step="tempo"]')).toContainText(/120 BPM/);
  await saveSongSection(app);
  await expect.poll(() => planOf(app, 'Paper Boats')).toMatchObject({ bpm: expect.closeTo(120, 0), ok: { grid: true, sections: true, lyrics: true } });
  expect((await planOf(app, 'Paper Boats'))!.bar1, 'bar 1 where the band comes in').toBeGreaterThan(2400);
  expect((await planOf(app, 'Paper Boats'))!.bar1).toBeLessThan(2600);

  // The song page: Play is the track; the section and what comes next; Pause.
  await openSongMenus(app);
  await pagePlay(app).click();
  const strip = songPage(app).locator('[data-track-strip]');
  await expect(strip).toBeVisible({ timeout: 15_000 });
  await expect(strip.locator('[data-next]')).not.toBeEmpty();
  await app.check('Song page: the track is playing');
  await expect(strip.getByRole('button', { name: app.t('Stop'), exact: true })).toHaveCount(0);
  // Playing, on a phone the menus have gone by themselves: brought back, then Pause.
  await pressPlay(app);
  await expect(songPage(app).locator('[data-play="playing"]')).toHaveCount(0);
});

test('@smoke no file at all: the bars at the song’s tempo, sections and lyrics on them', async ({ app }) => {
  await app.editDb((db) => {
    Object.assign(db.songs.find((s) => s.title === 'Paper Boats')!, { audio_url: null, bpm: 96 });
  });
  await edit(app, 'Paper Boats');
  const track = await openTrack(app);
  await expect(track.locator('[data-track]')).toHaveAttribute('data-track', 'sections');
  await say(app, track, 'They match').click();
  await say(app, track, 'They follow').click();
  await saveSongSection(app);
  await expect.poll(() => planOf(app, 'Paper Boats')).toMatchObject({ file: '', bpm: 96, ok: { sections: true, lyrics: true } });
  expect((await songOf(app, 'Paper Boats')).line_timing).toBeTruthy();
});

test('a cut version: a section taken out takes its lines with it, and Undo brings them back', async ({ app }) => {
  await app.editDb((db) => {
    Object.assign(db.songs.find((s) => s.title === 'Paper Boats')!, { audio_url: null, bpm: 96 });
  });
  await edit(app, 'Paper Boats');
  const track = await openTrack(app);
  const rows = track.locator('[data-section]');
  const had = await rows.count();
  await rows.last().locator('button').first().click();
  await rows.last().getByRole('button', { name: new RegExp(`^${app.t('Remove {name}', { name: '' }).trim()}`) }).click();
  await expect(rows).toHaveCount(had - 1);
  await track.locator('[data-step="lyrics"]').click();
  await expect(track.locator('[data-skipped]')).toBeVisible();
  await app.check('Track: a cut version');
  await track.getByRole('button', { name: app.t('Undo'), exact: true }).click();
  await expect(track.locator('[data-skipped]')).toHaveCount(0);
});

test('in a setlist: Stop after a song, and the next one waits for Play; Continue, and it starts', async ({ app }) => {
  test.slow();
  await serveTrack(app);
  await setlistOf(app, 'Rooftop set', ['Ferry Lights', 'Valerie'], (of) => {
    of('Valerie').audio_url = of('Ferry Lights').audio_url;
  });
  for (const goesOn of [false, true]) {
    const panel = await openSetlist(app, 'Rooftop set');
    const after = panel.getByRole('button', { name: app.t(goesOn ? 'Continue after {song}' : 'Stop after {song}', { song: 'Ferry Lights' }), exact: true });
    const other = panel.getByRole('button', { name: app.t(goesOn ? 'Stop after {song}' : 'Continue after {song}', { song: 'Ferry Lights' }), exact: true });
    await expect(after.or(other)).toBeVisible();
    if (await other.count()) await other.click();
    await expect(after).toBeVisible();
    await app.check(`Setlist: ${goesOn ? 'Continue' : 'Stop'} after a song`);
    await panel.getByRole('button', { name: app.t('Play setlist'), exact: true }).click();
    await playing(app);
    await nearTheEnd(app);
    await expect(songPage(app).locator('[data-set-place]').first()).toContainText(app.t('{n} of {total}', { n: 2, total: 2 }), { timeout: 20_000 });
    if (goesOn) await playing(app);
    else {
      await app.page.waitForTimeout(3000);
      await expect(pagePlay(app)).not.toHaveAttribute('data-play', 'playing');
    }
    await app.editDb(() => {});
  }
});

test.describe('as a member', () => {
  test.use({ role: 'member' });
  test('no Track box on the song page', async ({ app }) => {
    await openRepertoire(app);
    await openSong(app, 'Ferry Lights');
    await expect(app.page.locator('[data-editor-step="timing"]')).toHaveCount(0);
  });
});
