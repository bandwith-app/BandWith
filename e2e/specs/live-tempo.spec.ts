import type { Page } from '@playwright/test';
import { test, expect, closeUrgentPopup, type App } from '../fixtures';
import { hubRow, openHub } from '../support/hub';
import { escapeRe, liveOptions, openEvent, SEED } from '../support/flows';
import { settle } from '../support/settle';
import { pressItself, tabScreenUp, type TabName } from '../support/tabs';
import { openLiveSteps, saveSongSection } from '../support/songs';

/**
 * Live mode: Follow the tempo and the count-in (plan live-offline-and-tempo
 * §4, §6). The song form's live fields (migration 171), the count-in on
 * every phone, every meter, and the playhead.
 */


/** Repertoire → the song's page → its Editor on Timing (block 3; Get ready for Live before). */
async function openLive(app: App, title: string) {
  // The hub's Repertoire row ("Repertoire: 17 songs…"), not Home's quick action behind it.
  await openHub(app);
  await hubRow(app, 'Repertoire').click();
  await app.settle();
  return openLiveSteps(app, title);
}

test.describe('Song page: live mode fields', () => {
  test('@smoke time signature, 2 bars of count-in, a pickup and the backing track are saved with the song', async ({ app }) => {
    await openLive(app, 'Harbor Lights');
    // The chart is in 4/4: that is the pick until another one is chosen.
    const ts = (time: string) => app.page.getByRole('button', { name: app.t('Time signature {time}', { time }), exact: true });
    await expect(ts('4/4')).toHaveAttribute('aria-pressed', 'true');
    await expect(app.page.getByText(app.t('From the chord chart.'))).toBeVisible();
    await ts('6/8').click();
    await app.page.getByRole('button', { name: app.t('2 bars'), exact: true }).click();
    await app.button('One beat earlier', { exact: true }).click();
    await expect(app.page.getByText(app.t('First note on beat {n}', { n: 2 }))).toBeVisible();
    // How you play it: the band alone, or with a track.
    await app.page.getByRole('tablist', { name: app.t('How you play it') }).getByRole('tab', { name: app.t('With a track'), exact: true }).click();
    await app.check('song editor, Timing');

    // One Save for the song (case 41).
    await saveSongSection(app);
    await expect.poll(async () => (await app.readDb()).songs.find((s) => s.title === 'Harbor Lights')).toMatchObject({
      time_signature: '6/8',
      count_in_bars: 2,
      pickup_beats: 1,
      backing_track: true,
    });
  });
});

// ---------------------------------------------------------------------------
// Count-in (plan §6): the leader's Count in, on every phone.

/** Gives Rooftop Session's first song (Superstition) a tempo, meter and count-in, and the band a direction. */
async function openWithCount(app: App, song: { bpm: number; time: string; bars?: number; pickup?: number; backing?: boolean }, style: 'down' | 'up' = 'down') {
  const { page } = app;
  await page.goto('/');
  await expect(page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => !!localStorage.getItem('bw-demo-db-v7')), { timeout: 30_000 }).toBe(true);
  await page.evaluate(
    ({ song, style }) => {
      const k = 'bw-demo-db-v7';
      const db = JSON.parse(localStorage.getItem(k) || '{}');
      const s = db.songs.find((x: { title: string }) => x.title === 'Superstition');
      Object.assign(s, { bpm: song.bpm, time_signature: song.time, count_in_bars: song.bars ?? 1, pickup_beats: song.pickup ?? 0, backing_track: !!song.backing });
      for (const b of db.bands) b.count_in_style = style;
      localStorage.setItem(k, JSON.stringify(db));
    },
    { song, style },
  );
  await app.open();
}

/**
 * Records every number the countdown shows: when it went up (`at`) and the
 * moment of its beat on this phone's clock (`beat`, the number's data-at), both
 * in ms since epoch. The beat is the app's timing; `at` also holds the
 * browser's frame rate (a CI runner paints WebKit in software, a few frames a
 * second while the count runs), so tempo and "same moment" are checked on the
 * beat, and `at` only has to fall inside its own beat.
 */
type Shown = { text: string; at: number; beat: number };
const recordCount = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __count: Shown[] };
    w.__count = [];
    new MutationObserver(() => {
      const el = document.querySelector<HTMLElement>('[data-testid="countin-number"]');
      const text = el?.textContent ?? '';
      const last = w.__count[w.__count.length - 1];
      if (text && last?.text !== text) w.__count.push({ text, at: performance.timeOrigin + performance.now(), beat: Number(el?.dataset.at) });
    }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['data-at'] });
  });
