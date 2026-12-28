import { expect, test, type Locator, type Page } from '@playwright/test';
import type { App } from '../fixtures';
import { liveOptions, intoLive, escapeRe } from './flows';
import { openWith } from './rehearsal';

/**
 * Rehearsal Live mode helpers (stage-live, rehearsal-session and the
 * rehearsal-live model): focus songs on "Weekly rehearsal" and a saved
 * session (migration 131) seeded before the app opens.
 */

export const WEEKLY = 'Weekly rehearsal';
export const FOCUS = ['Paper Boats', 'Harbor Lights', 'Superstition'] as const;

export interface SeedSession {
  /** Minutes rehearsed so far (the session started this long ago, no pauses). */
  minutesAgo: number;
  /** Ended this many minutes ago (default: still running). */
  endedMinutesAgo?: number;
  /** Songs played (focus song titles). */
  played?: string[];
}

/** A rehearsal note (migration 132) seeded on the occurrence. */
export interface SeedNote {
  id: string;
  /** Focus song title; null = a general note. */
  song: string | null;
  preset?: string | null;
  body?: string | null;
  status?: 'marked' | 'open' | 'ok';
  /** For me (scope members, I'm the assignee); otherwise for the band. */
  forMe?: boolean;
  /** Practised by me already. */
  practised?: boolean;
  /** Written by another band member (not me). */
  byOther?: boolean;
  markedAtS?: number | null;
  /** From an earlier rehearsal: this many days before the occurrence (plan A3). */
  daysBefore?: number;
}

/**
 * Opens the app with "Weekly rehearsal" (tomorrow) given three focus songs
 * and, optionally, a saved session and notes for that occurrence.
 */
export async function openWithFocusSongs(app: App, session?: SeedSession, notes: SeedNote[] = []) {
  const seed = JSON.stringify(session ?? null);
  const seedNotes = JSON.stringify(notes);
  const body = `(db, ids) => {
    const reh = ids.byTitle('Weekly rehearsal');
    const song = (title) => db.songs.find((s) => s.title === title);
    const list = '20000000-0000-4000-8000-000000000990';
    db.setlists.push({
      id: list, band_id: reh.band_id, name: 'Weekly focus', description: null,
      is_template: false, song_count: 3, total_duration_seconds: 660, created_by: ids.me,
      created_at: reh.created_at, updated_at: reh.created_at,
    });
    ['Paper Boats', 'Harbor Lights', 'Superstition'].forEach((title, i) =>
      db.setlist_songs.push({
        id: '20000000-0000-4000-8000-00000000099' + (i + 1), setlist_id: list,
        song_id: song(title).id, position: i + 1, set_number: 1, notes: null, created_at: reh.created_at,
      }),
    );
    reh.setlist_id = list;
    const s = ${seed};
    if (s) {
      const now = Date.now();
      const iso = (min) => new Date(now - min * 60000).toISOString();
      const played = (s.played || []).map((title) => ({ id: song(title).id, title }));
      db.rehearsal_sessions = [{
        id: '20000000-0000-4000-8000-000000000980', band_id: reh.band_id, event_id: reh.id,
        occurrence_date: String(reh.event_date).slice(0, 10), started_at: iso(s.minutesAgo), paused_ms: 0,
        paused_at: null, ended_at: s.endedMinutesAgo == null ? null : iso(s.endedMinutesAgo), started_by: ids.me,
        summary: { v: 1, durationS: (s.minutesAgo - (s.endedMinutesAgo || 0)) * 60, played, total: 3 },
        created_at: iso(s.minutesAgo), updated_at: iso(0),
      }];
    }
    const other = db.band_members.find((m) => m.band_id === reh.band_id && m.user_id !== ids.me).user_id;
    const at = new Date(Date.now() - 3600000).toISOString();
    db.rehearsal_notes = [];
    db.rehearsal_note_assignees = [];
    ${seedNotes}.forEach((n, i) => {
      db.rehearsal_notes.push({
        id: n.id, band_id: reh.band_id, event_id: reh.id, occurrence_date: n.daysBefore
          ? new Date(Date.parse(String(reh.event_date).slice(0, 10) + 'T12:00:00Z') - n.daysBefore * 86400000).toISOString().slice(0, 10)
          : String(reh.event_date).slice(0, 10),
        session_id: null, song_id: n.song ? song(n.song).id : null, song_title: n.song, preset: n.preset ?? null,
        section: null, body: n.body ?? null, scope: n.forMe ? 'members' : 'band', status: n.status ?? 'open',
        marked_at_s: n.markedAtS ?? null, created_by: n.byOther ? other : ids.me, ok_by: null, ok_at: null,
        created_at: new Date(Date.parse(at) + i * 1000).toISOString(), updated_at: at,
      });
      if (n.forMe) db.rehearsal_note_assignees.push({ note_id: n.id, user_id: ids.me, practised_at: n.practised ? at : null, created_at: at });
    });
  }`;
  // eslint-disable-next-line no-new-func
  await openWith(app, new Function(`return ${body}`)() as never);
}

