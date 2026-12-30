import { test, expect, type App } from '../fixtures';
import { brokenWords, cutText, largeText } from '../support/largeText';
import { setBandPlan, switchPlansOn } from '../support/plans';
import { nearTheEnd, openSetlist, playing, pressPlay, serveTrack, setlistOf, steadyClock } from '../support/practice';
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
  // It has all of the editor's room: as a column over half of it, on a tablet and a computer, it cut the editor's buttons.
  const [over, under] = await Promise.all([track.boundingBox(), songPage(app).boundingBox()]);
  expect([over!.x, over!.width].map(Math.round)).toEqual([under!.x, under!.width].map(Math.round));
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

test('@smoke “Not in time” brings the moving of the 1 into sight, in hand', async ({ app }) => {
  // The song says the file's tempo: nothing is asked before the answer.
  await app.editDb((db) => {
    db.songs.find((s) => s.title === 'Paper Boats')!.bpm = 120;
  });
  const editor = await edit(app, 'Paper Boats');
  const [picker] = await Promise.all([app.page.waitForEvent('filechooser'), editor.getByRole('button', { name: new RegExp(`^${app.t('Add a backing track')}`) }).click()]);
  await picker.setFiles({ name: 'paper-boats-track.wav', mimeType: 'audio/wav', buffer: bandTrack() });
  await expect(editor.getByTestId('slot-track')).toBeVisible();
  const track = await openTrack(app);
  await expect(track.locator('[data-can-be-wrong]')).toBeVisible();
  // Where Pickup was, without opening anything.
  await expect(track.locator('[data-move-one]')).toBeVisible();
  await say(app, track, 'Not in time').click();
  const one = track.locator('[data-move-one]');
  await expect(one).toBeFocused();
  // Its first control whole on the screen, not under the head.
  const later = one.getByRole('button', { name: app.t('One beat later'), exact: true });
  await expect(later).toBeInViewport({ ratio: 1 });
  await expect.poll(() => inReach(later)).toBe(true);
  await app.check('Track: moving the 1');
  // The BPM, the other answer, right under it; in sight too where both fit (not on a closed Duo or a phone on its side).
  const slower = track.getByRole('button', { name: app.t('Slower by 1'), exact: true });
  const card = (await one.boundingBox())!;
  const tempo = (await track.locator('[data-tempo="0"]').boundingBox())!;
  expect(tempo.y - (card.y + card.height)).toBeLessThan(40);
  const foot = (await slower.boundingBox())!;
  if (foot.y + foot.height - card.y < app.page.viewportSize()!.height / 2) await expect(slower).toBeInViewport({ ratio: 1 });
  else {
    await slower.scrollIntoViewIfNeeded();
    await expect(slower).toBeInViewport({ ratio: 1 });
  }
  // No tap is silent, and the click that plays moves with it.
  const at = one.locator('[aria-live]').first();
  const was = await at.innerText();
  await track.getByRole('button', { name: app.t('Play'), exact: true }).first().click();
  const flag = track.getByRole('button', { name: app.t('The 1. The arrow keys move it'), exact: true });
  const there = (await flag.getAttribute('style'))!;
  await later.click();
  await expect(at).not.toHaveText(was);
  await expect(later).toBeInViewport({ ratio: 1 });
  // The 1 moves on the song's drawing too, the bars with it, and one Undo puts it back.
  await expect(flag).not.toHaveAttribute('style', there);
  await track.getByRole('button', { name: app.t('Undo'), exact: true }).click();
  await expect(flag).toHaveAttribute('style', there);
  await expect(at).toHaveText(was);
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

test('in a setlist: a song ends and the next one starts; off in its Options or on the song’s row, it doesn’t', async ({ app }) => {
  test.slow();
  await serveTrack(app);
  await setlistOf(app, 'Rooftop set', ['Ferry Lights', 'Valerie'], (of) => {
    of('Valerie').audio_url = of('Ferry Lights').audio_url;
    of('Ferry Lights').backing_track = true;
  });
  for (const off of [null, 'song', 'setlist']) {
    const goesOn = !off;
    const panel = await openSetlist(app, 'Rooftop set');
    // On the row of a song with a backing track, a small switch; never on the last one's (Antonio, Dec 29).
    const row = panel.getByRole('switch');
    await expect(row).toHaveCount(1);
    // Kept on this device: the last time round it still waits.
    await expect(row).toHaveAttribute('aria-checked', String(off !== 'setlist'));
    if (off === 'song') {
      await row.click();
      await expect(row).toHaveAttribute('aria-checked', 'false');
      await app.check('Setlist: after one song, the next waits');
    }
    if (off === 'setlist') {
      await panel.getByRole('button', { name: app.t('Options'), exact: true }).click();
      const its = app.page.getByRole('switch', { name: app.t('Next song starts by itself') });
      await expect(its).toHaveAttribute('aria-checked', 'true');
      await its.click();
      await expect(its).toHaveAttribute('aria-checked', 'false');
      await app.check('Setlist: Options, the next song waits');
      await app.page.keyboard.press('Escape');
      await expect(its).toHaveCount(0);
      await expect(row).toHaveAttribute('aria-checked', 'false');
    }
    // The recording's clock is the test's: real audio stalls at random on headless Linux (CI #708).
    await steadyClock(app);
    await panel.getByRole('button', { name: app.t('Play setlist'), exact: true }).click();
    await playing(app);
    await nearTheEnd(app);
    const place = songPage(app).locator('[data-set-place]').first();
    if (goesOn) {
      await expect(place).toContainText(app.t('{n} of {total}', { n: 2, total: 2 }), { timeout: 20_000 });
      await playing(app);
    } else {
      await expect(pagePlay(app)).not.toHaveAttribute('data-play', 'playing', { timeout: 20_000 });
      await app.page.waitForTimeout(3000);
      await expect(place).toContainText(app.t('{n} of {total}', { n: 1, total: 2 }));
      await expect(pagePlay(app)).not.toHaveAttribute('data-play', 'playing');
    }
    await app.editDb(() => {});
  }
});

/** Whole on the screen and on top, without scrolling the page: what a thumb can reach while the song plays. */
const inReach = (it: ReturnType<App['page']['locator']>) =>
  it.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const on = (y: number) => el.contains(document.elementFromPoint(r.left + r.width / 2, y));
    return r.width > 0 && r.top >= 0 && r.bottom <= window.innerHeight + 0.5 && r.left >= -0.5 && r.right <= window.innerWidth + 0.5 && on(r.top + 3) && on(r.bottom - 3);
  });
