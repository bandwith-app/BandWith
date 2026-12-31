import { test, expect } from '../fixtures';
import { SEED, intoLive, liveControl, openEvent } from '../support/flows';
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

for (const lang of ['en', 'de', 'es', 'fr'] as const) {
  for (const size of [1, 2]) {
    test.describe(`a song paused, ${lang}, text ${size * 100}%`, () => {
      test.use({ role: 'admin', autoOpen: false, lang });
      for (const [what, label] of [['an ordinary section', 'Verse 1'], ['a long name', 'Instrumental interlude with guitar solo and audience singalong']] as const) {
        test(`${what}: the bar is as tall as before, Resume where Pause was, its bar whole${lang === 'en' || lang === 'de' ? ' @smoke @desktop' : ' @smoke'}`, async ({ app }) => {
          test.slow();
          const { page } = app;
          if (size > 1) await textZoom(page, size);
          const sections = [{ label, bars: ['C', 'F', 'G', 'C'].map(bar) }, { label: 'Chorus', bars: ['F', 'G'].map(bar) }];
          await openLiveOn(app, WEEKLY, { bpm: 120, chart: { ...chart, sections }, lyrics: `# ${label}\n[C]Lanterns in the [F]rain\n[G]Paper boats go [C]by\n# Chorus\n[F]Paper boats go [G]by` });
          const look = () =>
            page.evaluate(() => {
              const tall = (e: Element) => (e as HTMLElement).checkVisibility();
              const bars = [...document.querySelectorAll<HTMLElement>('[data-v2-transport]')].filter(tall);
              const row = bars[bars.length - 1];
              const main = row.querySelector<HTMLElement>('[data-state]')!.getBoundingClientRect();
              const lines = (e: Element, word: RegExp) => {
                const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
                const at = document.createRange();
                for (let n = walk.nextNode(); n; n = walk.nextNode()) {
                  const m = word.exec(n.nodeValue ?? '');
                  if (!m) continue;
                  at.setStart(n, m.index);
                  at.setEnd(n, m.index + m[0].length);
                  return new Set([...at.getClientRects()].map((r) => Math.round(r.top))).size;
                }
                return 0;
              };
              return {
                height: Math.round(row.getBoundingClientRect().height),
                main: { x: Math.round(main.x), y: Math.round(main.y), right: Math.round(main.right), height: Math.round(main.height) },
                barLines: lines(row.querySelector('[data-state]')!, /\S+\s\d+$/),
                out: [...row.querySelectorAll<HTMLElement>('button')].filter(tall).map((e) => {
                  const r = e.getBoundingClientRect();
                  return { said: e.textContent, out: Math.round(Math.max(r.right - window.innerWidth, -r.left, r.bottom - window.innerHeight, e.scrollWidth - e.clientWidth, e.scrollHeight - e.clientHeight)) };
                }).filter((x) => x.out > 1),
              };
            });
          await big(page).click();
          await state(page, 'pause');
          await page.waitForTimeout(1200);
          const before = await look();
          await big(page).click();
          await state(page, 'paused');
          await app.settle();
          const after = await look();
          await page.screenshot({ path: test.info().outputPath('paused.png') });
          const said = JSON.stringify({ before, after });
          test.info().annotations.push({ type: 'bar', description: said });
          expect(after.out, said).toEqual([]);
          expect(after.barLines, said).toBe(1);
          // The words of the song stay where they are (at the largest text the bar may take a line more).
          expect(after.height - before.height, said).toBeLessThanOrEqual(size > 1 ? 24 : 2);
          expect(Math.abs(after.main.x - before.main.x), said).toBeLessThanOrEqual(2);
          expect(after.main.height, said).toBeLessThanOrEqual(size > 1 ? 112 : 84);
        });
      }
    });
  }
}

