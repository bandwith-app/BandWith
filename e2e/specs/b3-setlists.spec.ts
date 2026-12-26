import path from 'node:path';
import { test, expect, DEMO_USER_ID, type App } from '../fixtures';
import { escapeRe, eventDetail, liveControl, openEvent, SEED } from '../support/flows';
import { openLiveSteps, openRepertoire, openSong, songPage, editSongSection, saveSongSection } from '../support/songs';
import { WEEKLY, openWithFocusSongs } from '../support/live';
import { savedSetlistButton, showGigSetlist } from '../support/event';

/**
 * Block 3 of the Dec 20 feedback, timing, notes and setlists (PR "Block 3
 * (Timing, notes and setlists)"): each case reaches its "after" screen on
 * every device and saves it to e2e/.results/shots/<case>-<project>.png.
 */

/** The case's screen as it is now, on this device (uploaded by CI as e2e-shots-<shard>). */
async function shot(app: App, name: string) {
  await app.settle();
  const info = test.info();
  await app.page.screenshot({ path: path.join(info.project.outputDir, 'shots', `${name}-${info.project.name}.png`) });
}

async function liveV2(app: App) {
  await app.page.evaluate(() => localStorage.setItem('bw-live-v2', 'on'));
}

/** 40 s of silence as WAV (the browsers under test can't all play the demo's AAC track; only its clock matters). */
function silentWav(seconds: number, rate = 8000): Buffer {
  const data = seconds * rate * 2;
  const b = Buffer.alloc(44 + data);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + data, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(data, 40);
  return b;
}

async function silentTrack(app: App) {
  const body = silentWav(40);
  await app.page.route('**/hudson-line-track.m4a', (route) => {
    const range = /bytes=(\d+)-(\d*)/.exec(route.request().headers()['range'] ?? '');
    if (!range) return route.fulfill({ status: 200, contentType: 'audio/wav', headers: { 'accept-ranges': 'bytes' }, body });
    const from = Number(range[1]);
    const to = range[2] ? Math.min(Number(range[2]), body.length - 1) : body.length - 1;
    return route.fulfill({
      status: 206,
      contentType: 'audio/wav',
      headers: { 'accept-ranges': 'bytes', 'content-range': `bytes ${from}-${to}/${body.length}` },
      body: body.subarray(from, to + 1),
    });
  });
}

async function trackReady(app: App) {
  await expect
    .poll(() => app.page.evaluate(() => {
      const a = document.querySelector('audio');
      return a && a.seekable.length ? a.seekable.end(0) : 0;
    }), { timeout: 20_000 })
    .toBeGreaterThan(30);
}

async function seek(app: App, s: number) {
  await expect
    .poll(() => app.page.evaluate((v) => {
      const a = document.querySelector('audio')!;
      if (Math.abs(a.currentTime - v) > 0.02) a.currentTime = v;
      return a.currentTime;
    }, s))
    .toBeCloseTo(s, 1);
}

const syncRow = (app: App) => app.page.locator('[data-editor-step="timing"] button').filter({ visible: true });
const syncSheet = (app: App) => app.page.getByRole('dialog', { name: new RegExp(escapeRe(app.t('Lyrics timing'))) }).filter({ visible: true });
const lineCount = (app: App, done: number, total: number) =>
  app.page.getByText(app.t('{done} of {total} lines', { done, total })).filter({ visible: true });

/** Ferry Lights with no line timing yet, its Lyrics timing screen open, the track ready. */
async function openLyricsTiming(app: App) {
  await liveV2(app);
  await silentTrack(app);
  await app.editDb((db) => {
    Object.assign(db.songs.find((s) => s.title === 'Ferry Lights')!, { line_timing: null });
  });
  await openRepertoire(app);
  await openLiveSteps(app, 'Ferry Lights');
  await syncRow(app).click();
  await app.settle();
  await expect(syncSheet(app)).toBeVisible();
  await trackReady(app);
  return syncSheet(app).locator('[data-sync-tap]');
}

