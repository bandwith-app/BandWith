import { test, expect, type App } from '../fixtures';
import type { Locator } from '@playwright/test';
import { escapeRe, eventDetail, openEvent, SEED, systemBack } from '../support/flows';
import { besideList } from '../support/hub';
import { turnLiveV2Off } from '../support/live';
import { openReadyRow, openRepertoire, openSong, openSongOptions, songPage, songEditor, saveSongSection } from '../support/songs';

/**
 * Ready for Live (docs/plans/live-ready-songs.md §4): with the new Live on
 * (here the device override bw-live-v2), the song page's Options have a "Ready
 * for Live" row (how many things to fix, or Ready, then in More) and a gig's setlist a
 * line such as "3 songs aren't ready for Live". Admins see the fixes, members
 * the status only (D5). Every row fits the screen on every device.
 */

const ROWS = ['# Verse', '♪ [C] [F] [G] [C]', 'Lights along the Hudson', 'Nobody going home', '', '# Chorus', '♪ [Am] [F] [C] [G]', 'Sing it to the river'].join('\n');

async function liveV2(app: App) {
  await app.page.evaluate(() => localStorage.setItem('bw-live-v2', 'on'));
}

async function fitsScreen(app: App, el: Locator, what: string) {
  await el.scrollIntoViewIfNeeded();
  const box = (await el.boundingBox())!;
  const vp = app.page.viewportSize()!;
  expect(box.x, `${what}: inside the screen`).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width, `${what}: inside the screen`).toBeLessThanOrEqual(vp.width + 1);
}

const readinessSheet = (app: App) => app.page.getByRole('dialog', { name: new RegExp(escapeRe(app.t('Ready for Live'))) }).filter({ visible: true });

test('@smoke the song page: a ready song shows a check, a song missing its tempo and bar 1 shows 2 things to fix', async ({ app }) => {
  await liveV2(app);
  await app.editDb(() => {});
  await openRepertoire(app);
  await openSong(app, 'Ferry Lights');
  const row = await openReadyRow(app, false);
  await expect(row).toContainText(app.t('Ready for Live'));
  await expect(row).toHaveText(new RegExp(`${escapeRe(app.t('Ready for Live'))}\\s*${escapeRe(app.t('Ready'))}$`));
  await fitsScreen(app, row, 'Ready for Live row');
  await app.check('Song page: ready for Live');

  await app.editDb((db) => {
    const song = db.songs.find((s) => s.title === 'Ferry Lights')!;
    Object.assign(song, { bpm: null, first_downbeat_ms: null });
  });
  await openRepertoire(app);
  await openSong(app, 'Ferry Lights');
  const fix = await openReadyRow(app);
  await expect(fix).toContainText(app.t('{count} things to fix', { count: 2 }));
  await fix.click();
  await app.settle();
  const sheet = readinessSheet(app);
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText(app.t('Set the tempo: tap it or take it from the recording.'));
  await expect(sheet).toContainText(app.t('Set where bar 1 is, under Where the song starts.'));
  await app.check('Ready for Live: what to fix');
  // Block 3: each fix opens the song's editor at its step (the tempo: the BPM in Details, ready to type in).
  await sheet.getByRole('button', { name: app.t('Set the tempo: tap it or take it from the recording.') }).click();
  await app.settle();
  const editor = songEditor(app);
  const bpm = editor.getByRole('textbox', { name: app.t('BPM'), exact: true });
  await expect(bpm).toBeFocused();
  await expect(bpm).toBeInViewport({ ratio: 0.99 });
  await bpm.fill('92');
  await saveSongSection(app);
  await expect.poll(async () => (await app.readDb()).songs.find((s) => s.title === 'Ferry Lights')!.bpm).toBe(92);
  // Saved: back on the song, one thing left.
  await expect(await openReadyRow(app)).toContainText(app.t('1 thing to fix'));
  await app.check('Song page after the tempo is saved');
});