/** The words cut on the page. Not the timeline’s: its blocks are as long as their bars, and it zooms and scrolls. */
async function cut(track: ReturnType<App['page']['locator']>) {
  await track.locator('[data-timeline]').evaluateAll((all) => all.forEach((el) => ((el as HTMLElement).style.visibility = 'hidden')));
  return cutText(track);
}
/** No file: the bars at the song’s tempo, so there is nothing to listen to first. */
async function bare(app: App) {
  await app.editDb((db) => {
    Object.assign(db.songs.find((s) => s.title === 'Paper Boats')!, { audio_url: null, bpm: 96 });
  });
  await edit(app, 'Paper Boats');
  return openTrack(app);
}
const SIZES = [
  { w: 390, h: 844, large: false },
  { w: 320, h: 568, large: false },
  { w: 844, h: 390, large: false },
  { w: 667, h: 375, large: false },
  { w: 390, h: 844, large: true },
  { w: 320, h: 640, large: true },
  { w: 844, h: 390, large: true },
];

/** Both ways of marking by ear, at the size the page is: what is asked and every button in reach. */
async function marking(app: App, track: ReturnType<App['page']['locator']>, at: string) {
  await track.locator('[data-step="sections"]').click();
  await say(app, track, 'Tap them while it plays').click();
  await app.settle();
  const reach = async (name: string, it: ReturnType<App['page']['locator']>) => expect.soft(await inReach(it), `${at}: ${name}`).toBe(true);
  const button = (key: string) => say(app, track, key);
  await reach('the question', track.locator('[data-ask]'));
  await reach('Start again', button('Start again'));
  await reach('Cancel', button('Cancel'));
  const name = track.locator('[data-names] button').first();
  await name.scrollIntoViewIfNeeded();
  await reach('a part name', name);
  await name.click();
  await reach('One back', button('One back'));
  await reach('Done', button('Done'));
  await button('Stop marking').click();
  await app.page.getByRole('button', { name: app.t('Stop marking'), exact: true }).last().click();
  await track.locator('[data-step="lyrics"]').click();
  await say(app, track, 'Tap along').click();
  await app.settle();
  await reach('the line to tap', track.locator('[data-ask]'));
  await reach('Tap', track.locator('[data-tap]'));
  await reach('Start again', button('Start again'));
  await reach('Cancel', button('Cancel'));
  expect.soft(await cut(track), `${at}: words cut while tapping`).toEqual([]);
  await button('Cancel').click();
}