/** Duo Laptop pose: the song on the upright half, the controls on the flat one, over the live screen. */
export const isLaptop = () => test.info().project.name === 'duo-laptop';

/** The live screen is named by what the band does there: "Rehearsal" at a rehearsal (the seed's all say so in their title), "Live" at a gig. */
export const stageName = (app: App, title: string): string => app.t(/rehearsal/i.test(title) ? 'Rehearsal: {title}' : 'Live: {title}', { title });

export const liveDialog = (app: App, title = WEEKLY): Locator =>
  app.page.getByRole('dialog', { name: stageName(app, title) });

export async function openLive(app: App, title = WEEKLY) {
  await intoLive(app);
  await expect(liveDialog(app, title)).toBeAttached();
  await app.settle();
}

/** The session timer in Live mode. */
export const timerBar = (app: App, title = WEEKLY) => liveDialog(app, title).getByRole('region', { name: app.t('Rehearsal timer') });
export const timer = (app: App, title = WEEKLY) => timerBar(app, title).getByRole('timer');

/** The saved session row of "Weekly rehearsal" in the demo database. */
export async function savedSession(app: App) {
  const db = await app.readDb();
  const reh = db.events.find((e) => e.title === WEEKLY)!;
  return (db.rehearsal_sessions ?? []).find((r) => r.event_id === reh.id) as Record<string, any> | undefined;
}

/** The notes bar in Live mode (Mark, the notes). */
export const notesBar = (app: App, title = WEEKLY) => liveDialog(app, title).getByRole('region', { name: app.t('Rehearsal notes') });

/** A sheet by its title (BwSheet's dialog is named by its heading). */
export const sheet = (app: App, title: string | RegExp) =>
  app.page.getByRole('dialog').filter({ has: app.page.getByRole('heading', { name: title }) });

/** The saved notes of "Weekly rehearsal" in the demo database. */
export async function savedNotes(app: App) {
  const db = await app.readDb();
  const reh = db.events.find((e) => e.title === WEEKLY)!;
  return ((db.rehearsal_notes ?? []) as Record<string, any>[]).filter((r) => r.event_id === reh.id);
}

// ── Live as everybody has it (live_v2 on, the default) ──────────────────────

/**
 * The song's name over the music: a tap opens the setlist, on every screen. "03/12 Superstition. Next: September. Open the setlist".
 */
export const songName = (page: Page): Locator =>
  page.locator('[data-v2-strip] button[aria-label], [data-v2-title] button').filter({ visible: true }).first();

/** The setlist's own view, over the song: skip, order, run of show. */
export async function openSetlistView(app: App, page: Page = app.page) {
  await songName(page).click();
  await expect(page.getByRole('tablist', { name: app.t('Setlist') }).filter({ visible: true })).toBeVisible();
  await app.settle();
}

/** From the setlist back to the song. */
export async function backToSong(app: App, page: Page = app.page) {
  await page.getByRole('tablist', { name: app.t('Setlist') }).filter({ visible: true }).getByRole('tab').nth(1).click();
  await expect(songName(page)).toBeVisible();
  await app.settle();
}