test('@smoke a gig setlist: "3 songs aren’t ready for Live", opening those songs', async ({ app }) => {
  await liveV2(app);
  await app.editDb((db) => {
    const ids = new Set(db.setlist_songs.filter((r) => r.setlist_id === db.events.find((e) => e.title === SEED.gigToday)!.setlist_id).map((r) => r.song_id));
    let k = 0;
    for (const s of db.songs) {
      if (!ids.has(s.id)) continue;
      // Every song ready (lyrics with chord rows, a BPM, no track), but three with no BPM.
      Object.assign(s, { lyrics: ROWS, bpm: k++ < 3 ? null : 110, audio_url: null, chord_chart: null });
    }
  });
  await openEvent(app, SEED.gigToday);
  const detail = eventDetail(app);
  if (test.info().project.name.startsWith('ipad')) {
    await detail.getByRole('tablist', { name: app.t('Gig workspace') }).getByRole('tab', { name: app.t('SETLIST'), exact: true }).click();
  }
  const line = detail.getByTestId('setlist-live-readiness').filter({ visible: true }).first();
  await expect(line).toHaveText(app.t('{count} songs aren’t ready for Live', { count: 3 }));
  await fitsScreen(app, line, 'setlist line');
  await line.click();
  await app.settle();
  const sheet = readinessSheet(app);
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('[data-check="tempo"]')).toHaveCount(3);
  await expect(sheet).toContainText(app.t('Set the tempo: tap it or take it from the recording.'));
  await app.check('Setlist: songs not ready for Live');
  // Case 248: each row opens its song on the step that fixes it (an admin: the editor, at the tempo).
  await sheet.getByRole('button', { name: new RegExp(`^${app.t('Open {title}', { title: '' }).trim()}`) }).first().click();
  await app.settle();
  await expect(app.page.getByTestId('song-editor').filter({ visible: true }).first()).toBeVisible();
  await expect(app.page.getByLabel(app.t('BPM')).filter({ visible: true }).first()).toBeVisible();
  // Whole on screen, on narrow screens too, and ready to type in.
  await expect(app.page.getByLabel(app.t('BPM')).filter({ visible: true }).first()).toBeFocused();
  await app.settle();
  await expect(app.page.getByLabel(app.t('BPM')).filter({ visible: true }).first()).toBeInViewport({ ratio: 0.99 });
  await app.page.screenshot({ path: `e2e/.results/shots/248-${test.info().project.name}.png` });
});

// Review 12-21: a gig opened from a notification over the Repertoire (or a song page) left the song beneath the gig.
test('@smoke 248: Open from a gig over the Repertoire brings the song on top, not under the gig', async ({ app }) => {
  await liveV2(app);
  await app.editDb((db) => {
    const ids = new Set(db.setlist_songs.filter((r) => r.setlist_id === db.events.find((e) => e.title === SEED.gigToday)!.setlist_id).map((r) => r.song_id));
    for (const s of db.songs) if (ids.has(s.id)) Object.assign(s, { lyrics: ROWS, bpm: null, audio_url: null, chord_chart: null });
  });
  const gigId = (await app.readDb()).events.find((e) => e.title === SEED.gigToday)!.id;
  await openRepertoire(app);
  await app.page.evaluate((id) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'event', eventId: id } })), gigId);
  await app.settle();
  const detail = eventDetail(app);
  if (test.info().project.name.startsWith('ipad')) {
    await detail.getByRole('tablist', { name: app.t('Gig workspace') }).getByRole('tab', { name: app.t('SETLIST'), exact: true }).click();
  }
  await detail.getByTestId('setlist-live-readiness').filter({ visible: true }).first().click();
  await app.settle();
  await readinessSheet(app).getByRole('button', { name: new RegExp(`^${app.t('Open {title}', { title: '' }).trim()}`) }).first().click();
  await app.settle();
  // On top: a click reaches it (nothing over it).
  await songEditor(app).getByRole('textbox', { name: app.t('BPM'), exact: true }).click({ trial: true });
  await expect(eventDetail(app)).toBeHidden();
  // Back, a step at a time (editor, song, list), returns to the gig it was opened from (navigation model).
  for (let i = 0; i < 4 && !(await eventDetail(app).filter({ visible: true }).count()); i++) {
    await systemBack(app);
    await app.settle();
  }
  await expect(eventDetail(app).filter({ visible: true })).toHaveCount(1);
  // The song is closed; on two columns it stays beside its list, and both are under the gig.
  const songs = songPage(app).filter({ visible: true });
  if (await besideList(app)) await expect(songs.locator('xpath=self::*[not(@inert)]')).toHaveCount(0);
  else await expect(songs).toHaveCount(0);
});

