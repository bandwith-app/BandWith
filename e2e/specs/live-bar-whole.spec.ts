import { test, expect } from '../fixtures';
import { SEED, openEvent } from '../support/flows';
import { textZoom } from '../support/textZoom';
import { big, openLiveOn, state } from '../support/liveBand';
import { WEEKLY, isLaptop, openLive, openWithFocusSongs, timerBar } from '../support/live';

/**
 * What is read and touched on stage is whole in every language (people walk 10, Dec 31): the next chord ("B♭maj7/D" cut to
 * "B♭m…" is another chord), the words of "From the top", every button of the bar while a rehearsal is paused, and both
 * answers of "End rehearsal?".
 */
const bar = (chord: string) => ({ chords: [chord] });
const chart = {
  v: 1,
  source: 'ireal',
  title: 'Paper Boats',
  time: '4/4',
  sections: [
    { label: 'Verse', bars: ['C#m7b5', 'Bbmaj7/D'].map(bar) },
    { label: 'Chorus', bars: ['F#m7b5', 'Ebmaj9/G'].map(bar) },
  ],
};
const lyrics = '# Verse\n[C#m7b5]Lanterns in the [Bbmaj7/D]rain\n# Chorus\n[F#m7b5]Paper boats go [Ebmaj9/G]by';
const own = { bpm: 200, chart, lyrics };

for (const lang of ['es', 'it', 'fr', 'de'] as const) {
  for (const size of [1, 2]) {
    test.describe(`${lang}, text ${size * 100}%`, () => {
      test.use({ role: 'admin', autoOpen: false, lang });
      const tag = lang === 'es' || lang === 'it' ? ' @smoke @desktop' : ' @smoke';

      test(`a gig: the next chord and "From the top" are whole${tag}`, async ({ app }) => {
        test.slow();
        if (size > 1) await textZoom(app.page, size);
        await openLiveOn(app, SEED.gigToday, own);
        const { page } = app;
        const chords = () =>
          page.evaluate(() =>
            [...document.querySelectorAll<HTMLElement>('[data-v2-now-next]')].filter((e) => e.checkVisibility()).flatMap((row) => {
              const box = row.getBoundingClientRect();
              return [...row.querySelectorAll<HTMLElement>('[data-v2-next-chord], [aria-label] > p:last-child')].map((e) => {
                const words = document.createRange();
                words.selectNodeContents(e);
                const r = words.getBoundingClientRect();
                return { said: e.textContent, over: Math.round(Math.max(r.right - box.right, e.scrollWidth - e.clientWidth)), size: parseFloat(getComputedStyle(e).fontSize) };
              });
            }),
          );
        await big(page).click();
        await state(page, 'going');
        const seen: Awaited<ReturnType<typeof chords>> = [];
        for (let i = 0; i < 12; i++) {
          seen.push(...(await chords()));
          if (i === 2) await page.screenshot({ path: test.info().outputPath('playing.png') });
          await page.waitForTimeout(400);
        }
        expect(seen.filter((x) => x.over > 1), JSON.stringify(seen)).toEqual([]);
        await state(page, 'play');
        await app.settle();
        const cut = await page.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>('[data-v2-transport] button [data-play-words]')].filter((e) => e.checkVisibility()).map((e) => {
            const words = document.createRange();
            words.selectNodeContents(e);
            const r = words.getBoundingClientRect();
            const b = e.closest('button')!.getBoundingClientRect();
            return { said: e.textContent, out: Math.round(Math.max(b.left + 6 - r.left, r.right - (b.right - 6), b.top - r.top, r.bottom - b.bottom)) };
          }),
        );
        await page.screenshot({ path: test.info().outputPath('ended.png') });
        expect(cut.filter((x) => x.out > 0), JSON.stringify(cut)).toEqual([]);
      });

      test(`a rehearsal, paused: every button of the bar is on the screen${tag}`, async ({ app }) => {
        test.slow();
        if (size > 1) await textZoom(app.page, size);
        await openLiveOn(app, WEEKLY, own);
        const { page } = app;
        await big(page).click();
        await state(page, 'pause');
        await page.waitForTimeout(1200);
        await big(page).click();
        await state(page, 'paused');
        await app.settle();
        const out = await page.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>('[data-v2-transport] button')].filter((e) => e.checkVisibility()).map((e) => {
            const r = e.getBoundingClientRect();
            return { said: e.getAttribute('aria-label') ?? e.textContent, out: Math.round(Math.max(r.right - window.innerWidth, -r.left, r.bottom - window.innerHeight, e.scrollWidth - e.clientWidth)) };
          }),
        );
        await page.screenshot({ path: test.info().outputPath('paused.png') });
        expect(out.filter((x) => x.out > 1), JSON.stringify(out)).toEqual([]);
      });

      test(`"End rehearsal?" has both answers on the screen${tag}`, async ({ app }) => {
        test.skip(isLaptop(), 'the flat half has its own');
        if (size > 1) await textZoom(app.page, size);
        await openWithFocusSongs(app, { minutesAgo: 47 });
        await openEvent(app, WEEKLY);
        await openLive(app);
        // The timer stopped and gone on: its words are whole, and the song under it doesn't move.
        const song = app.page.locator('[data-stage-song-body]').filter({ visible: true }).first();
        const top = async () => Math.round((await song.boundingBox())!.y);
        const whole = () => timerBar(app).locator('[role="status"]').first().evaluate((e) =>
          // ("TEMPORIZADOR" takes some of the gap before the button.)
          e.scrollWidth <= e.clientWidth + 8 && getComputedStyle(e).textOverflow !== 'ellipsis');
        const before = await top();
        await timerBar(app).getByRole('button', { name: app.t('Pause timer') }).click();
        await expect(timerBar(app).getByRole('button', { name: app.t('Resume timer') })).toBeVisible();
        await app.page.screenshot({ path: test.info().outputPath('timer.png') });
        expect(await whole()).toBe(true);
        expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(2);
        await timerBar(app).getByRole('button', { name: app.t('Resume timer') }).click();
        await expect(timerBar(app).getByRole('button', { name: app.t('Pause timer') })).toBeVisible();
        expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(2);
        await timerBar(app).getByRole('button', { name: app.t('End', { context: 'session' }), exact: true }).click();
        for (const name of ['Keep going', 'End now']) {
          const b = (await timerBar(app).getByRole('button', { name: app.t(name), exact: true }).boundingBox())!;
          expect(b.x + b.width, name).toBeLessThanOrEqual(app.page.viewportSize()!.width);
          expect(b.x, name).toBeGreaterThanOrEqual(0);
        }
        await app.page.screenshot({ path: test.info().outputPath('end.png') });
      });
    });
  }
}