test('@smoke 38 closing Lyrics timing with lines tapped asks first, and opening it again picks up where I was', async ({ app }) => {
  test.slow();
  const tap = await openLyricsTiming(app);
  for (const s of [1, 5, 9]) {
    await seek(app, s);
    await tap.click();
  }
  await expect(lineCount(app, 3, 8)).toBeVisible();
  // Back (Esc here; Android Back and X do the same): the question, not a closed screen.
  await app.page.keyboard.press('Escape');
  const ask = app.page.getByRole('dialog', { name: app.t('Save {n} lines?', { n: 3 }) }).filter({ visible: true });
  await expect(ask).toBeVisible();
  await expect(ask.getByRole('button', { name: app.t('Save and finish later'), exact: true })).toBeVisible();
  await expect(ask.getByRole('button', { name: app.t('Keep going'), exact: true })).toBeVisible();
  await expect(ask.getByRole('button', { name: app.t('Discard'), exact: true })).toBeVisible();
  await app.check('Lyrics timing: save 3 lines?');
  await shot(app, '38');
  await ask.getByRole('button', { name: app.t('Save and finish later'), exact: true }).click();
  await app.settle();
  await expect(syncSheet(app)).toHaveCount(0);
  await syncRow(app).click();
  await app.settle();
  await expect(lineCount(app, 3, 8)).toBeVisible();
});

test('@smoke 39 a Lyrics timing done shows its step Done at once, and is saved with the song', async ({ app }) => {
  test.slow();
  const tap = await openLyricsTiming(app);
  const beat92 = 60 / 92;
  for (const s of [1, 5, 9, 13, 17, 17 + 8 * beat92, 17 + 16 * beat92, 17 + 24 * beat92]) {
    await seek(app, s);
    await tap.click();
  }
  await expect(lineCount(app, 8, 8)).toBeVisible();
  await syncSheet(app).getByRole('button', { name: app.t('Done'), exact: true }).click();
  await app.settle();
  // The step's own row says it is done, and how (the list of steps with their checks is gone with Expert).
  const row = syncRow(app);
  await expect(row).toContainText(app.t('Synced: tapped along with the track'));
  await row.scrollIntoViewIfNeeded();
  await app.check('Tempo & track: lyrics timing done');
  await shot(app, '39');
  await saveSongSection(app);
  await expect.poll(async () => ((await app.readDb()).songs.find((s) => s.title === 'Ferry Lights')!.line_timing as { mode?: string } | null)?.mode).toBe('tap');
});

test('@smoke 40 one word changed in the lyrics: the line timing stays', async ({ app }) => {
  const before = (await app.readDb()).songs.find((s) => s.title === 'Ferry Lights')!.line_timing as { at: number[] };
  await openRepertoire(app);
  const sheet = await editSongSection(app, 'Ferry Lights', 'lyrics');
  const box = sheet.getByRole('textbox', { name: app.t('Lyrics'), exact: true });
  const words = await box.inputValue();
  expect(words).toContain('across the water');
  await box.fill(words.replace('across the water', 'across the river'));
  await saveSongSection(app);
  await expect(app.page.getByText(app.t('Saved. Timing kept')).filter({ visible: true }).first()).toBeVisible();
  await shot(app, '40');
  await expect
    .poll(async () => ((await app.readDb()).songs.find((s) => s.title === 'Ferry Lights')!.line_timing as { at: number[] } | null)?.at)
    .toEqual(before.at);
});