for (const lang of ['fr', 'es', 'de'] as const) {
  for (const size of [1, 2]) {
    test.describe(`the flat half of the Duo as a laptop, ${lang}, text ${size * 100}%`, () => {
      test.use({ role: 'admin', autoOpen: false, lang });
      test('Pause timer and End rehearsal are whole, over the bar, clear of the chips under them @smoke', async ({ app, context }) => {
        test.skip(!isLaptop(), 'the other shapes have their own bar');
        if (size > 1) await textZoom(app.page, size);
        await openWithFocusSongs(app, { minutesAgo: 62 });
        await openEvent(app, WEEKLY);
        await openLive(app);
        const row = app.page.locator('[data-deck-row="rehearsal"]').filter({ visible: true });
        const look = () =>
          row.evaluate((e) => {
            const bar = [...document.querySelectorAll('[data-v2-transport]')].filter((x) => x.checkVisibility()).pop()!.getBoundingClientRect();
            const chips = e.nextElementSibling!.querySelector('button')!.getBoundingClientRect();
            return [...e.querySelectorAll('button')].map((b) => b.getBoundingClientRect()).map((b) => ({ side: Math.round(b.right - innerWidth), overBar: Math.round(bar.top - b.bottom), chips: Math.round(chips.top - b.bottom) }));
          });
        const right = async () => {
          const seen = await look();
          expect(seen, JSON.stringify(seen)).toHaveLength(2);
          expect(seen.filter((x) => x.side > 0 || x.overBar < 0 || x.chips < 6), JSON.stringify(seen)).toEqual([]);
        };
        await app.page.screenshot({ path: test.info().outputPath('deck.png') });
        await right();
        await context.setOffline(true);
        await row.getByRole('button', { name: app.t('Pause timer') }).click();
        await expect(row.locator('[data-waits]')).toBeVisible({ timeout: 15_000 });
        await app.page.screenshot({ path: test.info().outputPath('deck-paused.png') });
        await right();
      });
    });
  }
}

/** Silence, a minute of it: the stage manager's file. */
const silence = () => {
  const n = 8000 * 60;
  const b = Buffer.alloc(44 + n, 128);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40);
  return b;
};
for (const lang of ['en', 'es'] as const) {
  for (const size of [1, 2]) {
    test.describe(`the stage manager's bar, paused, ${lang}, text ${size * 100}%`, () => {
      test.use({ role: 'admin', autoOpen: false, lang });
      test('is as tall as while the song played, and Resume is where Pause was @smoke @desktop', async ({ app }) => {
        test.slow();
        const { page } = app;
        if (size > 1) await textZoom(page, size);
        await page.context().route('**/bar-e2e/**', (r) => r.fulfill({ status: 200, contentType: 'audio/wav', body: silence(), headers: { 'access-control-allow-origin': '*' } }));
        await openLiveOn(app, WEEKLY, { bpm: 120 });
        await page.evaluate(() => {
          const db = JSON.parse(localStorage.getItem('bw-demo-db-v7')!);
          db.songs.forEach((s: { audio_url?: string }, i: number) => (s.audio_url = `https://media.example/bar-e2e/${i}.wav`));
          localStorage.setItem('bw-demo-db-v7', JSON.stringify(db));
        });
        await page.reload();
        await app.settle();
        await openEvent(app, WEEKLY);
        await intoLive(app);
        await app.settle();
        await (await liveControl(app, page.locator('[data-bw-stage]').filter({ visible: true }).last(), 'Playback: run the tracks from here')).click();
        await app.settle();
        const row = page.locator('[data-v2-transport]').filter({ visible: true }).last();
        const main = row.locator('[data-state]');
        const look = () =>
          row.evaluate((e) => {
            const at = (x: Element) => { const r = x.getBoundingClientRect(); return { x: Math.round(r.x), right: Math.round(r.right), y: Math.round(r.y), bottom: Math.round(r.bottom) }; };
            const top = e.querySelector('[data-from-top]');
            return {
              height: Math.round(e.getBoundingClientRect().height),
              main: at(e.querySelector('[data-state]')!),
              top: top && at(top),
              out: [...e.querySelectorAll<HTMLElement>('button')].filter((b) => b.checkVisibility() && (b.getBoundingClientRect().right > innerWidth + 1 || b.scrollWidth > b.clientWidth + 1)).map((b) => b.textContent),
            };
          });
        await main.click();
        await expect(main).toHaveAttribute('data-state', 'pause', { timeout: 15_000 });
        await page.waitForTimeout(1200);
        const before = await look();
        await main.click();
        await expect(main).toHaveAttribute('data-state', 'paused');
        await app.settle();
        const after = await look();
        await page.screenshot({ path: test.info().outputPath('paused.png') });
        const said = JSON.stringify({ before, after });
        test.info().annotations.push({ type: 'bar', description: said });
        expect(after.out, said).toEqual([]);
        expect(Math.abs(after.main.x - before.main.x), said).toBeLessThanOrEqual(12);
        // A second tap in the middle of Pause never starts the song again.
        const [x, y] = [(before.main.x + before.main.right) / 2, (before.main.y + before.main.bottom) / 2];
        expect(!!after.top && x >= after.top.x && x <= after.top.right && y >= after.top.y && y <= after.top.bottom, said).toBe(false);
        // (In a narrow bar with Options or at the largest text, its Stop there too, the two may need a row each.)
        if (size === 1 && (await row.boundingBox())!.width >= 440) expect(after.height - before.height, said).toBeLessThanOrEqual(2);
      });
    });
  }
}