test.describe('a bar with no chord', () => {
  test.use({ role: 'admin', autoOpen: false, lang: 'it' });
  test('is "N.C.", as in the song, and the chords stay as large as without it @smoke @desktop', async ({ app }) => {
    test.skip(!['ipad-landscape', 'desktop', 'duo-book'].includes(test.info().project.name), 'NOW and NEXT beside the song');
    const quiet = { ...chart, sections: [{ label: 'Verse', bars: ['C', 'N.C.'].map(bar) }, { label: 'Chorus', bars: ['F', 'G'].map(bar) }] };
    await openLiveOn(app, SEED.gigToday, { bpm: 100, chart: quiet, lyrics: '# Verse\n[C]Lanterns in the [N.C.]rain\n# Chorus\n[F]Paper boats go [G]by' });
    await big(app.page).click();
    await state(app.page, 'going');
    const now = app.page.locator('[data-v2-now-next]').filter({ visible: true }).first();
    await expect(now).toContainText('N.C.', { timeout: 15_000 });
    expect(await now.locator('[data-v2-next-chord]').first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(28);
  });
});

for (const lang of ['fr', 'es', 'de'] as const) {
  test.describe(`rehearsal timer, ${lang}`, () => {
    test.use({ role: 'admin', autoOpen: false, lang });

    test('past the hour the clock stands clear of its buttons, and with no signal nothing moves @smoke', async ({ app, context }) => {
      test.skip(isLaptop(), 'the flat half has its own');
      test.slow();
      await openWithFocusSongs(app, { minutesAgo: 62 });
      await openEvent(app, WEEKLY);
      await openLive(app);
      const song = app.page.locator('[data-stage-song-body]').filter({ visible: true }).first();
      const top = async () => Math.round((await song.boundingBox())!.y);
      const clear = () => timerBar(app).evaluate((bar) => {
        const range = document.createRange();
        const clock = bar.querySelector('[role="timer"]')!;
        range.selectNodeContents(clock);
        const c = range.getBoundingClientRect();
        return [...bar.querySelectorAll('button')].map((b) => b.getBoundingClientRect()).filter((b) => b.top < c.bottom && b.bottom > c.top && b.left < c.right).length === 0;
      });
      expect(await clear()).toBe(true);
      const before = await top();
      await context.setOffline(true);
      await timerBar(app).getByRole('button', { name: app.t('Pause timer') }).click();
      await expect(timerBar(app).getByText(app.t('Saved when back online'))).toBeAttached({ timeout: 15_000 });
      await expect(timerBar(app).locator('[data-waits]')).toBeVisible();
      await app.page.screenshot({ path: test.info().outputPath('waits.png') });
      expect(await clear()).toBe(true);
      expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(2);
    });
  });
}

test.describe('rehearsal timer, the largest text', () => {
  test.use({ role: 'admin', autoOpen: false });

  test('with no signal, the pause moves neither the song nor the buttons @smoke', async ({ app, context }) => {
    test.skip(isLaptop(), 'the flat half has its own');
    test.slow();
    await textZoom(app.page, 2);
    await openWithFocusSongs(app, { minutesAgo: 2 });
    await openEvent(app, WEEKLY);
    await openLive(app);
    const song = app.page.locator('[data-stage-song-body]').filter({ visible: true }).first();
    const end = timerBar(app).getByRole('button').last();
    const places = async () => [await song.boundingBox(), await end.boundingBox()].map((b) => Math.round(b!.y));
    await context.setOffline(true);
    // The header says it first.
    await app.page.waitForTimeout(1200);
    const before = await places();
    await timerBar(app).getByRole('button', { name: app.t('Pause timer') }).click();
    await expect(timerBar(app).locator('[data-waits]')).toBeVisible({ timeout: 15_000 });
    const after = await places();
    after.forEach((y, i) => expect(Math.abs(y - before[i])).toBeLessThanOrEqual(2));
  });
});

test.describe('a section with a very long name', () => {
  test.use({ role: 'admin', autoOpen: false, lang: 'de' });
  test('Resume keeps to the height of its bar @smoke @desktop', async ({ app }) => {
    const long = 'Instrumental interlude with guitar solo and audience singalong';
    const sections = [{ label: long, bars: ['C', 'F', 'G', 'C'].map(bar) }, { label: 'Chorus', bars: ['F', 'G'].map(bar) }];
    await openLiveOn(app, WEEKLY, { bpm: 120, chart: { ...chart, sections }, lyrics: `# ${long}\n[C]Lanterns in the [F]rain\n[G]Paper boats go [C]by\n# Chorus\n[F]Paper boats go [G]by` });
    await big(app.page).click();
    await state(app.page, 'pause');
    await app.page.waitForTimeout(1200);
    await big(app.page).click();
    await state(app.page, 'paused');
    await app.settle();
    const resume = app.page.locator('[data-v2-transport] button[data-state="paused"]').filter({ visible: true }).first();
    await app.page.screenshot({ path: test.info().outputPath('long.png') });
    expect(await resume.evaluate((e) => ({ out: e.scrollHeight - e.clientHeight, tall: Math.round(e.getBoundingClientRect().height) }))).toEqual({ out: 0, tall: expect.any(Number) });
    expect((await resume.boundingBox())!.height).toBeLessThanOrEqual(84);
    await expect(resume).toContainText(/Takt/i);
    // The others keep their place on the screen, Next too.
    const past = await app.page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('[data-v2-transport] button')].filter((e) => e.checkVisibility()).map((e) => {
        const r = e.getBoundingClientRect();
        return { said: e.getAttribute('aria-label') ?? e.textContent, out: Math.round(Math.max(r.right - window.innerWidth, -r.left, e.scrollWidth - e.clientWidth)) };
      }),
    );
    expect(past.filter((x) => x.out > 1), JSON.stringify(past)).toEqual([]);
  });
});