test.describe('rehearsal notes', () => {
  test.use({ autoOpen: false });

  test('@smoke 62 deleting a rehearsal note: gone at once, "Note deleted" with Undo', async ({ app }) => {
    await openWithFocusSongs(app, undefined, [
      { id: '30000000-0000-4000-8000-000000000062', song: 'Paper Boats', preset: 'tempo', body: 'Slower intro, 96' },
    ]);
    await openEvent(app, WEEKLY);
    const notes = eventDetail(app).getByRole('group', { name: app.t('Rehearsal notes') });
    await expect(notes).toContainText('Slower intro, 96');
    await notes.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Edit note: {title}', { title: '' }))}`) }).first().click();
    await app.settle();
    const editor = app.page.getByRole('dialog', { name: app.t('Edit note') }).filter({ visible: true });
    await editor.getByRole('button', { name: app.t('Delete'), exact: true }).click();
    await app.settle();
    await expect(notes).not.toContainText('Slower intro, 96');
    const toast = app.page.getByTestId('undo-delete-toast');
    await expect(toast).toContainText(app.t('Note deleted'));
    await expect(toast.getByRole('button', { name: app.t('Undo'), exact: true })).toBeVisible();
    // Undo is there for 10 s: tapped first. The picture used to come before it, and on a slow runner
    // (settle, then the screenshot) the toast was gone by the time of the tap.
    await toast.getByRole('button', { name: app.t('Undo'), exact: true }).click();
    await expect(notes).toContainText('Slower intro, 96');
    await shot(app, '62');
  });

  test('@smoke 64 a key set from a rehearsal note: Saved, and the song shows it at once', async ({ app }) => {
    await openWithFocusSongs(app, undefined, [
      { id: '30000000-0000-4000-8000-000000000064', song: 'Paper Boats', preset: 'key', body: 'Key: D' },
    ]);
    await openRepertoire(app);
    await openSong(app, 'Paper Boats');
    // What was said at rehearsals is one line over the song, opened with a tap.
    await songPage(app).getByRole('group', { name: app.t('From rehearsals') }).getByText(app.t('From rehearsals · {count}', { count: 1 })).click();
    const set = songPage(app).getByRole('button', { name: app.t('Set on the song: {what}', { what: app.t('Key: {key}', { key: 'D' }) }) });
    await set.click();
    await expect(songPage(app).getByRole('button', { name: app.t('Saved: {what}', { what: app.t('Key: {key}', { key: 'D' }) }) })).toBeVisible();
    await expect.poll(async () => (await app.readDb()).songs.find((s) => s.title === 'Paper Boats')!.key).toBe('D');
    await shot(app, '64');
  });
});

test('@smoke 63 Back while picking the line for a note ends the picking; the lyrics stay open', async ({ app }) => {
  test.skip(test.info().project.name === 'duo-laptop', 'Stage controls live on the other screen in laptop posture');
  await app.editDb((db) => {
    db.songs.find((s) => s.title === 'Superstition')!.lyrics = '[Verse]\n[Ebm]Neon on the corner, [Ab7]shoes across the floor';
  });
  await openEvent(app, SEED.gigToday);
  await app.button('Open Live', { exact: true }).first().click();
  await app.settle();
  const stage = app.page.getByRole('dialog', { name: app.t('Live: {title}', { title: SEED.gigToday }) });
  await expect(stage).toBeAttached();
  // Live opens on the song; a first note is in its Options (2.0), which close for the picking.
  await expect(stage).toContainText('Neon on the corner');
  await (await liveControl(app, stage, 'Add note')).click();
  const gotIt = app.page.getByRole('button', { name: app.t('Got it'), exact: true });
  if (await gotIt.isVisible({ timeout: 1500 }).catch(() => false)) await gotIt.click();
  const whole = app.page.getByRole('button', { name: app.t('Whole song'), exact: true });
  await expect(whole).toBeVisible();
  await app.page.keyboard.press('Escape');
  await app.settle();
  await expect(whole).toHaveCount(0);
  await expect(stage).toBeVisible();
  await expect(stage).toContainText('Neon on the corner');
  await app.check('Live: picking ended, lyrics open');
  await shot(app, '63');
});

/** Changes the server refused, kept on this phone (Settings › Offline & live and the gig's "not saved" button). */
async function withRefused(app: App, items: Record<string, unknown>[]) {
  await app.page.evaluate(([key, list]) => localStorage.setItem(key as string, JSON.stringify(list)), [`bw:live_refused:${DEMO_USER_ID}`, items] as const);
}
const notSavedButton = (app: App) =>
  eventDetail(app)
    .getByRole('button', {
      name: new RegExp(`${escapeRe(app.t('1 change wasn’t saved'))}|${escapeRe(app.t('{n} changes weren’t saved', { n: '§' })).replace('§', '\\d+')}`),
    })
    .filter({ visible: true })
    .first();
const notSavedSheet = (app: App) => app.page.getByRole('dialog', { name: app.t('Not saved') }).filter({ visible: true });