const counted = (page: Page) => page.evaluate(() => (window as unknown as { __count: Shown[] }).__count);

/** Each number went up on its beat or after it (the next frame), never before it, and before the next beat. */
const onItsBeat = (seen: Shown[]) =>
  seen.forEach((s, i) => {
    expect(s.at, `${s.text} before its beat`).toBeGreaterThanOrEqual(s.beat - 2);
    if (seen[i + 1]) expect(s.at, `${s.text} after the next beat`).toBeLessThan(seen[i + 1].beat + 2);
  });

const countDialog = (page: Page, app: App) => page.getByRole('dialog', { name: app.t('Count-in · {title}', { title: 'Superstition' }) });

/** Open Stage mode on the gig of tonight (the leader's: the demo user is an admin). */
async function openStage(app: App) {
  await openEvent(app, SEED.gigToday);
  await app.button('Open Live', { exact: true }).first().click();
  await app.settle();
}

/** The Count in button on screen (Stage mode's, or the floor wedge's in Laptop pose). */
async function countIn(app: App) {
  const buttons = app.page.getByRole('button', { name: app.t('Count in the band'), exact: true });
  await expect(buttons.first()).toBeAttached();
  // The floor wedge covers Stage mode in Laptop pose: its own button is the last one.
  await buttons.last().click();
}

const METERS: { time: string; bpm: number; labels: string[]; ms: number }[] = [
  { time: '4/4', bpm: 120, labels: ['4', '3', '2', '1'], ms: 500 },
  { time: '3/4', bpm: 120, labels: ['3', '2', '1'], ms: 500 },
  { time: '2/4', bpm: 120, labels: ['2', '1'], ms: 500 },
  { time: '5/4', bpm: 150, labels: ['5', '4', '3', '2', '1'], ms: 400 },
  // Compound: the BPM is the dotted beat.
  { time: '6/8', bpm: 80, labels: ['2', '1'], ms: 750 },
  { time: '12/8', bpm: 100, labels: ['4', '3', '2', '1'], ms: 600 },
  // Odd: 2+2+3 eighths at quarter = 120 → 500, 500, 750 ms.
  { time: '7/8', bpm: 120, labels: ['3', '2', '1'], ms: 500 },
];

test.describe('Count-in: every meter', () => {
  test.use({ autoOpen: false });
  for (const m of METERS) {
    test(`${m.time}: ${m.labels.join(' ')} GO, in tempo`, async ({ app }) => {
      await openWithCount(app, { bpm: m.bpm, time: m.time });
      await openStage(app);
      await recordCount(app.page);
      await countIn(app);
      await expect(countDialog(app.page, app)).toBeVisible();
      await expect(countDialog(app.page, app)).toBeHidden({ timeout: 15_000 });
      const seen = await counted(app.page);
      expect(seen.map((s) => s.text)).toEqual([...m.labels, app.t('GO')]);
      // A beat apart (the first beats; 7/8's last one is the long one), to the millisecond.
      const gaps = seen.slice(1).map((s, i) => s.beat - seen[i].beat);
      for (const gap of gaps.slice(0, m.time === '7/8' ? 2 : gaps.length)) expect(Math.abs(gap - m.ms)).toBeLessThanOrEqual(2);
      if (m.time === '7/8') expect(Math.abs(gaps[2] - 750)).toBeLessThanOrEqual(2);
      onItsBeat(seen);
    });
  }

  test('two bars (the first in half time), a pickup, and the band counting up', async ({ app }) => {
    await openWithCount(app, { bpm: 150, time: '4/4', bars: 2, pickup: 1 }, 'up');
    await openStage(app);
    await recordCount(app.page);
    await countIn(app);
    await expect(countDialog(app.page, app)).toBeHidden({ timeout: 15_000 });
    // 1 — 2 — (half time), 1 2 3, GO on the 4 (the pickup).
    expect((await counted(app.page)).map((s) => s.text)).toEqual(['1', '2', '1', '2', '3', app.t('GO')]);
  });

  test('@smoke a backing-track song: no Count in, but Count-in options still counts in anyway (Laptop pose: the wedge’s own)', async ({ app }) => {
    await openWithCount(app, { bpm: 120, time: '4/4', backing: true });
    await openStage(app);
    await expect(app.page.getByRole('button', { name: app.t('Count in the band'), exact: true })).toHaveCount(0);
    // The one on top: the floor wedge covers Stage mode's setlist row in Laptop pose.
    // 2.0: in Live's Options, "Count in anyway" right there; the wedge keeps its count-in sheet.
    if (await app.page.getByRole('button', { name: app.t('Count-in options'), exact: true }).filter({ visible: true }).count()) {
      await app.page.getByRole('button', { name: app.t('Count-in options'), exact: true }).last().click();
    } else await liveOptions(app, app.page.locator('[data-bw-stage]')).click();
    // Nothing on the fold (Laptop pose: the title on the Display, the options on the Deck).
    await app.check('count-in options, backing-track song');
    await app.page.getByRole('button', { name: app.t('Count in anyway'), exact: true }).click();
    await expect(countDialog(app.page, app)).toBeVisible();
    await expect(countDialog(app.page, app)).toBeHidden({ timeout: 15_000 });
  });
});