for (const lang of ['es', 'de', 'fr'] as const) {
  test.describe(`Start rehearsal, ${lang}, the largest text`, () => {
    test.use({ role: 'admin', autoOpen: false, lang });
    test('its words are inside the button, Mark and Notes on the screen @smoke', async ({ app }) => {
      test.skip(isLaptop(), 'the flat half has its own');
      await textZoom(app.page, 2);
      await openLiveOn(app, WEEKLY, own);
      const start = app.page.getByRole('button', { name: app.t('Start rehearsal'), exact: true }).filter({ visible: true }).first();
      await expect(start).toBeEnabled();
      await app.settle();
      await app.page.screenshot({ path: test.info().outputPath('start.png') });
      const seen = await start.evaluate((b) => {
        const words = document.createRange();
        words.selectNodeContents(b.querySelector('span')!);
        const w = words.getBoundingClientRect();
        const r = b.getBoundingClientRect();
        const row = [...b.closest('section')!.parentElement!.querySelectorAll('button')].map((x) => Math.round(x.getBoundingClientRect().right - innerWidth));
        return { left: Math.round(w.left - r.left), right: Math.round(r.right - w.right), row };
      });
      expect(Math.min(seen.left, seen.right), JSON.stringify(seen)).toBeGreaterThanOrEqual(10);
      expect(Math.max(...seen.row), JSON.stringify(seen)).toBeLessThanOrEqual(0);
    });
  });
}

/** Every button of the bar (and of the rehearsal's row on the Duo's flat half) wholly on the screen, none under the bar. */
const whole = (page: import('@playwright/test').Page) =>
  page.evaluate(() => {
    const seen = (e: Element) => (e as HTMLElement).checkVisibility();
    const bar = [...document.querySelectorAll<HTMLElement>('[data-v2-transport]')].filter(seen).pop()!;
    const top = bar.getBoundingClientRect().top;
    const past = [...bar.querySelectorAll('button')].filter(seen).filter((b) => {
      const r = b.getBoundingClientRect();
      return r.bottom > innerHeight + 1 || r.right > innerWidth + 1 || r.left < -1;
    });
    const under = [...document.querySelectorAll('[data-deck-row="rehearsal"] button')].filter(seen).filter((b) => {
      const r = b.getBoundingClientRect();
      const at = document.elementFromPoint(r.x + r.width / 2, r.bottom - 6);
      return r.bottom > top + 1 || !(at && b.contains(at));
    });
    return [...past.map((b) => `off: ${b.getAttribute('aria-label') ?? b.textContent}`), ...under.map((b) => `cut: ${b.textContent}`)];
  });
const LONG = 'Instrumental interlude with guitar solo and audience singalong';
const interlude = { bpm: 120, chart: { ...chart, sections: [{ label: LONG, bars: ['C', 'F', 'G', 'C'].map(bar) }, { label: 'Chorus', bars: ['F', 'G'].map(bar) }] }, lyrics: `# ${LONG}\n[C]Lanterns in the [F]rain\n[G]Paper boats go [C]by\n# Chorus\n[F]Paper boats go [G]by` };