/** The song on screen, by its name (the strip, the title row, or the upright half in Laptop pose). */
export const songOnScreen = (page: Page): Locator =>
  page.locator('[data-v2-strip-title], [data-v2-title] h2').filter({ visible: true }).first();
export const expectSong = (page: Page, title: string, timeout = 15_000) =>
  expect(songOnScreen(page)).toHaveText(new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'), { timeout });

/** Prev, the main button and Next, on every screen. */
export const liveTransport = (page: Page): Locator => page.locator('[data-v2-transport]').filter({ visible: true }).last();
export const PLAY = 'Play: count in the band, then the song starts';

/** The leader's Stop, beside the main button: a tap is harmless, so it is held as a finger does. */
export const heldStop = (app: App, inside: Locator): Locator => inside.getByRole('button', { name: `${app.t('Stop')} · ${app.t('Hold to stop')}`, exact: true });
export const liveStop = (app: App, page: Page = app.page): Locator => heldStop(app, liveTransport(page));
export const holdStop = (app: App, page: Page = app.page) => liveStop(app, page).click({ delay: 1000 });

/** What the leader's bar says, and Stop beside it (Play, Pause and Resume are the main button; Count-in and Playing only words). */
export const liveMain = (page: Page): Locator => liveTransport(page).locator('[data-state]');
const stopCount = (app: App): Locator => liveTransport(app.page).getByRole('button', { name: app.t('Stop the count-in'), exact: true });
/** The count-in is on: Stop takes one tap. */
export async function expectCounting(app: App, timeout = 15_000) {
  await expect(liveMain(app.page), 'the bar: Count-in').toHaveAttribute('data-state', 'going', { timeout });
  await expect(stopCount(app)).toBeEnabled({ timeout });
}
/** At a gig, the song goes: the count-in is over and Stop is held. */
export async function expectPlaying(app: App, timeout = 25_000) {
  await expect(liveMain(app.page), 'the bar: Playing').toHaveAttribute('data-state', 'going', { timeout });
  await expect(liveStop(app)).toBeEnabled({ timeout });
}
/** Nothing plays: Play is back, Stop is off. */
export async function expectStopped(app: App, timeout = 15_000) {
  await expect(liveMain(app.page), 'the bar: Play').toHaveAttribute('data-state', 'play', { timeout });
  await expect(liveStop(app)).toBeDisabled({ timeout });
}
/** The leader stops as a person does: one tap in the count-in, held while the song plays. */
export async function stopLive(app: App) {
  await expect(stopCount(app).or(liveStop(app))).toBeEnabled();
  if (await stopCount(app).isVisible()) await stopCount(app).click();
  else await holdStop(app);
  await expectStopped(app);
}
/** The bar's arrows, by name: Stop and Options stand among them. */
export const nextSong = (app: App) => liveTransport(app.page).getByRole('button', { name: app.t('Next song'), exact: true }).click();
export const previousSong = (app: App) => liveTransport(app.page).getByRole('button', { name: app.t('Previous song'), exact: true }).click();

/** Leave Live: the X beside Options on a phone, else in Options. */
export async function exitLive(app: App) {
  // At a rehearsal it says so: "Live" is the gig's word.
  const name = new RegExp(`^(${['Exit Live', 'Exit rehearsal'].map((k) => escapeRe(app.t(k))).join('|')})$`);
  const x = app.page.locator('[data-bw-stage], .bw-duo-rail').getByRole('button', { name }).filter({ visible: true });
  if (!(await x.count())) {
    await liveOptions(app, app.page.locator('[data-bw-stage]')).click();
    await app.settle();
  }
  await app.page.getByRole('button', { name }).last().click();
  await app.settle();
}

/**
 * Live as it was, for the bands the switch is turned off for (platform_switches live_v2 = false wins over
 * the code's default). Only the short set that keeps it from breaking uses it: live-switch-off, stage-song-only
 * and the last cases of live-count-strip.
 */
export const turnLiveV2Off = (app: App) =>
  app.editDb((db) => {
    db.platform_switches = [...(db.platform_switches ?? []).filter((r) => r.key !== 'live_v2'), { key: 'live_v2', enabled: false }];
  });
