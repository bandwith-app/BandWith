import type { Locator, Page } from '@playwright/test';
import { test, expect, fakeDate, FIXED_NOW, type App } from '../fixtures';
import { openEvent, eventDetail, systemBack, SEED, escapeRe, liveControl } from '../support/flows';
import { openWith } from '../support/rehearsal';
import { settle } from '../support/settle';
import { backToSong, exitLive, expectSong, liveTransport, openSetlistView } from '../support/live';

/**
 * Live mode (Stage mode, src/app/components/dashboard/StageMode.tsx): gigs
 * open it as Stage mode; since 11-17 upcoming band rehearsals open the same
 * live screen as "Live", without the gig's run of show (load in,
 * soundcheck, show, end) and without striking songs off for tonight.
 * Everyone on the rehearsal can open it (admin leads, members follow),
 * like a gig.
 */

/** Focus songs given to "Weekly rehearsal": two with lyrics / chords, one plain. */
const REHEARSAL_SETLIST = '20000000-0000-4000-8000-000000000990';
const FOCUS = ['Paper Boats', 'Harbor Lights', 'Superstition'] as const;

/** Gives "Weekly rehearsal" (tomorrow) a setlist of focus songs. */
async function openWithFocusSongs(app: App) {
  await openWith(app, (db, ids) => {
    const reh = ids.byTitle('Weekly rehearsal');
    const song = (title: string) => db.songs.find((s) => s.title === title)!;
    db.setlists.push({
      id: '20000000-0000-4000-8000-000000000990', band_id: reh.band_id, name: 'Weekly focus', description: null,
      is_template: false, song_count: 3, total_duration_seconds: 660, created_by: ids.me,
      created_at: reh.created_at, updated_at: reh.created_at,
    });
    ['Paper Boats', 'Harbor Lights', 'Superstition'].forEach((title, i) =>
      db.setlist_songs.push({
        id: `20000000-0000-4000-8000-00000000099${i + 1}`, setlist_id: '20000000-0000-4000-8000-000000000990',
        song_id: song(title).id, position: i + 1, set_number: 1, notes: null, created_at: reh.created_at,
      }),
    );
    reh.setlist_id = '20000000-0000-4000-8000-000000000990';
  });
  // Chords view in every live screen (the per-device song view preference).
  await app.page.evaluate(() => localStorage.setItem('bw-song-view', 'chords'));
}

/** Duo Laptop pose: the song on the upright half, the controls on the flat one, over the live screen. */
const isLaptop = () => test.info().project.name === 'duo-laptop';

/** The songs of Live's setlist view (not the names of its sets). */
const setlistRows = (app: App, stage: Locator) => stage.getByRole('list', { name: app.t('Setlist') }).first().locator('li:not([data-set-head])');

/** The live screen's header label without its date ("Live · "). */
const headPrefix = (app: App, source: string) => app.t(source, { date: '§' }).split('§')[0];

/** The live screen of a gig or rehearsal (a dialog; in Laptop pose the two halves lie over it). */
const liveDialog = (app: App, kind: 'gig' | 'rehearsal', title: string) =>
  app.page.getByRole('dialog', { name: app.t('Live: {title}', { title }) });

/** The play button of the event on screen (hero header, or the Duo rail). */
const openLiveButton = (app: App, kind: 'gig' | 'rehearsal') =>
  app.button('Open Live', { exact: true }).first();

async function openLive(app: App, kind: 'gig' | 'rehearsal', title: string) {
  await openLiveButton(app, kind).click();
  await expect(liveDialog(app, kind, title)).toBeAttached();
  await app.settle();
}

/** The live screen is gone and the event is the screen in front again. */
async function expectBackOnEvent(app: App, kind: 'gig' | 'rehearsal', title: string) {
  await expect(liveDialog(app, kind, title)).toHaveCount(0);
  await expect(app.page.locator('.bw-fold-split')).toHaveCount(0);
  await expect(eventDetail(app)).toBeVisible();
  await expect(eventDetail(app).getByText(title).first()).toBeVisible();
  await expect(openLiveButton(app, kind)).toBeVisible();
}

/** The current song's chords show (in Laptop pose a copy lies under the two halves: the last one is on top). */
async function expectSongChords(app: App, song: string, line: RegExp) {
  await expectSong(app.page, song);
  const sheet = app.page.getByLabel(app.t('Chords · {title}', { title: song }), { exact: true }).filter({ visible: true }).last();
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText(line);
}

/**
 * The Stage manager card's two warnings (the speaker, a song that can't play). With room, both in full;
 * on a phone or the Duo in short words, the first one on the card and all of them, in full, one tap away.
 */
const readWarnings = async (app: App, bar: Locator) => {
  const full = app.t('The sound is coming from this device’s speaker. Plug in the cable to the mixer.');
  const small = isLaptop() || (await app.page.evaluate(() => matchMedia('(max-width: 599px), (max-height: 700px)').matches));
  if (!small) {
    await expect(bar.getByRole('alert').filter({ hasText: full })).toBeVisible();
    await expect(bar.getByRole('alert').filter({ hasText: /can’t be played/ })).toBeVisible();
    return;
  }
  // What hurts most first, the rest behind the tap (nothing plays: the song that can't; while one plays, where it sounds).
  const line = bar.getByRole('alert').first().getByRole('button');
  await expect(line).toBeInViewport({ ratio: 1 });
  expect(await line.evaluate((el) => el.scrollWidth <= el.clientWidth), 'the warning is cut').toBe(true);
  await line.click();
  const sheet = app.page.getByRole('dialog', { name: app.t('Stage manager'), exact: true }).filter({ hasText: full }).last();
  await expect(sheet).toContainText(/can’t be played/);
  await sheet.getByRole('button', { name: app.t('Close') }).first().click();
  await expect(sheet).toBeHidden();
};

for (const role of ['admin', 'member'] as const) {
  test.describe(`Rehearsal live mode as ${role}`, () => {
    test.use({ role, autoOpen: false });

    test(`@smoke ${role}: opens live mode from an upcoming rehearsal, its focus songs with chords, no run of show; Close and system Back return to the rehearsal`, async ({ app }) => {
      test.slow();
      await openWithFocusSongs(app);
      await openEvent(app, SEED.rehearsalTomorrow);
      await openLive(app, 'rehearsal', SEED.rehearsalTomorrow);
      const live = liveDialog(app, 'rehearsal', SEED.rehearsalTomorrow);

      // It opens on the first song, with its chords.
      await expectSongChords(app, FOCUS[0], /Paper boats on the/i);
      await app.check('rehearsal live mode, chords');

      // The song's name opens the rehearsal's setlist (focus songs).
      await openSetlistView(app);
      await expect(live.getByText(headPrefix(app, 'Live · {date}'), { exact: false }).first()).toBeVisible();
      for (const title of FOCUS) await expect(live.getByText(title, { exact: true }).filter({ visible: true }).first()).toBeVisible();
      // No gig phases or times, nothing to strike off for tonight.
      await expect(app.page.getByRole('list', { name: app.t('Run of show') })).toHaveCount(0);
      for (const phase of ['Load-in', 'Soundcheck', 'Show']) {
        await expect(live.getByText(app.t(phase), { exact: true })).toHaveCount(0);
      }
      await expect(app.page.getByRole('button', { name: app.t('Skip a song') })).toHaveCount(0);
      await app.check('rehearsal live mode, the setlist');

      // System Back from the setlist is the song again, not the rehearsal.
      await systemBack(app);
      await app.settle();
      await expectSongChords(app, FOCUS[0], /Paper boats on the/i);

      // Close.
      await exitLive(app);
      await expectBackOnEvent(app, 'rehearsal', SEED.rehearsalTomorrow);

      // System Back leaves live mode, not the rehearsal beneath.
      await openLive(app, 'rehearsal', SEED.rehearsalTomorrow);
      await systemBack(app);
      await app.settle();
      await expectBackOnEvent(app, 'rehearsal', SEED.rehearsalTomorrow);
    });
  });
}

