import type { BrowserContext } from '@playwright/test';
import { test, expect, type App } from '../fixtures';
import { openEvent, eventDetail, liveOptions, SEED } from '../support/flows';
import { backToSong, liveTransport, openSetlistView } from '../support/live';
import { openWith } from '../support/rehearsal';

/**
 * The offline bar in Stage mode. With no signal the app's bar ("You’re
 * offline · …") stays on screen above Stage mode and everything in it (the
 * song Live opens on, the setlist, the two halves in Laptop pose), which all
 * start below it: no empty band where the bar should be, nothing of the
 * screen under it. And the bar counts every change waiting on this phone,
 * the notes written in Stage included (the Stage header's own tag counted
 * them, the bar said "showing saved info").
 */

const stageDialog = (app: App) => app.page.getByRole('dialog', { name: app.t('Live: {title}', { title: SEED.gigToday }) });
/** The app's bar, by the words it shows. */
const bar = (app: App, text: string) => app.page.getByRole('status').filter({ hasText: text });

const waitingText = (app: App, n: number) =>
  app.t('You’re offline · {changes} waiting for signal', {
    changes: n === 1 ? app.t('{count} change', { count: n }) : app.t('{count} changes', { count: n }),
  });

/**
 * The bar is what is on screen in its strip (nothing covers it), and no text
 * of the screen below sits under it.
 */
async function expectBarAbove(app: App, text: string, where: string) {
  const el = bar(app, text).first();
  await expect(el, `${where}: the bar says "${text}"`).toBeVisible();
  await app.settle();
  const seen = await el.evaluate((node) => {
    const r = node.getBoundingClientRect();
    const y = r.top + r.height - Math.min(16, r.height / 2);
    const covered = [0.1, 0.3, 0.5, 0.7, 0.9]
      .map((f) => document.elementFromPoint(r.left + r.width * f, y))
      .filter((top) => !node.contains(top))
      .map((top) => (top ? `${top.tagName.toLowerCase()}.${String((top as HTMLElement).className).slice(0, 50)}` : 'nothing'));
    // Text of the screen that would show in the strip without the bar.
    const under: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const words = (n.textContent || '').trim();
      const parent = n.parentElement;
      if (!words || !parent || node.contains(parent)) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const b of Array.from(range.getClientRects())) {
        const left = Math.max(b.left, r.left);
        const right = Math.min(b.right, r.right);
        const top = Math.max(b.top, r.top);
        const bottom = Math.min(b.bottom, r.bottom);
        // A real overlap, not a line box brushing the strip's edge.
        if (right - left < 2 || bottom - top < 4) continue;
        const below = document.elementsFromPoint((left + right) / 2, (top + bottom) / 2).filter((e) => !node.contains(e))[0];
        if (below && (below === parent || parent.contains(below))) {
          under.push(words.slice(0, 40));
          break;
        }
      }
    }
    return { covered, under, height: r.height };
  });
  expect(seen.height, `${where}: the bar has a height`).toBeGreaterThan(20);
  expect(seen.covered, `${where}: nothing covers the offline bar`).toEqual([]);
  expect(seen.under, `${where}: nothing of the screen sits under the offline bar`).toEqual([]);
}

/** Open the gig once with signal (its setlist stays on the phone), then lose it and open Stage. */
async function stageWithoutSignal(app: App, context: BrowserContext) {
  await openWith(app, (db) => {
    db.songs.find((s) => s.title === 'Superstition')!.lyrics = '[Verse]\n[Ebm]Neon on the corner, [Ab7]shoes across the floor';
  });
  await openEvent(app, SEED.gigToday);
  await expect(
    eventDetail(app).getByText(app.t('Offline ready · updated {time}', { time: '§' }).split('§')[0], { exact: false }).first(),
  ).toBeAttached();
  await context.setOffline(true);
  await app.button('Open Live', { exact: true }).first().click();
  await app.settle();
  await expect(stageDialog(app)).toBeAttached();
  await app.settle();
}