test('@smoke marking by ear: the line, Tap and the ways out are always in reach', async ({ app }) => {
  const track = await bare(app);
  await marking(app, track, 'this device');
});

for (const { w, h, large } of SIZES)
  test(`marking by ear at ${w}×${h}${large ? ', large text' : ''}: everything in reach`, async ({ app }) => {
    const track = await bare(app);
    await app.page.setViewportSize({ width: w, height: h });
    if (large) await largeText(app);
    await marking(app, track, `${w}×${h}`);
  });

test('leaving the marking with taps not saved asks first', async ({ app }) => {
  const track = await bare(app);
  await track.locator('[data-step="lyrics"]').click();
  await say(app, track, 'Tap along').click();
  await track.locator('[data-tap]').click();
  for (const way of ['Stop marking', 'Cancel']) {
    await say(app, track, way).click();
    const ask = app.page.getByRole('dialog').filter({ hasText: app.t('Stop marking and lose your taps?') });
    await expect(ask).toBeVisible();
    await ask.getByRole('button', { name: app.t('Keep tapping'), exact: true }).last().click();
    await expect(track.locator('[data-tap]')).toBeVisible();
  }
  await say(app, track, 'Stop marking').click();
  await app.page.getByRole('dialog').filter({ hasText: app.t('Stop marking and lose your taps?') }).getByRole('button', { name: app.t('Stop marking'), exact: true }).click();
  await expect(track.locator('[data-tap]')).toHaveCount(0);
});

test('Free: See your plan opens in front, and closing it comes back to Track', async ({ app }) => {
  await app.editDb((db, { me }) => {
    switchPlansOn(db);
    db.plan_limits.push({ plan: 'free', key: 'click_track', value: 0 });
    setBandPlan(db, me, null);
  });
  await serveTrack(app);
  await edit(app, 'Ferry Lights');
  const page = await openTrack(app);
  await page.locator('[data-step="sound"]').click();
  await page.getByRole('tab', { name: app.t('Click on the right'), exact: true }).click();
  await app.page.getByRole('button', { name: app.t('See your plan'), exact: true }).click();
  const plan = app.page.getByTestId('plan-section').filter({ visible: true }).first();
  await expect(plan).toBeVisible();
  await expect.poll(() => inReach(plan.locator('h1, h2, h3, p').first()), 'the plan is in front').toBe(true);
  await app.page.getByRole('button', { name: app.t('Back to {name}', { name: app.t('Track') }), exact: true }).click();
  await expect(plan).toHaveCount(0);
  await expect(page.locator('[data-track]')).toHaveAttribute('data-track', 'sound');
});

for (const lang of ['en', 'it', 'es', 'fr', 'de', 'pt'] as const)
  test.describe(`at 320 in ${lang}`, () => {
    test.use({ lang });
    test('Track: nothing cut, on any step', async ({ app }) => {
      test.slow();
      await serveTrack(app);
      await app.page.setViewportSize({ width: 320, height: 640 });
      await edit(app, 'Ferry Lights');
      const track = await openTrack(app);
      for (const step of ['tempo', 'sections', 'lyrics', 'sound']) {
        const tab = track.locator(`[data-step="${step}"]`);
        if (!(await tab.count())) continue;
        await tab.click();
        await app.settle();
        expect.soft(await cut(track), `${step}: cut`).toEqual([]);
        expect.soft(await brokenWords(track), `${step}: broken words`).toEqual([]);
      }
      await track.locator('[data-step="sound"]').click();
      await track.getByRole('tab', { name: app.t('Click on the right'), exact: true }).click();
      await app.settle();
      expect.soft(await cut(track), 'click on the right: cut').toEqual([]);
    });
  });