test.describe('Live mode is offered only where it belongs', () => {
  test.use({ autoOpen: false });

  test('@smoke a past rehearsal has no live mode', async ({ app }) => {
    await openWith(app, (db, ids) => {
      // Weekly rehearsal moved to two days ago (Sat 14 Nov 2026).
      ids.byTitle('Weekly rehearsal').event_date = '2026-11-14';
    });
    await openEvent(app, SEED.rehearsalTomorrow);
    await expect(eventDetail(app).getByText(SEED.rehearsalTomorrow).first()).toBeVisible();
    await expect(app.button('Open Live', { exact: true })).toHaveCount(0);
    await app.check('past rehearsal');
  });

  test('@smoke a personal gig has no live mode', async ({ app }) => {
    await app.open();
    await openEvent(app, SEED.personal);
    await expect(app.button('Open Live', { exact: true })).toHaveCount(0);
    await app.check('personal gig');
  });

  test('a rehearsal without focus songs says so in live mode', async ({ app }) => {
    await app.open();
    // The demo's rehearsals have songs (120): this one is left without.
    await app.editDb((db) => {
      const ev = db.events.find((e) => e.title === SEED.rehearsalNext)!;
      ev.setlist_id = null;
      db.rehearsal_setlist = db.rehearsal_setlist.filter((r) => r.event_id !== ev.id);
    });
    await openEvent(app, SEED.rehearsalNext);
    await openLive(app, 'rehearsal', SEED.rehearsalNext);
    await expect(liveDialog(app, 'rehearsal', SEED.rehearsalNext).getByText(app.t('No songs picked for this rehearsal yet.'))).toBeVisible();
    await app.check('rehearsal live mode, no songs');
  });
});

test.describe('Gig Stage mode is unchanged', () => {
  test('@smoke a gig still opens Stage mode with its run of show; Exit and system Back return to the gig', async ({ app }) => {
    await openEvent(app, SEED.gigToday);
    await openLive(app, 'gig', SEED.gigToday);
    const stage = liveDialog(app, 'gig', SEED.gigToday);
    await expectSong(app.page, 'Superstition');
    await app.check('gig Stage mode, the song');

    // The setlist, from the song's name, with the run of show.
    await openSetlistView(app);
    await expect(stage.getByText(headPrefix(app, 'Live · {date}'), { exact: false }).first()).toBeVisible();
    const run = stage.getByRole('list', { name: app.t('Run of show') });
    await expect(run).toBeVisible();
    for (const phase of ['Load-in', 'Soundcheck', 'Show', 'End']) {
      await expect(run).toContainText(app.t(phase));
    }
    // The leader can still strike songs off for tonight.
    const skip = stage.getByRole('button', { name: app.t('Skip a song'), exact: true });
    await skip.click();
    await expect(stage.getByRole('button', { name: app.t('Skip {title} tonight', { title: 'Superstition' }) }).first()).toBeVisible();
    await stage.getByRole('button', { name: app.t('Cancel'), exact: true }).click();
    await app.check('gig Stage mode, the setlist');

    await backToSong(app);
    await exitLive(app);
    await expectBackOnEvent(app, 'gig', SEED.gigToday);

    await openLive(app, 'gig', SEED.gigToday);
    await systemBack(app);
    await app.settle();
    await expectBackOnEvent(app, 'gig', SEED.gigToday);
  });
});

/**
 * A second device of the band, in the same browser: the demo's live channel
 * reaches the other tabs (src/lib/demo/demoClient.ts, BroadcastChannel).
 */
async function secondDevice(app: App): Promise<{ page: Page; other: App }> {
  const page = await app.page.context().newPage();
  await page.addInitScript(fakeDate, FIXED_NOW.getTime() - Date.now());
  await page.addLocatorHandler(page.getByRole('button', { name: app.t('Dismiss alert'), exact: true }), (b) => b.click());
  await page.addLocatorHandler(page.getByRole('button', { name: app.t('Close tour'), exact: true }), (b) => b.click());
  const other = {
    ...app,
    page,
    settle: () => settle(page),
    tab: async (name: string) => {
      await page.getByRole('button', { name: app.t(name), exact: true }).first().click();
      await settle(page);
    },
    button: (source: string, opts: { exact?: boolean } = {}) =>
      page.getByRole('button', { name: app.t(source), exact: opts.exact ?? false }).filter({ visible: true }),
  } as unknown as App;
  return { page, other };
}

/** Makes the demo user a member in the shared demo database (read by tabs loaded after this). */
const becomeMember = (app: App) =>
  app.page.evaluate(() => {
    const k = 'bw-demo-db-v7';
    const d = JSON.parse(localStorage.getItem(k) || '{}');
    for (const m of d.band_members || []) if (m.user_id === '10000001-0000-4000-8000-000000000001') m.role = 'member';
    localStorage.setItem(k, JSON.stringify(d));
  });