test('@smoke 248: Open on a gig of another band asks to switch, then opens that band’s song', async ({ app }) => {
  await liveV2(app);
  await app.editDb((db, { me }) => {
    // A second band of mine, with today's gig, its setlist and its songs.
    const other = { ...db.bands[0], id: '20000000-0000-4000-8000-000000000248', name: 'Harbor Lights Trio', slug: 'harbor-lights-trio' };
    db.bands.push(other);
    db.band_members.push({ ...db.band_members.find((m) => m.user_id === me)!, id: '20000000-0000-4000-8000-000000002480', band_id: other.id, role: 'admin' });
    const gig = db.events.find((e) => e.title === SEED.gigToday)!;
    gig.band_id = other.id;
    db.setlists.find((l) => l.id === gig.setlist_id)!.band_id = other.id;
    const ids = new Set(db.setlist_songs.filter((r) => r.setlist_id === gig.setlist_id).map((r) => r.song_id));
    for (const s of db.songs) if (ids.has(s.id)) Object.assign(s, { band_id: other.id, lyrics: ROWS, bpm: null, audio_url: null, chord_chart: null });
  });
  const gigId = (await app.readDb()).events.find((e) => e.title === SEED.gigToday)!.id;
  await app.page.evaluate((id) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'event', eventId: id } })), gigId);
  await app.settle();
  const detail = eventDetail(app);
  if (test.info().project.name.startsWith('ipad')) {
    await detail.getByRole('tablist', { name: app.t('Gig workspace') }).getByRole('tab', { name: app.t('SETLIST'), exact: true }).click();
  }
  await detail.getByTestId('setlist-live-readiness').filter({ visible: true }).first().click();
  await app.settle();
  const open = readinessSheet(app).getByRole('button', { name: new RegExp(`^${app.t('Open {title}', { title: '' }).trim()}`) }).first();
  const title = (await open.getAttribute('aria-label'))!.replace(app.t('Open {title}', { title: '' }).trim(), '').trim();
  await open.click();
  await app.settle();
  await app.page.getByRole('button', { name: app.t('Switch to {band}', { band: 'Harbor Lights Trio' }) }).click();
  await app.settle();
  await expect(songPage(app)).toContainText(title);
  await songEditor(app).getByRole('textbox', { name: app.t('BPM'), exact: true }).click({ trial: true });
});

test('the demo gig as it ships: a song with no words and no chart is information, not counted as not ready (hub, #448)', async ({ app }) => {
  await liveV2(app);
  await openEvent(app, SEED.gigToday);
  const detail = eventDetail(app);
  if (test.info().project.name.startsWith('ipad')) {
    await detail.getByRole('tablist', { name: app.t('Gig workspace') }).getByRole('tab', { name: app.t('SETLIST'), exact: true }).click();
  }
  const line = detail.getByTestId('setlist-live-readiness').filter({ visible: true }).first();
  await expect(line).toBeVisible();
  // Never "All songs are ready": it says what is ready and what isn't there yet (the walk of Dec 28).
  await expect(line).toHaveText(app.t('Sound is ready. {count} songs have no words or chords yet', { count: 10 }));
});

test.describe('as a member', () => {
  test.use({ role: 'member' });

  test('the status, no fixes (D5)', async ({ app }) => {
    await liveV2(app);
    await app.editDb((db) => {
      Object.assign(db.songs.find((s) => s.title === 'Ferry Lights')!, { first_downbeat_ms: null });
    });
    await openRepertoire(app);
    await openSong(app, 'Ferry Lights');
    const row = await openReadyRow(app);
    await expect(row).toContainText(app.t('1 thing to fix'));
    await row.click();
    await app.settle();
    const sheet = readinessSheet(app);
    await expect(sheet).toContainText(app.t('Not set: the track and the screen can be off by the count-in.'));
    await expect(sheet).not.toContainText(app.t('Set where bar 1 is, under Where the song starts.'));
    // Members tell the admin instead.
    await expect(sheet.getByRole('button', { name: app.t('Tell the admin') })).toBeVisible();
  });
});

test('with the new Live off: no readiness row', async ({ app }) => {
  await turnLiveV2Off(app);
  await openRepertoire(app);
  await openSong(app, 'Ferry Lights');
  const options = await openSongOptions(app);
  await expect(options).not.toContainText(app.t('Ready for Live'));
  await options.getByRole('button', { name: new RegExp(`^${app.t('More', { context: 'song' })}`) }).click();
  await app.settle();
  await expect(app.page.getByRole('dialog').filter({ visible: true }).last()).not.toContainText(app.t('Ready for Live'));
});