/** Every button and field of the page can be brought whole under the thumb; the names of those that can't. */
async function outOfReach(app: App, track: ReturnType<App['page']['locator']>) {
  const out: string[] = [];
  for (const it of await track.locator('button, select, input, [role="tab"]').filter({ visible: true }).all()) {
    if (await it.isDisabled()) continue;
    // A switch or a slider is pressed by its row.
    await it.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'center' }));
    if (!(await inReach(it))) out.push((await it.getAttribute('aria-label')) || (await it.innerText()) || (await it.evaluate((el) => el.outerHTML.slice(0, 80))));
  }
  return out;
}
for (const lang of ['de', 'fr'] as const)
  test.describe(`large text at 320 in ${lang}`, () => {
    test.use({ lang });
    test('Track: nothing cut, every button in reach, on every step', async ({ app }) => {
      test.slow();
      await serveTrack(app);
      await app.page.setViewportSize({ width: 320, height: 640 });
      await edit(app, 'Ferry Lights');
      const track = await openTrack(app);
      await largeText(app);
      const look = async (what: string) => {
        await app.settle();
        expect.soft(await cut(track), `${what}: cut`).toEqual([]);
        expect.soft(await brokenWords(track.locator('[data-track]')), `${what}: broken words`).toEqual([]);
        expect.soft(await outOfReach(app, track), `${what}: out of reach`).toEqual([]);
      };
      const step = async (name: string) => {
        await track.locator(`[data-step="${name}"]`).click();
      };
      // What is under the head has room to be read: more than half of the screen.
      const room = await track.locator('[data-track]').evaluate((el) => (el.closest('.overflow-y-auto') as HTMLElement).clientHeight);
      expect.soft(room, 'room under the head').toBeGreaterThan(320);
      await step('tempo');
      await look('tempo');
      await step('sections');
      await look('sections');
      await step('lyrics');
      await look('lyrics');
      await track.locator('[data-row]').first().click();
      await look('lyrics, a line open');
      await step('sound');
      await look('sound');
      await track.getByRole('tab', { name: app.t('Click on the right'), exact: true }).click();
      await track.getByRole('button', { name: app.t('Volume'), exact: true }).click();
      await look('sound, click on the right and volumes');
    });
  });

for (const [lang, width] of [['en', 390], ['en', 372], ['de', 360], ['de', 344]] as const)
  test.describe(`Sections in ${lang} at ${width}`, () => {
    test.use({ lang });
    test('the count, its two buttons and the bin stay on one line', async ({ app }) => {
      await serveTrack(app);
      await app.page.setViewportSize({ width, height: 780 });
      await edit(app, 'Ferry Lights');
      const track = await openTrack(app);
      await track.locator('[data-step="sections"]').click();
      const rows = track.locator('[data-section]');
      await rows.first().getByRole('button').first().click();
      await app.settle();
      // The count, the minus before it, the plus and the bin after it: one middle line in every row.
      const lines = await rows.evaluateAll((all) => all.map((li) => {
        const count = li.querySelector('span.text-center')!;
        const its = [count.previousElementSibling!, count];
        for (let n = count.nextElementSibling; n; n = n.nextElementSibling) its.push(n);
        return new Set(its.map((el) => Math.round((el.getBoundingClientRect().top + el.getBoundingClientRect().bottom) / 2))).size;
      }));
      expect(lines).toEqual(lines.map(() => 1));
    });
  });

test.describe('as a member', () => {
  test.use({ role: 'member' });
  test('no Track box on the song page', async ({ app }) => {
    await openRepertoire(app);
    await openSong(app, 'Ferry Lights');
    await expect(app.page.locator('[data-editor-step="timing"]')).toHaveCount(0);
  });
});