for (const kind of ['rehearsal', 'gig'] as const) {
  test.describe(`${kind} live sync between two devices`, () => {
    test.use({ autoOpen: false });

    test(`the admin's song change reaches a member with ${kind === 'gig' ? 'Stage' : 'live'} mode open`, async ({ app }) => {
      test.slow();
      const title = kind === 'gig' ? SEED.gigToday : SEED.rehearsalTomorrow;
      const [first, second] = kind === 'gig' ? ['Superstition', 'September'] : [FOCUS[0], FOCUS[1]];
      await openWithFocusSongs(app);

      // Leader: the admin's device, live mode open.
      await openEvent(app, title);
      await openLive(app, kind, title);
      await expectSong(app.page, first);

      // Follower: a member's device, opened after.
      await becomeMember(app);
      const { page, other } = await secondDevice(app);
      await page.goto('/');
      await expect(page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
      await settle(page);
      await openEvent(other, title);
      await openLive(other, kind, title);
      await expect(followState(page)).toHaveAttribute('data-state', 'following', { timeout: 15_000 });
      await expectSong(page, first);

      // The leader moves on: the member's screen follows.
      await liveTransport(app.page).getByRole('button', { name: app.t('Next song'), exact: true }).click();
      await expectSong(app.page, second);
      await expectSong(page, second);
      await expect(followState(page)).toHaveAttribute('data-state', 'following');
      await page.close();
    });
  });
}

/** What the big button of a phone says: following, alone, or the way back to the leader. */
const followState = (page: Page): Locator => liveTransport(page).locator('[data-state]').first();

/** A short silent WAV (8 kHz mono, 16-bit): what the Regia plays in the tests. */
function silentWav(seconds = 20): Buffer {
  const rate = 8000;
  const data = rate * seconds * 2;
  const b = Buffer.alloc(44 + data);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + data, 4);
  b.write('WAVE', 8);
  b.write('fmt ', 12);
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

/** The stage manager's own full screen (StageRegiaFull), on <body> over Live. */
const regiaFull = (app: App) =>
  app.page.getByRole('dialog', { name: app.t('Stage manager'), exact: true });

/** The name of the song it shows: Live's own title, wherever it has it. */
const regiaTitle = (app: App) => regiaFull(app).locator('[data-v2-strip-title], [data-v2-title] h2').filter({ visible: true }).first();

/** Where the setlist's rows are: beside the words, or the sheet from the song's name on a phone. */
async function regiaList(app: App) {
  const full = regiaFull(app);
  if (await full.getByRole('list', { name: app.t('Setlist') }).isVisible()) return full;
  await full.locator('[data-v2-strip] button, [data-v2-title-row] button').filter({ visible: true }).first().click();
  const sheet = app.page.getByRole('dialog', { name: app.t('Setlist') });
  await expect(sheet).toBeVisible();
  return sheet;
}

/** Its Options, open. */
async function regiaOptions(app: App) {
  await regiaFull(app).getByRole('button', { name: app.t('Options'), exact: true }).filter({ visible: true }).first().click();
  const sheet = app.page.getByRole('dialog', { name: app.t('Options'), exact: true });
  await expect(sheet).toBeVisible();
  await app.settle();
  return sheet;
}

/** The song's views: over the words where the setlist is beside them, in Options on a phone. Ends with `name` picked and Options closed. */
async function regiaView(app: App, name: string) {
  const over = regiaFull(app).getByRole('tablist', { name: app.t('Song view') });
  if (await over.isVisible()) {
    await over.getByRole('tab', { name, exact: true }).click();
    await expect(over.getByRole('tab', { name, exact: true })).toHaveAttribute('aria-selected', 'true');
    return;
  }
  const options = await regiaOptions(app);
  const view = options.getByRole('radio', { name, exact: true });
  await view.click();
  await expect(view).toHaveAttribute('aria-checked', 'true');
  await app.page.keyboard.press('Escape');
  await expect(options).toHaveCount(0);
}

/** Back to Live, with the stage manager's card. Asked first only while something `plays` (it goes on). In Laptop pose the full screen is a fold split, not a dialog. */
async function regiaBackToLive(app: App, plays = false) {
  const back = app.page.getByRole('button', { name: app.t('Back to Live'), exact: true }).filter({ visible: true });
  const ask = app.page.getByRole('dialog', { name: app.t('Back to Live?') });
  await back.first().click();
  if (plays) await ask.getByRole('button', { name: app.t('Back to Live'), exact: true }).click();
  await expect(ask).toHaveCount(0);
  await expect(regiaFull(app)).toHaveCount(0);
  await expect(back).toHaveCount(0);
}

/** The one main button on screen while this device plays the band's audio (at a gig, playing: only words). */
const regiaMain = (app: App) => app.page.locator('.bw-regia-dock [data-state]').filter({ visible: true }).last();

/** Beside it, in the same place whatever plays: Stop, held. */
const regiaStop = (app: App) => app.page.locator('.bw-regia-dock').filter({ visible: true }).last().getByRole('button', { name: `${app.t('Stop')} · ${app.t('Hold to stop')}`, exact: true });

test.describe('Stage manager mode (Regia): the admin plays, the band follows', () => {
  test.use({ autoOpen: false });

  test('@smoke with the Regia on: its full screen fits every screen, and Back to Live leaves the setlist usable under the card', async ({ app }) => {
    test.skip(isLaptop(), 'in Laptop pose the stage manager is on the two halves: the Live v2 cases below');
    const title = SEED.gigToday;
    await app.page.context().route('**/regia-e2e/**', (route) =>
      route.fulfill({ status: 200, contentType: 'audio/wav', body: silentWav(), headers: { 'access-control-allow-origin': '*' } }),
    );
    await openWith(app, (db) => {
      db.songs.forEach((s, i) => {
        s.audio_url = `https://media.example/regia-e2e/${i}.wav`;
      });
    });
    await openEvent(app, title);
    await openLive(app, 'gig', title);
    const stage = liveDialog(app, 'gig', title);
    await (await liveControl(app, stage, 'Stage manager: play audio here')).click();
    // The stage manager's full screen: the song, its transport and the way back all on screen.
    const full = regiaFull(app);
    await expect(full).toBeVisible();
    await app.check('Stage manager full screen');
    for (const name of [app.t('Back to Live'), app.t('Play in sync'), app.t('Previous song'), app.t('Next song'), app.t('Options')]) {
      await expect(full.getByRole('button', { name, exact: true }).first()).toBeInViewport({ ratio: 1 });
    }
    // Stop is there, off: nothing plays.
    await expect(regiaStop(app)).toBeInViewport({ ratio: 1 });
    await expect(regiaStop(app)).toBeDisabled();
    await expect(regiaTitle(app)).toBeInViewport({ ratio: 1 });
    // Two rows of the setlist to cue from (the list column, or its sheet on a phone), each with its own Play.
    const list = await regiaList(app);
    const cues = list.getByRole('button', { name: new RegExp(`^${app.t('Cue {title}', { title: '' })}`) });
    await expect(cues.nth(0)).toBeInViewport({ ratio: 1 });
    await expect(cues.nth(1)).toBeInViewport({ ratio: 1 });
    const plays = list.getByRole('listitem').getByRole('button', { name: new RegExp(`^${app.t('Play {title}', { title: '' })}`) });
    for (const i of [0, 1]) {
      await expect(plays.nth(i)).toBeInViewport({ ratio: 1 });
      const box = (await plays.nth(i).boundingBox())!;
      expect(Math.min(box.width, box.height), 'room for the finger').toBeGreaterThanOrEqual(44);
    }
    // On a phone the rows were in the sheet: Escape closes it (and only it: Back is LIFO).
    const sheet = app.page.getByRole('dialog', { name: app.t('Setlist') });
    if (await sheet.isVisible()) {
      await app.page.keyboard.press('Escape');
      await expect(sheet).toHaveCount(0);
    }
    await regiaBackToLive(app);
    await expect(stage.getByRole('region', { name: app.t('Stage manager') })).toBeVisible();
    await expect(stage.getByRole('button', { name: app.t('Stage manager full screen') })).toBeVisible();
    await openSetlistView(app);
    // At least two songs of the setlist fully on screen.
    const rows = setlistRows(app, stage);
    await expect(rows.nth(0)).toBeInViewport({ ratio: 1 });
    await expect(rows.nth(1)).toBeInViewport({ ratio: 1 });
    // A phone held upright (any height): the run of show gives its room to the setlist
    // under the player (field report 11-20: one row left on a 412×815 Android phone).
    const vp = app.page.viewportSize()!;
    if (vp.width < 600 && vp.height > 520) {
      await expect(stage.getByRole('list', { name: app.t('Run of show') })).toBeHidden();
      await expect(rows.nth(2)).toBeInViewport({ ratio: 1 });
    }
  });

  test('@smoke the Regia full screen: the song views whole, in sight but on a phone, titles whole in the setlist, the Duo book split at its hinge', async ({ app }) => {
    test.skip(isLaptop(), 'in Laptop pose the stage manager is on the two halves: the Live v2 cases below');
    const title = SEED.gigToday;
    await app.page.context().route('**/regia-e2e/**', (route) =>
      route.fulfill({ status: 200, contentType: 'audio/wav', body: silentWav(), headers: { 'access-control-allow-origin': '*' } }),
    );
    await openWith(app, (db) => {
      db.songs.forEach((s, i) => {
        s.audio_url = `https://media.example/regia-e2e/${i}.wav`;
        // Made-up words and chords (this runs in the page), so the song views have something to show.
        s.lyrics = '[Verse 1]\n[C]Lights come up over [F]Brooklyn\n[G]Everybody on their [C]feet\n\n[Chorus]\n[Am]Hold the line, [F]hold the time\n[G]One more round, one more [C]beat';
      });
    });
    await openEvent(app, title);
    await openLive(app, 'gig', title);
    await (await liveControl(app, liveDialog(app, 'gig', title), 'Stage manager: play audio here')).click();
    const full = regiaFull(app);
    await expect(full).toBeVisible();
    // Whole on every screen: over the words, or first in Options on a phone.
    const phone = !(await full.getByRole('tablist', { name: app.t('Song view') }).isVisible());
    const views = phone ? (await regiaOptions(app)).getByRole('radio') : full.getByRole('tablist', { name: app.t('Song view') }).getByRole('tab');
    for (const name of [app.t('Lyrics'), app.t('Lyrics & chords'), app.t('Chord chart')]) {
      const view = views.and(app.page.getByRole(phone ? 'radio' : 'tab', { name, exact: true }));
      await expect(view).toBeInViewport({ ratio: 1 });
      expect(await view.evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1), `${name} is cut`).toBe(true);
    }
    if (phone) await app.page.keyboard.press('Escape');
    await regiaView(app, app.t('Chord chart'));
    await regiaView(app, app.t('Lyrics & chords'));
    await expect(full.locator('[data-regia-song]')).toContainText('Brooklyn');
    await expect(full.getByRole('button', { name: app.t('Play in sync'), exact: true })).toBeInViewport({ ratio: 1 });
    // The Duo as a book: the setlist ends before the hinge, the song starts right after it.
    if (test.info().project.name === 'duo-book') {
      const panes = await app.page.evaluate(() => {
        const root = getComputedStyle(document.documentElement);
        const box = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
        return {
          leading: parseFloat(root.getPropertyValue('--bw-pane-leading-w')),
          trailing: parseFloat(root.getPropertyValue('--bw-pane-trailing-x')),
          list: box('[data-regia-full] [data-v2-rail]').right,
          song: box('[data-regia-full] section').left,
        };
      });
      expect(panes.list).toBeLessThanOrEqual(panes.leading);
      expect(panes.song).toBeGreaterThanOrEqual(panes.trailing);
      expect(panes.song - panes.trailing).toBeLessThanOrEqual(24);
    }
    // A name is never cut in its row.
    const list = await regiaList(app);
    const cues = list.getByRole('button', { name: new RegExp(`^${app.t('Cue {title}', { title: '' })}`) });
    for (const i of [0, 1]) {
      await expect(cues.nth(i)).toBeInViewport({ ratio: 1 });
      const cut = await cues.nth(i).locator('[data-setlist-words] > span').first().evaluate((el) => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1);
      expect(cut).toBe(false);
    }
    // Cue a song: the band stays put until Play in sync.
    await cues.nth(3).click();
    await expect(full.getByText(app.t('Cued · not sent')).filter({ visible: true }).first()).toBeVisible();
  });

  test('@smoke with the Regia on and songs with lyrics, a phone held upright still shows three setlist rows under the player', async ({ app }) => {
    test.skip(isLaptop(), 'in Laptop pose the stage manager is on the two halves: the Live v2 cases below');
    const vp = app.page.viewportSize()!;
    test.skip(!(vp.width < 600 && vp.height > 520), 'a phone held upright (the Duo closed, 466×678): the tightest Stage');
    const title = SEED.gigToday;
    await app.page.context().route('**/regia-e2e/**', (route) =>
      route.fulfill({ status: 200, contentType: 'audio/wav', body: silentWav(), headers: { 'access-control-allow-origin': '*' } }),
    );
    await openWith(app, (db) => {
      db.songs.forEach((s, i) => {
        s.audio_url = `https://media.example/regia-e2e/${i}.wav`;
        // Made-up words and chords (this runs in the page): real setlists have lyrics, and they add
        // the Setlist / Lyrics & chords tabs over the rows.
        s.lyrics = '[Verse 1]\n[C]Lights come up over [F]Brooklyn\n[G]Everybody on their [C]feet';
      });
    });
    await openEvent(app, title);
    // Guitar, keys and bass read Lyrics & chords: the longest tab, the one that broke the row.
    await app.page.evaluate(() => localStorage.setItem('bw-song-view', 'chords'));
    await openLive(app, 'gig', title);
    const stage = liveDialog(app, 'gig', title);
    await (await liveControl(app, stage, 'Stage manager: play audio here')).click();
    // The Regia opens its own full screen first: back to Live's setlist, the screen this guards.
    await regiaBackToLive(app);
    await expect(stage.getByRole('region', { name: app.t('Stage manager') })).toBeVisible();
    await openSetlistView(app);
    await expect(stage.getByRole('tablist', { name: app.t('Setlist') }).getByRole('tab', { name: app.t('Song'), exact: true })).toBeVisible();
    const rows = setlistRows(app, stage);
    for (const i of [0, 1, 2]) await expect(rows.nth(i)).toBeInViewport({ ratio: 1 });
  });

  test('@smoke with the speaker warning and an audio error too, a phone held upright still shows three setlist rows', async ({ app }) => {
    // Release gate 12-03 (D5): natively (34 px home indicator, the speaker warning, a Drive
    // file that can't play) the Duo closed showed no setlist row at all under the player.
    test.skip(isLaptop(), 'in Laptop pose the stage manager is on the two halves: the Live v2 cases below');
    const vp = app.page.viewportSize()!;
    test.skip(!(vp.width < 600 && vp.height > 520), 'a phone held upright (the Duo closed, 466×678): the tightest Stage');
    const title = SEED.gigToday;
    // The first song's link is dead (Drive's 404); the others play.
    await app.page.context().route('**/regia-e2e/**', (route) =>
      route.request().url().endsWith('/0.wav')
        ? route.fulfill({ status: 404, contentType: 'text/html', body: '<html>Not found</html>' })
        : route.fulfill({ status: 200, contentType: 'audio/wav', body: silentWav(), headers: { 'access-control-allow-origin': '*' } }),
    );
    // What the native plugin reports with no cable: the phone's own speaker (dev builds only).
    await app.page.addInitScript(() => {
      (window as unknown as { __bwAudioOutput: unknown }).__bwAudioOutput = { kind: 'speaker', name: '' };
    });
    await openWith(app, (db) => {
      db.songs.forEach((s, i) => {
        s.audio_url = `https://media.example/regia-e2e/${i}.wav`;
        s.lyrics = '[Verse 1]\n[C]Lights come up over [F]Brooklyn\n[G]Everybody on their [C]feet';
      });
    });
    await openEvent(app, title);
    await app.page.evaluate(() => localStorage.setItem('bw-song-view', 'chords'));
    await openLive(app, 'gig', title);
    const stage = liveDialog(app, 'gig', title);
    await (await liveControl(app, stage, 'Stage manager: play audio here')).click();
    await regiaBackToLive(app);
    const bar = stage.getByRole('region', { name: app.t('Stage manager') });
    // The first song's dead link is found while the set downloads: the bar says so on its own.
    await readWarnings(app, bar);
    await openSetlistView(app);
    const rows = setlistRows(app, stage);
    for (const i of [0, 1, 2]) await expect(rows.nth(i)).toBeInViewport({ ratio: 1 });
    // Clear of the bar under them: the card kept its whole height and the rows lay over it.
    const third = (await rows.nth(2).boundingBox())!;
    const transport = (await stage.getByRole('button', { name: app.t('Next song') }).filter({ visible: true }).last().boundingBox())!;
    expect(third.y + third.height, 'the third row lies over the controls').toBeLessThanOrEqual(transport.y);
    // A song that can't play says why from its own row.
    await stage.getByRole('button', { name: /^Why “.*” can’t be played$/ }).first().click();
    const why = app.page.getByRole('dialog').filter({ hasText: /can’t be downloaded/ }).last();
    await expect(why).toBeVisible();
    await why.getByRole('button', { name: app.t('Close') }).click();
    await expect(why).toBeHidden();
    // Play stays on screen too.
    await expect(regiaMain(app)).toBeInViewport({ ratio: 1 });
    await app.check('Stage, Regia bar with speaker warning and audio error, three rows');
  });

  test('@smoke Live v2 with a song open: the Stage manager card stays whole and tappable in every posture, warnings included', async ({ app }) => {
    // Release gate 2, 12-03: Live v2, Regia on, speaker warning and a dead link.
    // D6 (Duo laptop): the card lay under the lyrics and the NOW/NEXT deck, nothing on it reachable.
    // D7 (Duo closed on its side): the card was squeezed to a 34 px strip, only its label readable.
    // Either way the only way out was Exit Live (Options has no Regia entry while it's on).
    const title = SEED.gigToday;
    await app.page.context().route('**/regia-e2e/**', (route) =>
      route.request().url().endsWith('/0.wav')
        ? route.fulfill({ status: 404, contentType: 'text/html', body: '<html>Not found</html>' })
        : route.fulfill({ status: 200, contentType: 'audio/wav', body: silentWav(), headers: { 'access-control-allow-origin': '*' } }),
    );
    await app.page.addInitScript(() => {
      (window as unknown as { __bwAudioOutput: unknown }).__bwAudioOutput = { kind: 'speaker', name: '' };
    });
    await openWith(app, (db) => {
      db.songs.forEach((s, i) => {
        s.audio_url = `https://media.example/regia-e2e/${i}.wav`;
        s.lyrics = Array.from({ length: 6 }, (_, k) => `[Verse ${k + 1}]\n[C]Lights come up over [F]Brooklyn\n[G]Everybody on their [C]feet\n[Am]Ferry horns across the [F]water\n[G]Nobody leaves the [C]street`).join('\n');
      });
    });
    await app.page.evaluate(() => {
      localStorage.setItem('bw-song-view', 'chords');
    });
    await openEvent(app, title);
    await openLive(app, 'gig', title);
    // Live v2 opens on the song: the Regia is turned on from Options.
    await app.page.locator('button[data-v2-options]').filter({ visible: true }).first().click();
    await (await liveControl(app, app.page.locator('[data-bw-stage]').filter({ visible: true }).last(), 'Stage manager: play audio here')).click();
    // Its full screen first. In Laptop pose the speaker warning sat beside the way back, half off the screen's side.
    if (isLaptop()) {
      // Short words there too, the song that can't play first: a tap says both, in full.
      const deck = app.page.getByRole('region', { name: app.t('Controls'), exact: true });
      await readWarnings(app, deck);
      const warning = deck.getByRole('alert').first();
      const r = await warning.evaluate((el) => ({ left: el.getBoundingClientRect().left, right: el.getBoundingClientRect().right, width: window.innerWidth }));
      expect(r.left, 'the warning off the left edge').toBeGreaterThanOrEqual(0);
      expect(r.right, 'the warning off the right edge').toBeLessThanOrEqual(r.width);
    }
    await regiaBackToLive(app);
    const bar = app.page.getByRole('region', { name: app.t('Stage manager'), exact: true }).filter({ visible: true });
    await expect(bar).toHaveCount(1);
    await readWarnings(app, bar);
    await app.settle();

    // The Laptop pose's hinge (e2e/support/devices.ts, duo-laptop): nothing to tap may sit on it.
    const fold = isLaptop() ? { top: 455, bottom: 495 } : null;
    /** On screen, the top element at its centre (nothing over it), and off the Duo's hinge. */
    const reachable = (el: Element, band: { top: number; bottom: number } | null) => {
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const inView = r.top >= 0 && r.left >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth && r.height > 0;
      const top = inView ? document.elementFromPoint(x, y) : null;
      const onHinge = !!band && r.bottom > band.top && r.top < band.bottom;
      return {
        ok: inView && !!top && el.contains(top) && !onHinge,
        rect: `${Math.round(r.top)}–${Math.round(r.bottom)}`,
        onHinge,
        over: top && !el.contains(top) ? (top.getAttribute('aria-label') || top.textContent || top.tagName).slice(0, 40) : null,
      };
    };
    const controls = {
      'full screen': bar.getByRole('button', { name: app.t('Stage manager full screen') }),
      'turn off': bar.getByRole('button', { name: app.t('Turn off'), exact: true }),
      play: regiaMain(app),
    };
    const blocked: string[] = [];
    const check = async (what: string, loc: Locator) => {
      const hit = await loc.evaluate(reachable, fold);
      if (!hit.ok) blocked.push(`${what} ${hit.rect}${hit.onHinge ? ' on the hinge' : ''}${hit.over ? ` under "${hit.over}"` : ''}`);
    };
    // Every control, as it opens: no scrolling to find them.
    for (const [what, loc] of Object.entries(controls)) await check(what, loc);
    // The warnings the card shows are whole, over nothing and under nothing: no scrolling to read them either.
    for (const alert of await bar.getByRole('alert').all()) {
      await check(`"${((await alert.textContent()) ?? '').slice(0, 30)}…"`, alert);
      for (const [what, loc] of Object.entries(controls)) await check(`${what} (warning in view)`, loc);
    }
    expect(blocked, 'Stage manager controls hidden, squeezed or on the hinge').toEqual([]);
    await app.check('Live v2, Regia card with speaker warning and audio error');

    // Options keeps a way to the Regia while it's on: its full screen, and Turn off (gate 2: none while on).
    await app.page.locator('button[data-v2-options]').filter({ visible: true }).first().click();
    const options = app.page.locator('[data-v2-options-regia]').filter({ visible: true });
    await expect(options.getByRole('button', { name: app.t('Turn off'), exact: true })).toBeVisible();
    // Seen as Options opens, nothing scrolled (gate 2: on the Duo in Laptop pose it sat below the
    // sheet's visible part), and reachable: not under anything, not on the hinge.
    await app.settle();
    for (const name of [app.t('Turn off'), app.t('Stage manager full screen')]) {
      const b = options.getByRole('button', { name, exact: true });
      const seen = await b.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const x = r.left + r.width / 2;
        const y = r.top + r.height / 2;
        const inView = r.top >= 0 && r.bottom <= window.innerHeight && x > 0 && x < window.innerWidth;
        return { inView, hit: inView && el.contains(document.elementFromPoint(x, y)), top: Math.round(r.top), bottom: Math.round(r.bottom), vh: window.innerHeight };
      });
      expect(seen, `Options → ${name}, as it opens`).toMatchObject({ inView: true, hit: true });
      if (fold) expect(seen.top < fold.bottom && seen.bottom > fold.top, `Options → ${name} on the hinge`).toBe(false);
    }
    await options.getByRole('button', { name: app.t('Stage manager full screen') }).click();
    await expect(app.page.getByRole('button', { name: app.t('Back to Live'), exact: true }).filter({ visible: true }).first()).toBeVisible();
  });

  test('@smoke Live v2, Laptop pose, Regia on the Deck: no line under the card shows cut in half (gate 2)', async ({ app }) => {
    // Release gate 2, 12-03: under the Stage manager card the NOW/NEXT deck scrolled in what room was
    // left, so "NEXT · VERSE 2 IN 17 BARS" showed halved just above the transport. Each line there
    // now shows whole, or not at all.
    test.skip(!isLaptop(), 'the Deck under the Regia card is the Laptop pose');
    const title = SEED.gigToday;
    await app.page.context().route('**/regia-e2e/**', (route) =>
      route.fulfill({ status: 200, contentType: 'audio/wav', body: silentWav(60), headers: { 'access-control-allow-origin': '*' } }),
    );
    // The phone's speaker, as on the sim: its warning makes the card taller, the Deck under it shorter.
    await app.page.addInitScript(() => {
      (window as unknown as { __bwAudioOutput: unknown }).__bwAudioOutput = { kind: 'speaker', name: '' };
    });
    await openWith(app, (db) => {
      db.songs.forEach((s, i) => {
        s.audio_url = `https://media.example/regia-e2e/${i}.wav`;
        s.lyrics = Array.from({ length: 6 }, (_, k) => `[Verse ${k + 1}]\n[C]Lights come up over [F]Brooklyn\n[G]Everybody on their [C]feet\n[Am]Ferry horns across the [F]water\n[G]Nobody leaves the [C]street`).join('\n');
        // A tempo, so the Deck follows along: NOW/NEXT, "Verse 1 · Bar n", "Next · Verse 2 in n bars".
        Object.assign(s, { bpm: 120, time_signature: '4/4', line_timing: null, backing_track: false });
      });
    });
    await app.page.evaluate(() => {
      localStorage.setItem('bw-song-view', 'chords');
    });
    await openEvent(app, title);
    await openLive(app, 'gig', title);
    await app.page.locator('button[data-v2-options]').filter({ visible: true }).first().click();
    await (await liveControl(app, app.page.locator('[data-bw-stage]').filter({ visible: true }).last(), 'Stage manager: play audio here')).click();
    await regiaBackToLive(app);
    // The one Play: the band's clock and the recording, as on the night.
    await regiaMain(app).click();
    const music = app.page.locator('[data-v2-laptop-music]').filter({ visible: true });
    await expect(music).toHaveCount(1);
    await expect(app.page.locator('[data-v2-laptop-deck]').filter({ visible: true }).getByText(/Verse 2 in \d+ bars/i)).toBeAttached({ timeout: 15_000 });
    await app.settle();
    const lines = await music.evaluate((box) => {
      const b = box.getBoundingClientRect();
      const out: { text: string; top: number; bottom: number; cut: boolean }[] = [];
      const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const text = (n.textContent ?? '').trim();
        const el = n.parentElement;
        if (!text || !el || !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        for (const r of Array.from(range.getClientRects())) {
          if (r.height === 0 || r.bottom <= b.top || r.top >= b.bottom) continue;
          out.push({ text: text.slice(0, 40), top: Math.round(r.top), bottom: Math.round(r.bottom), cut: r.top < b.top - 0.5 || r.bottom > b.bottom + 0.5 });
        }
      }
      return { box: [Math.round(b.top), Math.round(b.bottom)], out };
    });
    expect(lines.out.filter((l) => l.cut), `lines cut by the Deck's edge ${lines.box.join('–')}`).toEqual([]);
  });

  test('@smoke Live v2, Laptop pose: the lit chord row stays below the pinned title as the lines go by (gate 3, N2)', async ({ app }) => {
    // Release gate 3, 12-03: Ferry Lights in Lyrics & chords. From the verse's 2nd line the chord row
    // being played ("C F G C", lit) scrolled under the pinned title row (01/17 FERRY LIGHTS), then off
    // the top, while it and the sung line both fit in the upright half.
    test.slow();
    test.skip(!isLaptop(), 'the pinned title over the song is the Laptop pose');
    const title = SEED.gigToday;
    await openWith(app, (db) => {
      // The gig's first song becomes Ferry Lights as it ships: a chord row atop each section, lines tapped along.
      const ferry = db.songs.find((s) => s.title === 'Ferry Lights')!;
      const first = db.songs.find((s) => s.title === 'Superstition')!;
      for (const k of ['lyrics', 'bpm', 'key', 'time_signature', 'count_in_bars', 'pickup_beats', 'line_timing', 'first_downbeat_ms', 'tempo_map'] as const)
        (first as Record<string, unknown>)[k] = (ferry as Record<string, unknown>)[k];
      Object.assign(first, { audio_url: null, backing_track: false });
    });
    await app.page.evaluate(() => {
      localStorage.setItem('bw-song-view', 'chords');
    });
    await openEvent(app, title);
    await openLive(app, 'gig', title);
    const song = app.page.getByRole('region', { name: app.t('Song'), exact: true }).filter({ visible: true });
    const controls = app.page.getByRole('region', { name: app.t('Controls'), exact: true }).filter({ visible: true });
    await controls.getByRole('button', { name: /^Play/ }).first().click();
    const seen: string[] = [];
    for (const line of ['Staten Island fading slow', 'Every horn a little louder', 'Calling everyone I know']) {
      await expect(song.locator('[data-line][data-follow-now]').filter({ hasText: line })).toHaveCount(1, { timeout: 20_000 });
      // The follow scroll is smooth: let it land.
      await app.page.waitForTimeout(900);
      const at = await song.evaluate((half) => {
        const pinned = half.querySelector('[data-v2-title-row]')!.getBoundingClientRect();
        const box = half.getBoundingClientRect();
        const row = half.querySelector('[data-follow-row]');
        const now = half.querySelector('[data-line][data-follow-now]')!.getBoundingClientRect();
        const r = row?.getBoundingClientRect();
        const hit = r ? document.elementFromPoint(r.left + 8, r.top + r.height / 2) : null;
        return {
          row: r ? [Math.round(r.top), Math.round(r.bottom)] : null,
          pinnedBottom: Math.round(pinned.bottom),
          boxBottom: Math.round(box.bottom),
          now: [Math.round(now.top), Math.round(now.bottom)],
          rowOnTop: !!row && !!hit && row.contains(hit),
        };
      });
      const ok = !!at.row && at.row[0] >= at.pinnedBottom && at.rowOnTop && at.now[1] <= at.boxBottom;
      if (!ok) seen.push(`"${line}": row ${at.row?.join('–') ?? 'not lit'}, title to ${at.pinnedBottom}, sung line ${at.now.join('–')} (half to ${at.boxBottom})${at.rowOnTop ? '' : ', row covered'}`);
    }
    expect(seen, 'lit chord row under the pinned title, or the sung line off the half').toEqual([]);
  });

  test('@smoke Live v2, Regia on: its Turn off and full screen stay reachable while the song plays and after Stop (gate 3, D7-follow)', async ({ app }) => {
    // Release gate 3, 12-03: the Duo closed on its side. The Stage manager card shares the scrolling
    // column with the song, so the follow scroll took it off the top as the lines went by, and it stayed
    // off after Stop: Turn off, full screen and the warnings only by scrolling back up by hand.
    test.slow();
    test.skip(isLaptop(), 'in Laptop pose the card sits on the Deck, out of the song’s scroll');
    const title = SEED.gigToday;
    await app.page.context().route('**/regia-e2e/**', (route) =>
      route.fulfill({ status: 200, contentType: 'audio/wav', body: silentWav(), headers: { 'access-control-allow-origin': '*' } }),
    );
    await app.page.addInitScript(() => {
      (window as unknown as { __bwAudioOutput: unknown }).__bwAudioOutput = { kind: 'speaker', name: '' };
    });
    await openWith(app, (db) => {
      const ferry = db.songs.find((s) => s.title === 'Ferry Lights')!;
      const first = db.songs.find((s) => s.title === 'Superstition')!;
      for (const k of ['lyrics', 'bpm', 'key', 'time_signature', 'count_in_bars', 'pickup_beats', 'line_timing', 'first_downbeat_ms', 'tempo_map'] as const)
        (first as Record<string, unknown>)[k] = (ferry as Record<string, unknown>)[k];
      Object.assign(first, { backing_track: false });
      db.songs.forEach((s, i) => {
        s.audio_url = `https://media.example/regia-e2e/${i}.wav`;
      });
    });
    await app.page.evaluate(() => {
      localStorage.setItem('bw-song-view', 'chords');
    });
    await openEvent(app, title);
    await openLive(app, 'gig', title);
    await app.page.locator('button[data-v2-options]').filter({ visible: true }).first().click();
    await (await liveControl(app, app.page.locator('[data-bw-stage]').filter({ visible: true }).last(), 'Stage manager: play audio here')).click();
    await regiaBackToLive(app);
    await app.settle();

    /** Some copy of the button is on screen with nothing over it. */
    const reachable = (name: string | RegExp) =>
      app.page.getByRole('button', typeof name === 'string' ? { name, exact: true } : { name }).evaluateAll((els) =>
        els.some((el) => {
          const r = el.getBoundingClientRect();
          if (r.height === 0 || r.top < 0 || r.bottom > window.innerHeight || r.left < 0 || r.right > window.innerWidth) return false;
          return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
        }),
      );
    const missing: string[] = [];
    const check = async (when: string) => {
      // While a song plays, Turn off is held (case 242): its name then adds "Hold to turn off".
      const turnOff = new RegExp(`^${escapeRe(app.t('Turn off'))}( · ${escapeRe(app.t('Hold to turn off'))})?$`);
      for (const name of [turnOff, app.t('Stage manager full screen')]) if (!(await reachable(name))) missing.push(`${String(name)} (${when})`);
    };
    await check('before Play');

    // The bar's main button: the playhead, the follow scroll's clock.
    await regiaMain(app).click();
    const song = app.page.locator('[data-line][data-follow-now]');
    for (const line of ['Staten Island fading slow', 'Every horn a little louder', 'Calling everyone I know']) {
      await expect(song.filter({ hasText: line }).filter({ visible: true })).toHaveCount(1, { timeout: 20_000 });
      await app.page.waitForTimeout(900);
      await check(`at "${line}"`);
    }
    await regiaStop(app).click({ delay: 1000 });
    await expect(regiaMain(app)).toHaveAttribute('data-state', 'play');
    await app.page.waitForTimeout(900);
    await check('after Stop');
    expect(missing, 'Stage manager controls scrolled away with the song').toEqual([]);
    // Pinned (the column scrolled it away), its head brings the whole card back: warnings, Play, Stop.
    const pinned = app.page.locator('[data-regia-pinned]').filter({ visible: true });
    const vp = app.page.viewportSize()!;
    // Sideways (a phone, the closed Duo): the one column that scrolls card and song together.
    if (vp.height <= 520 && vp.width >= 600) {
      await expect(pinned).toHaveCount(1);
      await pinned.getByRole('button', { name: app.t('Stage manager'), exact: true }).click();
      await expect(app.page.locator('[data-regia-card]').filter({ visible: true }).getByRole('button', { name: app.t('Turn off'), exact: true })).toBeInViewport({ ratio: 1 });
      await expect(pinned).toHaveCount(0);
    }
  });

  test('@smoke Live v2, Regia on: under its card, the lit chord row and the sung line both show whole on every line (gate 3, N5)', async ({ app }) => {
    // Release gate 3, 12-03: the Duo open and in Book pose, the admin's Stage with the Stage manager card
    // on top. The song below it gets a short strip; from a section's third line on, the strip kept the
    // sung line and clipped the chord row atop the section (lit, looping under the lines) at its top.
    test.slow();
    test.skip(isLaptop(), 'in Laptop pose the card sits on the Deck and the song has the upright half (N2)');
    const title = SEED.gigToday;
    // As the gate had it: the first song's link is dead (its error on the card, which grows), the others play.
    await app.page.context().route('**/regia-e2e/**', (route) =>
      route.request().url().endsWith('/0.wav')
        ? route.fulfill({ status: 404, contentType: 'text/html', body: '<html>Not found</html>' })
        : route.fulfill({ status: 200, contentType: 'audio/wav', body: silentWav(), headers: { 'access-control-allow-origin': '*' } }),
    );
    await app.page.addInitScript(() => {
      (window as unknown as { __bwAudioOutput: unknown }).__bwAudioOutput = { kind: 'speaker', name: '' };
    });
    await openWith(app, (db) => {
      const ferry = db.songs.find((s) => s.title === 'Ferry Lights')!;
      const first = db.songs.find((s) => s.title === 'Superstition')!;
      for (const k of ['lyrics', 'bpm', 'key', 'time_signature', 'count_in_bars', 'pickup_beats', 'line_timing', 'first_downbeat_ms', 'tempo_map'] as const)
        (first as Record<string, unknown>)[k] = (ferry as Record<string, unknown>)[k];
      Object.assign(first, { backing_track: false });
      db.songs.forEach((s, i) => {
        s.audio_url = `https://media.example/regia-e2e/${i}.wav`;
      });
    });
    await app.page.evaluate(() => {
      localStorage.setItem('bw-song-view', 'chords');
    });
    await openEvent(app, title);
    await openLive(app, 'gig', title);
    await app.page.locator('button[data-v2-options]').filter({ visible: true }).first().click();
    await (await liveControl(app, app.page.locator('[data-bw-stage]').filter({ visible: true }).last(), 'Stage manager: play audio here')).click();
    await regiaBackToLive(app);
    await app.settle();

    // The native Duo's geometry (gate 3 on 69b588e4e): the card ends at 418, the song's strip runs 430–543,
    // 113 px. Chromium's fonts leave it a little taller: held to 113 at most (it still shrinks while the
    // count-in's line takes room, as natively, where the first placement saw it 43 px high).
    // Only where the song is one column, as on the Duo: the iPad's wide pane sets the lyrics in two
    // CSS columns under a taller strip, and keeps that real geometry (WebKit on Linux, CI's, doesn't
    // hold a sticky box inside CSS columns, so a 113 px cap there tests a strip no device shows).
    await app.page.evaluate(() => {
      for (const box of Array.from(document.querySelectorAll<HTMLElement>('[data-stage-song-body]'))) {
        if (box.closest('[data-lyric-cols]')?.getAttribute('data-lyric-cols') !== '2') box.style.maxHeight = '113px';
      }
    });
    await app.settle();
    await regiaMain(app).click();
    // The whole song, sampled every 100 ms: the first line of each section and the song's last line too,
    // for as long as they're sung (gate 3: line 1 lay under the pinned row; the last row unpinned and
    // went behind the card; a sliver of the line before peeked under the pinned row).
    const clipped = await app.page.evaluate(async () => {
      const bad = new Map<string, { n: number; what: string }>();
      const note = (key: string, what: string) => {
        const b = bad.get(key) ?? { n: 0, what };
        b.n += 1;
        b.what = what;
        bad.set(key, b);
      };
      let lastLine: Element | null = null;
      let changedAt = 0;
      let sawAny = false;
      let quietSince = 0;
      const t0 = performance.now();
      while (performance.now() - t0 < 75_000) {
        await new Promise((r) => setTimeout(r, 100));
        const sung = document.querySelector<HTMLElement>('[data-follow-on] [data-line][data-follow-now]:not([data-chord-row])');
        if (!sung) {
          if (sawAny && !quietSince) quietSince = performance.now();
          if (sawAny && performance.now() - quietSince > 4000) break;
          continue;
        }
        sawAny = true;
        quietSince = 0;
        if (sung !== lastLine) {
          lastLine = sung;
          changedAt = performance.now();
        }
        // The follow scroll is smooth: judge where it rests. Under the count-in's strip too: the first line stays whole.
        if (performance.now() - changedAt < 800) continue;
        let box: HTMLElement | null = sung.parentElement;
        while (box && !/(auto|scroll)/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
        if (!box) continue;
        const b = box.getBoundingClientRect();
        const lo = Math.max(0, b.top);
        const hi = Math.min(window.innerHeight, b.bottom);
        const label = (sung.textContent ?? '').trim().slice(0, 32);
        const whole = (e: Element) => {
          const r = e.getBoundingClientRect();
          const x = r.left + 6;
          return r.top >= lo - 0.5 && r.bottom <= hi + 0.5 && [r.top + 2, r.top + r.height / 2, r.bottom - 2].every((y) => e.contains(document.elementFromPoint(x, y)));
        };
        const at = (e: Element) => {
          const r = e.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + 6, r.top + 2);
          const over = hit && !e.contains(hit) ? ` under ${hit.tagName.toLowerCase()} "${(hit.textContent ?? '').trim().slice(0, 16)}"` : '';
          return `${Math.round(r.top)}–${Math.round(r.bottom)}${over}`;
        };
        if (!whole(sung)) note(`line ${label}`, `"${label}" ${at(sung)} cut or covered (strip ${Math.round(lo)}–${Math.round(hi)})`);
        // Its section's chord row: the last one before it.
        const section = sung.closest('section');
        const rows = section ? Array.from(section.querySelectorAll('[data-chord-row]')).filter((r) => r.compareDocumentPosition(sung) & Node.DOCUMENT_POSITION_FOLLOWING) : [];
        const row = rows[rows.length - 1];
        if (row) {
          if (!whole(row)) note(`row ${label}`, `chord row for "${label}" ${at(row)} cut or covered (strip ${Math.round(lo)}–${Math.round(hi)})`);
          // Pinned: no line peeks out half-hidden under it.
          const pinned = row.closest('[data-follow-pin]');
          if (pinned) {
            const edge = pinned.getBoundingClientRect().bottom;
            const sliver = Array.from(box.querySelectorAll('[data-line]')).find((l) => {
              if (l === row || row.contains(l) || pinned.contains(l)) return false;
              const r = l.getBoundingClientRect();
              return r.top < edge - 1 && r.bottom > edge + 1;
            });
            if (sliver) note(`sliver ${label}`, `under the pinned row (to ${Math.round(edge)}), "${(sliver.textContent ?? '').trim().slice(0, 24)}" ${at(sliver)} shows cut`);
          }
        }
      }
      // Lasting: two samples or more (a frame caught mid-change is not a fault).
      return Array.from(bad.values()).filter((b) => b.n >= 2).map((b) => `${b.what} ×${b.n}`);
    });
    expect(clipped, 'lit chord row or sung line cut or covered in the strip under the Stage manager card').toEqual([]);
  });

  test('@smoke Live v2, Regia full screen: the stuck chord row paints over the lines scrolling behind it (gate 3, N6)', async ({ app }) => {
    // Final re-gate on f36b8f50c: the Duo closed sideways, the stage manager's full screen playing Ferry
    // Lights with chords. Over verse lines 3–4 the verse's stuck chord row (pinned under the title and
    // the audio error) was drawn over by the lines before it: its chips cut, unreadable.
    test.slow();
    test.skip(isLaptop(), 'in Laptop pose the full screen is a fold split with the song on the upright half (N2)');
    const title = SEED.gigToday;
    await app.page.context().route('**/regia-e2e/**', (route) =>
      route.request().url().endsWith('/0.wav')
        ? route.fulfill({ status: 404, contentType: 'text/html', body: '<html>Not found</html>' })
        : route.fulfill({ status: 200, contentType: 'audio/wav', body: silentWav(), headers: { 'access-control-allow-origin': '*' } }),
    );
    await app.page.addInitScript(() => {
      (window as unknown as { __bwAudioOutput: unknown }).__bwAudioOutput = { kind: 'speaker', name: '' };
    });
    await openWith(app, (db) => {
      const ferry = db.songs.find((s) => s.title === 'Ferry Lights')!;
      const first = db.songs.find((s) => s.title === 'Superstition')!;
      for (const k of ['lyrics', 'bpm', 'key', 'time_signature', 'count_in_bars', 'pickup_beats', 'line_timing', 'first_downbeat_ms', 'tempo_map'] as const)
        (first as Record<string, unknown>)[k] = (ferry as Record<string, unknown>)[k];
      Object.assign(first, { backing_track: false });
      db.songs.forEach((s, i) => {
        s.audio_url = `https://media.example/regia-e2e/${i}.wav`;
      });
    });
    await app.page.evaluate(() => {
      localStorage.setItem('bw-song-view', 'chords');
    });
    await openEvent(app, title);
    await openLive(app, 'gig', title);
    await app.page.locator('button[data-v2-options]').filter({ visible: true }).first().click();
    await (await liveControl(app, app.page.locator('[data-bw-stage]').filter({ visible: true }).last(), 'Stage manager: play audio here')).click();
    const full = regiaFull(app);
    await expect(full).toBeVisible();
    await regiaView(app, app.t('Lyrics & chords'));
    // As short as the Duo's sideways song box (176–416 natively), on every profile: the row sticks everywhere.
    await full.locator('[data-regia-song]').evaluate((el) => ((el as HTMLElement).style.maxHeight = '150px'));
    await app.settle();
    await full.getByRole('button', { name: app.t('Play in sync'), exact: true }).click();

    // While the row is stuck over a line scrolling behind it: the row is what shows. Hit-testing (every
    // element under points across the row: the row's box first) and the pixels (the row looks the same
    // with the lines behind it hidden: a line painted over it changes them; checked twice around, so a
    // chord lighting up in between is no fault).
    const bad = new Map<string, number>();
    const note = (what: string) => bad.set(what, (bad.get(what) ?? 0) + 1);
    let sawStuck = 0;
    const t0 = Date.now();
    while (Date.now() - t0 < 40_000) {
      await app.page.waitForTimeout(400);
      const probe = await app.page.evaluate(() => {
        if (document.querySelector('.bw-countin')) return null;
        const pin = document.querySelector<HTMLElement>('[data-regia-full] [data-follow-pin]');
        if (!pin) return null;
        const r = pin.getBoundingClientRect();
        const behind = Array.from(pin.parentElement?.querySelectorAll<HTMLElement>('[data-line]') ?? []).filter((l) => {
          if (pin.contains(l)) return false;
          const b = l.getBoundingClientRect();
          return b.top < r.bottom - 2 && b.bottom > r.top + 2;
        });
        if (!behind.length) return null;
        const hits: string[] = [];
        for (const fx of [0.02, 0.1, 0.25, 0.5, 0.75]) {
          for (const fy of [0.2, 0.5, 0.8]) {
            const top = document.elementsFromPoint(r.left + r.width * fx, r.top + r.height * fy)[0];
            if (top && !pin.contains(top)) hits.push(`${top.tagName.toLowerCase()} "${(top.textContent ?? '').trim().slice(0, 20)}"`);
          }
        }
        behind.forEach((l) => l.setAttribute('data-e2e-behind', ''));
        return { clip: { x: r.left, y: r.top, width: r.width, height: r.height }, hits, line: (behind[0].textContent ?? '').trim().slice(0, 24) };
      });
      if (!probe) continue;
      sawStuck++;
      for (const h of probe.hits) note(`under ${h}, not the stuck row`);
      const shot = () => app.page.screenshot({ clip: probe.clip, animations: 'disabled', caret: 'hide' });
      const a = await shot();
      await app.page.evaluate(() => document.querySelectorAll<HTMLElement>('[data-e2e-behind]').forEach((l) => (l.style.visibility = 'hidden')));
      const hidden = await shot();
      await app.page.evaluate(() => document.querySelectorAll<HTMLElement>('[data-e2e-behind]').forEach((l) => (l.style.visibility = '')));
      const c = await shot();
      await app.page.evaluate(() => document.querySelectorAll('[data-e2e-behind]').forEach((l) => l.removeAttribute('data-e2e-behind')));
      if (a.equals(c) && !a.equals(hidden)) note(`"${probe.line}" paints over the stuck row`);
    }
    expect(sawStuck, 'the verse row stuck over the lines before it, at some point').toBeGreaterThan(2);
    expect(Array.from(bad.entries()).filter(([, n]) => n >= 2).map(([w, n]) => `${w} ×${n}`), 'the stuck chord row is drawn over').toEqual([]);
  });

  test('the admin plays a song out of order on the Regia: a member jumps to it, sees it playing, and loads no audio', async ({ app }) => {
    test.slow();
    test.skip(isLaptop(), 'in Laptop pose the stage manager is on the two halves: the Live v2 cases above');
    const title = SEED.gigToday;
    const audioRequests: string[] = [];
    await app.page.context().route('**/regia-e2e/**', (route) => {
      audioRequests.push(route.request().url());
      return route.fulfill({ status: 200, contentType: 'audio/wav', body: silentWav(), headers: { 'access-control-allow-origin': '*' } });
    });
    await openWith(app, (db) => {
      db.songs.forEach((s, i) => {
        s.audio_url = `https://media.example/regia-e2e/${i}.wav`;
        // With no tempo there is nothing to count or to stop: its recording alone plays, and pauses.
        if (s.title === 'Uptown Funk') s.bpm = null;
      });
    });

    // The Regia: the admin's device (the one wired to the mixer).
    await openEvent(app, title);
    await openLive(app, 'gig', title);
    const stage = liveDialog(app, 'gig', title);
    await (await liveControl(app, stage, 'Stage manager: play audio here')).click();
    const bar = stage.getByRole('region', { name: app.t('Stage manager') });
    await expect(bar).toBeVisible();
    // Every song of tonight's set (from the seed, not a number to keep in step).
    const seeded = await app.readDb();
    const setId = seeded.events.find((e) => e.title === title)?.setlist_id;
    const inSet = seeded.setlist_songs.filter((s) => s.setlist_id === setId).length;
    await expect(bar.getByText(app.t('Audio ready {ready}/{total}', { ready: inSet, total: inSet }))).toBeVisible({ timeout: 20_000 });
    await app.check('Stage mode, Regia on');

    // A member's device, opened after.
    await becomeMember(app);
    const { page, other } = await secondDevice(app);
    const memberAudio: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('regia-e2e')) memberAudio.push(r.url());
    });
    await page.goto('/');
    await expect(page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
    await settle(page);
    await openEvent(other, title);
    await openLive(other, 'gig', title);
    await expectSong(page, 'Superstition');
    // No Regia controls on a member's device.
    await expect(liveDialog(other, 'gig', title).getByRole('button', { name: app.t('Stage manager: play audio here') })).toHaveCount(0);

    // Cue the fourth song on the stage manager's screen: only that screen moves.
    const full = regiaFull(app);
    const list = await regiaList(app);
    await list.getByRole('button', { name: app.t('Cue {title}', { title: 'Uptown Funk' }) }).click();
    await expect(regiaTitle(app)).toHaveText(/^Uptown Funk$/i);
    await expectSong(page, 'Superstition');
    // Play in sync (out of order): the band jumps to it.
    await full.getByRole('button', { name: new RegExp(`^${app.t('Play in sync')}`) }).click();
    await expect(regiaMain(app)).toHaveAttribute('data-state', 'pause', { timeout: 15_000 });
    await expectSong(page, 'Uptown Funk');
    // Where the track is, in the member's big button (a row over the song would push the words down).
    await expect(liveTransport(page).locator('[data-v2-track]')).toContainText(app.t('Track + band'), { timeout: 15_000 });

    // Pause on the Regia: the member's phone says so.
    // (For half a second after the buttons change no tap counts, as below: a quick machine taps inside it.)
    await app.page.waitForTimeout(700);
    await regiaMain(app).click();
    await expect(liveTransport(page).locator('[data-v2-track]')).toContainText(app.t('Paused'), { timeout: 15_000 });

    // The row's own Play, on a song with a tempo: the band's count, and everyone goes there. Stop, held, ends it for everyone.
    // (For half a second after Pause no tap counts: STRAY_MS in useNoStrayTaps.)
    await app.page.waitForTimeout(700);
    await (await regiaList(app)).getByRole('button', { name: app.t('Play {title}', { title: 'Valerie' }), exact: true }).click();
    await expectSong(page, 'Valerie');
    await expect(liveTransport(page).locator('[data-v2-track]')).toContainText(app.t('Track + band'), { timeout: 20_000 });
    await expect(regiaMain(app)).toHaveAttribute('data-state', 'going');
    await regiaStop(app).click();
    await expect(regiaMain(app)).toHaveAttribute('data-state', 'going');
    await regiaStop(app).click({ delay: 1000 });
    await expect(full.getByRole('button', { name: new RegExp(`^${app.t('Play in sync')}`) })).toBeVisible();
    await expect(liveTransport(page).locator('[data-v2-track]').filter({ hasText: app.t('Track + band') })).toHaveCount(0, { timeout: 15_000 });

    expect(audioRequests.length).toBeGreaterThan(0);
    expect(memberAudio).toEqual([]);
    await page.close();
  });

  test('a song off the setlist: added right after the current one, everyone sees it', async ({ app }) => {
    test.slow();
    test.skip(isLaptop(), 'in Laptop pose the stage manager is on the two halves: the Live v2 cases above');
    const title = SEED.gigToday;
    await app.page.context().route('**/regia-e2e/**', (route) =>
      route.fulfill({ status: 200, contentType: 'audio/wav', body: silentWav(), headers: { 'access-control-allow-origin': '*' } }),
    );
    await openWith(app, (db) => {
      db.songs.forEach((s, i) => {
        s.audio_url = `https://media.example/regia-e2e/${i}.wav`;
      });
    });
    await openEvent(app, title);
    await openLive(app, 'gig', title);
    const stage = liveDialog(app, 'gig', title);
    await (await liveControl(app, stage, 'Stage manager: play audio here')).click();
    await (await regiaList(app)).getByRole('button', { name: app.t('Play a song not in the setlist') }).click();
    const sheet = app.page.getByRole('dialog', { name: app.t('Play a song not in the setlist') });
    await sheet.getByRole('searchbox', { name: app.t('Search songs') }).fill('Rehab');
    await sheet.getByRole('button', { name: /Rehab/ }).click();
    await expect(sheet).toHaveCount(0);
    await expectSong(app.page, 'Rehab');
    // It plays at once: Back to Live asks first.
    await expect(regiaStop(app)).toBeEnabled({ timeout: 15_000 });
    await regiaBackToLive(app, true);
    await openSetlistView(app);
    // Right after the first song: second in the list.
    const rows = setlistRows(app, stage);
    await expect(rows.nth(1)).toContainText('Rehab', { timeout: 15_000 });
  });
});
