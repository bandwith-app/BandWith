import { test, expect, type App } from '../fixtures';
import { openEvent, systemBack, SEED, fullScreenOf } from '../support/flows';
import { openWith } from '../support/rehearsal';
import { exitLive, expectSong, liveTransport } from '../support/live';

/**
 * Real full screen for gig Stage mode and rehearsal Live mode
 * (src/lib/stageChrome.ts), asked by the band after rehearsals: one tap hides
 * the app's chrome (Duo rail, list pane, nav) and the system bars, and Exit
 * full screen or system Back leaves it. With lyrics or charts in the setlist
 * Live opens on the song and full screen keeps it, with its own controls; the
 * chrome-less setlist below is for setlists with none. Every chart draws its markers as named symbols
 * (src/lib/musicSymbols.ts), never raw "%", "{" or "N1".
 */

const isLaptop = () => test.info().project.name === 'duo-laptop';

const liveDialog = (app: App, kind: 'gig' | 'rehearsal', title: string) =>
  app.page.getByRole('dialog', { name: app.t('Live: {title}', { title }) });

async function openLive(app: App, kind: 'gig' | 'rehearsal', title: string) {
  await app.button('Open Live', { exact: true }).first().click();
  await expect(liveDialog(app, kind, title)).toBeAttached();
  await app.settle();
}

const isFull = (app: App) => app.page.evaluate(() => document.documentElement.hasAttribute('data-bw-stage-full'));

/** Live has the whole screen since it opens: no bar, no rail and no list of the app beside it, in both panes. */
async function expectWholeScreen(app: App, kind: 'gig' | 'rehearsal', title: string) {
  await expect.poll(() => isFull(app)).toBe(true);
  await expect(app.page.locator('.bw-duo-rail').filter({ visible: true })).toHaveCount(0);
  await expect(app.page.locator('.bw-nav-bar').filter({ visible: true })).toHaveCount(0);
  const vp = app.page.viewportSize()!;
  const box = (await liveDialog(app, kind, title).boundingBox())!;
  expect(box.x).toBeLessThanOrEqual(1);
  expect(box.width).toBeGreaterThanOrEqual(vp.width - 1);
}

/** The Full screen choice (the device's own bars too): a switch in Options on a phone, a button beside Exit elsewhere. */
async function expectChosen(app: App, on: boolean) {
  const own = app.button('Exit full screen', { exact: true }).or(app.button('Full screen', { exact: true }));
  if (await own.count()) {
    const button = own.last();
    await expect(button).toHaveAccessibleName(app.t(on ? 'Exit full screen' : 'Full screen'));
    await expect(button).toBeInViewport({ ratio: 1 });
    const band = (test.info().project.use as { duo?: { foldBand?: { top: number; bottom: number } } | null }).duo?.foldBand;
    if (band) {
      const b = (await button.boundingBox())!;
      expect(b.y + b.height <= band.top || b.y >= band.bottom, 'the Full screen button sits off the fold').toBe(true);
    }
    return;
  }
  const row = await fullScreenOf(app);
  if (on) await expect(row).toBeChecked();
  else await expect(row).not.toBeChecked();
  await app.page.keyboard.press('Escape');
  await app.settle();
}

/** Presses it, wherever it is on this device. */
async function pressFullScreen(app: App) {
  const own = app.button('Exit full screen', { exact: true });
  await ((await own.count()) ? own.last() : await fullScreenOf(app)).click();
  await app.settle();
}