for (const [lang, size] of [['en', 1], ['en', 2], ['de', 2], ['es', 2]] as const) {
  test.describe(`a rehearsal from Start to the next song, ${lang}, text ${size * 100}%`, () => {
    test.use({ role: 'admin', autoOpen: false, lang });
    const begin = async (page: import('@playwright/test').Page, name: string) => {
      // (On the Duo's flat half the page under it has one too.)
      const start = page.getByRole('button', { name, exact: true }).filter({ visible: true }).last();
      await expect(start).toBeEnabled();
      await start.click();
      await expect(start).toBeHidden();
    };

    test('the leader, a long section name: the bar and the timer’s buttons stay whole @smoke @desktop', async ({ app }) => {
      test.slow();
      const { page } = app;
      if (size > 1) await textZoom(page, size);
      await openLiveOn(app, WEEKLY, interlude);
      await begin(page, app.t('Start rehearsal'));
      await big(page).click();
      await state(page, 'pause');
      await app.settle();
      await page.screenshot({ path: test.info().outputPath('playing.png') });
      expect(await whole(page)).toEqual([]);
      await big(page).click();
      await state(page, 'paused');
      await app.settle();
      await page.screenshot({ path: test.info().outputPath('paused.png') });
      expect(await whole(page)).toEqual([]);
    });

    /** The rehearsal going, the tracks run from here, every song with a (silent) recording. */
    const tracks = async (app: import('../fixtures').App) => {
      const { page } = app;
      await page.context().route('**/bar-e2e/**', (r) => r.fulfill({ status: 200, contentType: 'audio/wav', body: silence(), headers: { 'access-control-allow-origin': '*' } }));
      await openLiveOn(app, WEEKLY, interlude);
      await page.evaluate(() => {
        const db = JSON.parse(localStorage.getItem('bw-demo-db-v7')!);
        db.songs.forEach((s: { audio_url?: string }, i: number) => (s.audio_url = `https://media.example/bar-e2e/${i}.wav`));
        localStorage.setItem('bw-demo-db-v7', JSON.stringify(db));
      });
      await page.reload();
      await app.settle();
      await openEvent(app, WEEKLY);
      await intoLive(app);
      await app.settle();
      await begin(page, app.t('Start rehearsal'));
      await (await liveControl(app, page.locator('[data-bw-stage]').filter({ visible: true }).last(), 'Playback: run the tracks from here')).click();
      await app.settle();
    };

    test('the stage manager with no signal: Play says that only this device hears it @smoke', async ({ app }) => {
      test.slow();
      const { page } = app;
      if (size > 1) await textZoom(page, size);
      await tracks(app);
      const row = page.locator('[data-v2-transport]').filter({ visible: true }).last();
      await expect(row.locator('[data-state="play"]')).toContainText(app.t('Play in sync'));
      await page.context().setOffline(true);
      await expect(row.locator('[data-state="play"]')).toContainText(app.t('Only here'));
      await app.settle();
      await page.screenshot({ path: test.info().outputPath('offline.png') });
      expect(await whole(page)).toEqual([]);
      // Another song looked at: the same.
      await row.getByRole('button', { name: app.t('Next', { context: 'song' }) }).filter({ visible: true }).last().click();
      await app.settle();
      await expect(row.locator('[data-state="play"]')).toContainText(app.t('Only here'));
      await page.screenshot({ path: test.info().outputPath('offline-next.png') });
      expect(await whole(page)).toEqual([]);
      await page.context().setOffline(false);
      await expect(row.locator('[data-state="play"]')).not.toContainText(app.t('Only here'), { timeout: 20_000 });
    });

    test('the stage manager: From the top starts the band again; the bar whole there, on the next song and back in Live @smoke @desktop', async ({ app }) => {
      test.slow();
      const { page } = app;
      if (size > 1) await textZoom(page, size);
      await tracks(app);
      const row = page.locator('[data-v2-transport]').filter({ visible: true }).last();
      const main = row.locator('[data-state]');
      const paused = async () => {
        await expect(main).toHaveAttribute('data-state', 'pause', { timeout: 15_000 });
        await page.waitForTimeout(1200);
        await main.click();
        await expect(main).toHaveAttribute('data-state', 'paused');
        await page.waitForTimeout(1200);
      };
      await main.click();
      await paused();
      await row.locator('[data-from-top]').click();
      // Counted in and playing for everyone: the file alone sounded, and the band stayed paused.
      await paused();
      expect(await whole(page)).toEqual([]);
      await row.getByRole('button', { name: app.t('Next', { context: 'song' }) }).filter({ visible: true }).last().click();
      await app.settle();
      await page.screenshot({ path: test.info().outputPath('next.png') });
      expect(await whole(page)).toEqual([]);
      await page.getByRole('button', { name: app.t('Back to rehearsal') }).filter({ visible: true }).last().click();
      await app.settle();
      await page.screenshot({ path: test.info().outputPath('back.png') });
      expect(await whole(page)).toEqual([]);
      // The card off the top of the column: its strip keeps its height, and doesn't cover the card under it.
      const card = page.locator('[data-regia-card]').filter({ visible: true }).last();
      const strip = page.locator('[data-regia-pinned]');
      if (await card.count()) {
        await card.evaluate((e) => {
          let at = e.parentElement;
          while (at && at.scrollHeight <= at.clientHeight + 40) at = at.parentElement;
          at?.scrollBy(0, e.getBoundingClientRect().top - at.getBoundingClientRect().top + 40);
        });
        await page.waitForTimeout(400);
        await page.screenshot({ path: test.info().outputPath('strip.png') });
        if (await strip.count()) expect((await strip.boundingBox())!.height).toBeLessThanOrEqual(58);
      }
    });
  });
}