test.describe('Count-in on two devices, one clock', () => {
  test.use({ autoOpen: false });

  test('@smoke the leader counts in: the member’s phone shows the same count at the same moment; Stop ends it on both', async ({ app }) => {
    test.slow();
    await openWithCount(app, { bpm: 90, time: '3/4' });
    await openStage(app);
    // A member's phone, Stage mode open on the same gig.
    await becomeMember(app);
    const { page, other } = await secondDevice(app);
    await page.goto('/');
    await expect(page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
    await settle(page);
    await openEvent(other, SEED.gigToday);
    await other.button('Open Live', { exact: true }).first().click();
    await settle(page);
    // Members don't count in; the leader does.
    await expect(page.getByRole('button', { name: app.t('Count in the band'), exact: true })).toHaveCount(0);
    await recordCount(app.page);
    await recordCount(page);
    await countIn(app);
    await expect(countDialog(page, app)).toBeVisible({ timeout: 5_000 });
    await expect(countDialog(app.page, app)).toBeHidden({ timeout: 15_000 });
    await expect(countDialog(page, app)).toBeHidden({ timeout: 5_000 });
    const lead = await counted(app.page);
    const member = await counted(page);
    const want = ['3', '2', '1', app.t('GO')];
    expect(lead.map((s) => s.text)).toEqual(want);
    expect(member.map((s) => s.text)).toEqual(want);
    // Same machine, one clock: each beat at the same moment on both phones (the
    // member's through its clock offset), and each number up on its own beat.
    lead.forEach((s, i) => expect(Math.abs(s.beat - member[i].beat)).toBeLessThan(120));
    onItsBeat(lead);
    onItsBeat(member);

    // Stop during the count: gone on both.
    await countIn(app);
    await expect(countDialog(page, app)).toBeVisible({ timeout: 5_000 });
    // The leader's one Stop is the transport's (the floor wedge's is on the Deck).
    await app.page.getByRole('button', { name: app.t('Stop the count-in'), exact: true }).filter({ visible: true }).last().click();
    await expect(countDialog(app.page, app)).toBeHidden();
    await expect(countDialog(page, app)).toBeHidden({ timeout: 5_000 });
    await page.close();
  });
});

/** A second device of the band, in the same browser (the demo's live channel is a BroadcastChannel). */
async function secondDevice(app: App): Promise<{ page: Page; other: App }> {
  const page = await app.page.context().newPage();
  await page.addLocatorHandler(page.getByRole('button', { name: app.t('Dismiss alert'), exact: true }), closeUrgentPopup);
  await page.addLocatorHandler(page.getByRole('button', { name: app.t('Close tour'), exact: true }), (b) => b.click());
  const other = {
    ...app,
    page,
    settle: () => settle(page),
    tab: async (name: TabName) => {
      await pressItself(page.getByRole('button', { name: app.t(name), exact: true }).first());
      await tabScreenUp(page, app.t, name);
      await settle(page);
    },
    button: (source: string, opts: { exact?: boolean } = {}) =>
      page.getByRole('button', { name: app.t(source), exact: opts.exact ?? false }).filter({ visible: true }),
  } as unknown as App;
  return { page, other };
}

/** The demo user becomes a member in the shared demo database (read by tabs loaded after this). */
const becomeMember = (app: App) =>
  app.page.evaluate(() => {
    const k = 'bw-demo-db-v7';
    const d = JSON.parse(localStorage.getItem(k) || '{}');
    for (const m of d.band_members || []) if (m.user_id === '10000001-0000-4000-8000-000000000001') m.role = 'member';
    localStorage.setItem(k, JSON.stringify(d));
  });