test('@smoke 244 a new song order refused because someone changed the setlist: Use my order or Keep theirs', async ({ app }) => {
  const db = await app.readDb();
  const gig = db.events.find((e) => e.title === SEED.gigToday)!;
  const rows = db.setlist_songs
    .filter((r) => r.setlist_id === gig.setlist_id)
    .sort((a, b) => Number(a.position) - Number(b.position));
  const mine = [rows[1], rows[0], ...rows.slice(2)].map((r, i) => ({ id: r.id, setlist_id: r.setlist_id, song_id: r.song_id, position: i + 1, set_number: r.set_number ?? 1 }));
  await withRefused(app, [
    {
      kind: 'order',
      setlistId: gig.setlist_id,
      eventId: gig.id,
      rows: mine,
      before: rows.map((r) => ({ id: r.id, songId: r.song_id, setNumber: r.set_number ?? 1 })),
      rid: 'r-244',
      why: 'refused',
      reason: 'changed',
    },
  ]);
  await openEvent(app, SEED.gigToday);
  await notSavedButton(app).click();
  await app.settle();
  const sheet = notSavedSheet(app);
  await expect(sheet).toContainText(app.t('Your new song order wasn’t saved. Someone changed the setlist.'));
  await expect(sheet.getByRole('button', { name: app.t('Use my order'), exact: true })).toBeVisible();
  await expect(sheet.getByRole('button', { name: app.t('Keep theirs'), exact: true })).toBeVisible();
  await app.check('Not saved: a new song order');
  await shot(app, '244');
  await sheet.getByRole('button', { name: app.t('Use my order'), exact: true }).click();
  await expect
    .poll(async () => {
      const now = (await app.readDb()).setlist_songs.filter((r) => r.setlist_id === gig.setlist_id).sort((a, b) => Number(a.position) - Number(b.position));
      return now.slice(0, 2).map((r) => r.id);
    })
    .toEqual([rows[1].id, rows[0].id]);
});

test('@smoke 256 the not saved sheet: Copy says Copied, Remove gives Undo, Try again is there', async ({ app }) => {
  await withRefused(app, [
    { kind: 'note', id: 'n-256', songId: 'x', anchor: { type: 'song' }, body: 'Start on the bass', isNew: true, rid: 'r-256', why: 'refused' },
  ]);
  await openEvent(app, SEED.gigToday);
  await notSavedButton(app).click();
  await app.settle();
  const sheet = notSavedSheet(app);
  await expect(sheet.getByRole('button', { name: app.t('Try again'), exact: true })).toBeVisible();
  await sheet.getByRole('button', { name: app.t('Copy'), exact: true }).click();
  // Copied, or (a browser that refuses the clipboard) how to copy it by hand: never nothing.
  await expect(sheet.getByRole('status').first()).toHaveText(new RegExp(`${escapeRe(app.t('Copied'))}|${escapeRe(app.t('Couldn’t copy. Select the words and copy them.'))}`));
  await sheet.getByRole('button', { name: app.t('Remove'), exact: true }).click();
  const undo = sheet.getByRole('status').filter({ hasText: app.t('Removed') });
  await expect(undo.getByRole('button', { name: app.t('Undo'), exact: true })).toBeVisible();
  await app.check('Not saved: removed, with Undo');
  await shot(app, '256');
  await undo.getByRole('button', { name: app.t('Undo'), exact: true }).click();
  await expect(sheet).toContainText('Start on the bass');
});

test('@smoke 250 a saved setlist with no songs says so', async ({ app }) => {
  await app.editDb((db) => {
    const gig = db.events.find((e) => e.title === SEED.gigToday)!;
    db.setlists.push({ id: '50000000-0000-4000-8000-000000000250', band_id: gig.band_id, name: 'Rooftop set', song_count: 0, created_at: '2026-11-01T12:00:00Z', updated_at: '2026-11-01T12:00:00Z' });
  });
  await openEvent(app, SEED.gigToday);
  const host = await showGigSetlist(app);
  await savedSetlistButton(app, host).click();
  await app.settle();
  await app.page.getByRole('button', { name: /Rooftop set/ }).filter({ visible: true }).last().click();
  await app.settle();
  await expect(host.getByText(app.t('“{name}” has no songs yet.', { name: 'Rooftop set' }))).toBeVisible();
  // Nothing changed: the gig's songs are still there.
  await expect(host.getByRole('button', { name: 'Reorder Superstition' })).toBeVisible();
  await app.check('Saved setlist with no songs');
  await shot(app, '250');
});