test.describe('Stage and Live mode full screen', () => {
  test.use({ autoOpen: false });

  test('@smoke a setlist with nothing to read: Live has the whole screen, Full screen turns on and off, system Back leaves it first, and the choice is remembered', async ({ app }) => {
    test.slow();
    // With lyrics or a chart, Live is the song's own screen (the next case). The demo's
    // closing original has lyrics, so they come off here.
    await openWith(app, (db) => {
      for (const s of db.songs) if (s.title === 'Last Train to Bay Ridge') s.lyrics = null;
    });
    await openEvent(app, SEED.gigToday);
    await openLive(app, 'gig', SEED.gigToday);
    await expectWholeScreen(app, 'gig', SEED.gigToday);
    await expectChosen(app, false);

    await pressFullScreen(app);
    await expectWholeScreen(app, 'gig', SEED.gigToday);
    await expectChosen(app, true);
    // The setlist and Prev / Next keep working.
    const live = liveDialog(app, 'gig', SEED.gigToday);
    await expect(live.getByText('Superstition', { exact: true }).filter({ visible: true }).first()).toBeVisible();
    await expect(live.getByRole('button', { name: app.t('Next song'), exact: true }).filter({ visible: true }).last()).toBeInViewport({ ratio: 1 });
    await app.check('gig Stage mode, full screen');

    // System Back leaves full screen, not Stage mode.
    await systemBack(app);
    await app.settle();
    await expect(live).toBeAttached();
    await expectChosen(app, false);

    // Exit closes Stage mode; opened again, it comes back full screen.
    await pressFullScreen(app);
    await expectChosen(app, true);
    await exitLive(app);
    await expect(live).toHaveCount(0);
    await openLive(app, 'gig', SEED.gigToday);
    await expectWholeScreen(app, 'gig', SEED.gigToday);
    await expectChosen(app, true);
    // The button leaves it too.
    await pressFullScreen(app);
    await expect(live).toBeAttached();
    await expectChosen(app, false);
    await app.check('gig Stage mode, full screen left');
  });

  test('@smoke rehearsal Live mode, in the song view and full screen: the chart draws named symbols, no raw markers', async ({ app }) => {
    test.slow();
    await openWith(app, (db, ids) => {
      const reh = ids.byTitle('Weekly rehearsal');
      const song = db.songs.find((s) => s.title === 'Harbor Lights')!;
      // Made-up chart with every kind of symbol.
      song.chord_chart = {
        v: 1, source: 'ireal', title: 'Harbor Lights', key: 'G', bpm: 88, time: '4/4',
        sections: [
          { label: 'A', bars: [{ chords: ['G^7'], repeatStart: true, segno: true }, { chords: ['%'] }, { chords: ['E-7', 'A7'], ending: 1, repeatEnd: true }, { chords: ['C', '/', '/', '/'], ending: 2, fermata: true }] },
          { label: 'B', bars: [{ chords: ['%%'], span: 2, time: '3/4' }, { chords: ['N.C.'], text: 'D.S. al Coda' }, { chords: ['D7'], coda: true, text: '3x' }, { chords: ['G6'], final: true, text: 'Fine' }] },
        ],
      };
      const list = '20000000-0000-4000-8000-000000000990';
      db.setlists.push({
        id: list, band_id: reh.band_id, name: 'Weekly focus', description: null, is_template: false, song_count: 2,
        total_duration_seconds: 400, created_by: ids.me, created_at: reh.created_at, updated_at: reh.created_at,
      });
      ['Harbor Lights', 'Paper Boats'].forEach((title, i) =>
        db.setlist_songs.push({
          id: `20000000-0000-4000-8000-00000000099${i + 1}`, setlist_id: list, song_id: db.songs.find((s) => s.title === title)!.id,
          position: i + 1, set_number: 1, notes: null, created_at: reh.created_at,
        }),
      );
      reh.setlist_id = list;
    });
    await app.page.evaluate(() => localStorage.setItem('bw-song-view', 'structure'));
    await openEvent(app, SEED.rehearsalTomorrow);
    await openLive(app, 'rehearsal', SEED.rehearsalTomorrow);

    // The chart in the song view (with its legend)…
    await expectSong(app.page, 'Harbor Lights');
    // (In Laptop pose a copy lies under the two halves: the last one is on top.)
    const chart = app.page.locator('[data-chart-grid]').filter({ visible: true }).last();
    await expect(chart).toBeVisible();
    // On a short screen (a phone sideways) the chart still gets room: scroll to it and it is on screen.
    await chart.scrollIntoViewIfNeeded();
    await expect(chart).toBeInViewport();
    const sheet = chart.locator('xpath=ancestor::div[.//h3][1]/..');
    for (const name of ['Repeat start', 'Repeat end', 'Segno', 'Coda', 'Repeat the previous bar', 'Repeat the previous two bars', 'No chord', 'Fermata: hold', 'Final bar line']) {
      await expect(sheet.getByRole('img', { name: app.t(name), exact: true }).first()).toBeAttached();
    }
    await expect(sheet.getByRole('img', { name: app.t('Ending {n}', { n: 2 }), exact: true }).first()).toBeAttached();
    const text = (await sheet.innerText()).replace(/\s+/g, ' ');
    expect(text).not.toMatch(/%|[{}<>]|\bN[12]\b|\bSegno\b/);
    await app.check('rehearsal Live mode, chart');

    // The legend: every symbol sits beside its meaning, never on top of it
    // ("D.C. al Coda" is wider than an icon). The Laptop pose's upright half is
    // read at a glance and has none (showLegend={false}).
    if (!isLaptop()) {
      await sheet.getByText(app.t('What the symbols mean'), { exact: true }).first().click();
      await expect(sheet.getByRole('definition').first()).toBeVisible();
      const overlaps = await sheet.locator('dl').first().evaluate((dl) => {
        const bad: string[] = [];
        dl.querySelectorAll('dt').forEach((dt) => {
          const dd = dt.nextElementSibling as HTMLElement;
          const a = (dt.firstElementChild || dt).getBoundingClientRect();
          if (!dd || a.width === 0) bad.push(`${dd?.textContent}: nothing drawn`);
          else if (a.right > dd.getBoundingClientRect().left + 1) bad.push(`${dd.textContent}: overlaps`);
        });
        return bad;
      });
      expect(overlaps).toEqual([]);
    }

    // …and full screen: the same song, the same named symbols, the transport still there.
    await (await fullScreenOf(app)).click();
    await app.settle();
    await expect.poll(() => isFull(app)).toBe(true);
    await app.page.getByRole('dialog', { name: app.t('Options') }).getByRole('button', { name: app.t('Close'), exact: true }).click();
    await app.settle();
    await expect(app.page.locator('.bw-duo-rail').filter({ visible: true })).toHaveCount(0);
    await expect(app.page.locator('.bw-nav-bar').filter({ visible: true })).toHaveCount(0);
    await expect(liveTransport(app.page)).toBeInViewport({ ratio: 1 });
    await expectSong(app.page, 'Harbor Lights');
    const full = app.page.locator('[data-stage-song-body], [data-v2-laptop-song]').filter({ visible: true }).last();
    const fullChart = full.locator('[data-chart-grid]').first();
    await expect(fullChart).toBeVisible();
    for (const name of ['Repeat start', 'Segno', 'Coda', 'No chord']) {
      await expect(full.getByRole('img', { name: app.t(name), exact: true }).first()).toBeAttached();
    }
    // (Without the legend's own words: open since before, it says what each symbol is, "Segno" among them.)
    const words = await full.evaluate((el) => {
      const legend = Array.from(el.querySelectorAll<HTMLElement>('dl')).map((d) => d.innerText);
      return legend.reduce((all, l) => all.replace(l, ' '), (el as HTMLElement).innerText).replace(/\s+/g, ' ');
    });
    expect(words).not.toMatch(/%|[{}<>]|\bN[12]\b|\bSegno\b/);
    await app.check('rehearsal Live mode, full screen chart');

    // System Back leaves full screen, not Live: the switch in Options says so.
    await systemBack(app);
    await app.settle();
    await expectSong(app.page, 'Harbor Lights');
    await expect(await fullScreenOf(app)).not.toBeChecked();
  });
});