test.describe('No signal in Stage mode: the offline bar', () => {
  test.use({ autoOpen: false });

  test('@smoke the bar stays on screen above Stage mode, which starts below it: the song, the setlist, the song again', async ({ app, context }) => {
    test.slow();
    await stageWithoutSignal(app, context);
    const cached = app.t('You’re offline · showing saved info');

    await expectBarAbove(app, cached, 'Stage mode, the song');
    // One place says where the songs come from: Live's own line only says Offline.
    await expect(app.page.locator('[data-v2-offline]').filter({ visible: true }).first()).toHaveText(app.t('Offline'));
    // The bar and Stage mode start at the same edge.
    const strip = (await bar(app, cached).first().boundingBox())!;
    const stage = (await stageDialog(app).boundingBox())!;
    expect(Math.abs(strip.x - stage.x), 'the bar starts where Stage mode starts').toBeLessThanOrEqual(1);
    await app.check('stage offline, the bar above the song');

    await openSetlistView(app);
    await expectBarAbove(app, cached, 'Stage mode, the setlist');
    await app.check('stage offline, the bar above the setlist');
    await backToSong(app);
    await expectBarAbove(app, cached, 'Stage mode, back on the song');
    await context.setOffline(false);
  });

  test('@smoke signal lost in the middle of a song: nothing moves, not even at the next one', async ({ app, context }) => {
    test.slow();
    await openWith(app, (db) => {
      db.songs.find((s) => s.title === 'Superstition')!.lyrics = '[Verse]\n[Ebm]Neon on the corner, [Ab7]shoes across the floor';
    });
    await openEvent(app, SEED.gigToday);
    await app.button('Open Live', { exact: true }).first().click();
    await app.settle();
    // In Laptop pose a copy of the song lies under the upright half: the last one is on top.
    const line = app.page.getByText('Neon on the corner', { exact: false }).filter({ visible: true }).last();
    const before = (await line.boundingBox())!.y;
    await context.setOffline(true);
    await expect(app.page.locator('[data-v2-offline]').filter({ visible: true }).last(), 'Live says it in the line of who leads').toContainText(app.t('Offline'));
    await app.settle();
    await expect(bar(app, app.t('You’re offline · showing saved info').split('·')[0].trim())).toHaveCount(0);
    expect((await line.boundingBox())!.y, 'the words stay where they were').toBe(before);
    await liveTransport(app.page).getByRole('button', { name: app.t('Next song'), exact: true }).click();
    await app.settle();
    // On stage the next song is read at once too: Live goes on saying it on its own line, no bar pushes it down.
    await expect(app.page.locator('[data-v2-offline]').filter({ visible: true }).last()).toContainText(app.t('Offline'));
    await expect(app.page.locator('.bw-offline-bar')).toHaveCount(0);
    await context.setOffline(false);
  });

  test.describe('as member', () => {
    test.use({ role: 'member' });

    test('@smoke notes written in Stage with no signal are counted by the bar, one then two; back online it lets go of them', async ({ app, context }) => {
      test.slow();
      await stageWithoutSignal(app, context);
      await expectBarAbove(app, app.t('You’re offline · showing saved info'), 'before any change');
      // No signal and no Bluetooth link: the leader's songs don't arrive, and Live says so.
      await expect(app.page.locator('[data-v2-offline]').filter({ visible: true }).first()).toHaveText(app.t('Offline · not following'));

      const writeNote = async (body: string) => {
        // My notes are in Live's Options: Add note, then where.
        await liveOptions(app, stageDialog(app)).click();
        await app.page.locator('[data-v2-options-notes]').getByRole('button', { name: app.t('Add note') }).click();
        // First time only: what My notes are, then on to the note.
        const gotIt = app.page.getByRole('button', { name: app.t('Got it'), exact: true });
        if (await gotIt.isVisible({ timeout: 1500 }).catch(() => false)) await gotIt.click();
        await app.page.getByRole('button', { name: app.t('Whole song'), exact: true }).click();
        const sheet = app.page.getByRole('dialog', { name: 'Superstition', exact: true }).filter({ hasText: app.t('Save note') }).last();
        await sheet.getByRole('textbox').first().fill(body);
        await sheet.getByRole('button', { name: app.t('Save note'), exact: true }).click();
        await expect(app.page.getByText(body).filter({ visible: true }).first(), 'the note is over the song').toBeVisible();
        await app.settle();
      };

      await writeNote('Capo 2 on the last chorus');
      await expectBarAbove(app, waitingText(app, 1), 'one note waiting');
      await writeNote('Watch the drummer for the stop');
      await expectBarAbove(app, waitingText(app, 2), 'two notes waiting');
      await expect(bar(app, app.t('You’re offline · showing saved info'))).toHaveCount(0);
      await app.check('stage offline, the bar counts the notes');

      // The signal is back: the notes go out by themselves and the bar leaves.
      await context.setOffline(false);
      const sent = async () =>
        (((await app.readDb()).song_personal_notes as Array<{ body: string }> | undefined) ?? []).filter(
          (n) => n.body === 'Capo 2 on the last chorus' || n.body === 'Watch the drummer for the stop',
        ).length;
      await expect.poll(sent, { timeout: 15_000 }).toBe(2);
      await expect(app.page.getByRole('status').filter({ hasText: app.t('You’re offline · showing saved info').split('·')[0].trim() })).toHaveCount(0, { timeout: 15_000 });
    });
  });
});
