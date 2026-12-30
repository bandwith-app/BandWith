import { test, expect, type App } from '../fixtures';
import type { Page } from '@playwright/test';
import { expectSong, liveTransport, openSetlistView, PLAY, songOnScreen, backToSong } from '../support/live';
import { openLiveOn, member, state } from '../support/liveBand';
import { SEED } from '../support/flows';
import { brokenWords, cutText, largeText } from '../support/largeText';

/**
 * Live: while a song plays, Previous and Next are held (nobody changes song by mistake); with nothing
 * playing a tap is enough. The keyboard, a pedal and the setlist are as ever. A member has the beat
 * light beside the transport. SHOTS=<dir> keeps pictures of both.
 */
const next = (app: App, page: Page = app.page) => liveTransport(page).getByRole('button', { name: app.t('Next song'), exact: true });
const previous = (app: App, page: Page = app.page) => liveTransport(page).getByRole('button', { name: app.t('Previous song'), exact: true });
const hint = (app: App, page: Page = app.page) => page.locator('[data-step-hint]').filter({ visible: true });
const beat = (app: App, page: Page = app.page) => liveTransport(page).locator('[data-beat-button]');
const title = async (page: Page) => (await songOnScreen(page).innerText()).trim();
const shot = async (app: App, page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}-${test.info().project.name}.png` });
};
const play = async (app: App) => {
  await liveTransport(app.page).getByRole('button', { name: app.t(PLAY), exact: true }).click();
  await state(app.page, 'going');
};
/** A finger down for `ms` on a button. */
const held = async (app: App, button: ReturnType<typeof next>, ms: number) => {
  await button.click({ delay: ms });
  await app.settle();
};

test('nothing playing, a tap; a song playing, held; keyboard and setlist as ever @smoke @desktop', async ({ app }) => {
  await openLiveOn(app, SEED.gigToday);
  const first = await title(app.page);
  await next(app).click();
  await expect.poll(() => title(app.page)).not.toBe(first);
  await previous(app).click();
  await expectSong(app.page, first);

  await play(app);
  await next(app).click();
  await expect(hint(app)).toHaveText(app.t('Hold to change song'));
  await shot(app, app.page, 'hold-hint');
  await expectSong(app.page, first);
  // (Measured at once: the words stay 2 s, less than the screen checks take.)
  const words = (await hint(app).boundingBox())!;
  await app.check('Live, held Next');
  // A tap aimed at what lies under the words reaches that, never the words: nothing changes song.
  await app.page.mouse.click(words.x + words.width / 2, words.y + words.height / 2);
  await app.settle();
  await expectSong(app.page, first);
  // The fill while it is down.
  const box = (await next(app).boundingBox())!;
  await app.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await app.page.mouse.down();
  await app.page.waitForTimeout(300);
  await shot(app, app.page, 'hold-fill');
  await app.page.waitForTimeout(400);
  await app.page.mouse.up();
  await app.settle();
  // One song on, not two: the lift after the hold does nothing more, though the new song isn't playing.
  await expect.poll(() => title(app.page)).not.toBe(first);
  const second = await title(app.page);
  await app.page.waitForTimeout(600);
  expect(await title(app.page)).toBe(second);
  await previous(app).click();
  await expectSong(app.page, first);
});

test('a song playing: a pedal, the keyboard on the button and the setlist need no holding', async ({ app, profileId }) => {
  test.skip(profileId !== 'phone-portrait', 'the same on every screen');
  await openLiveOn(app, SEED.gigToday);
  const first = await title(app.page);
  // A pedal and the arrow keys as ever: nothing playing, they change song; while it plays they step its sections.
  await app.page.keyboard.press('ArrowRight');
  await expect.poll(() => title(app.page)).not.toBe(first);
  const second = await title(app.page);
  await app.page.keyboard.press('ArrowLeft');
  await expectSong(app.page, first);
  await play(app);
  await app.page.keyboard.press('ArrowRight');
  await expectSong(app.page, first);
  await next(app).focus();
  await app.page.keyboard.press('Enter');
  await expectSong(app.page, second);
  // With the setlist open the bar under it takes nothing; a row is one tap.
  await openSetlistView(app);
  await app.page.getByRole('list', { name: app.t('Setlist') }).filter({ visible: true }).getByRole('button', { name: new RegExp(first, 'i') }).first().click();
  await app.settle();
  if (await app.page.getByRole('tablist', { name: app.t('Setlist') }).filter({ visible: true }).count()) await backToSong(app);
  await expectSong(app.page, first);
});

test('a member: the beat light beside the transport, the same one as in Options; a look away while the band plays is held @smoke @desktop', async ({ app }) => {
  await openLiveOn(app, SEED.gigToday);
  const phone = await member(app, SEED.gigToday);
  await expect(beat(app, phone)).toBeVisible();
  await expect(beat(app, app.page)).toHaveCount(0);
  await shot(app, phone, 'beat-member');
  const bar = liveTransport(phone);
  expect(await cutText(bar)).toEqual([]);
  await beat(app, phone).click();
  await expect(beat(app, phone)).toHaveAttribute('aria-pressed', 'true');
  await shot(app, phone, 'beat-member-on');
  // The same light in Options.
  await phone.locator('button[data-v2-options]').filter({ visible: true }).first().click();
  await expect(phone.getByRole('dialog').filter({ visible: true }).last()).toBeVisible();
  await shot(app, phone, 'beat-options');
  await phone.keyboard.press('Escape');
  await expect(beat(app, phone)).toHaveAttribute('aria-pressed', 'true');
  await beat(app, phone).click();
  await expect(beat(app, phone)).toHaveAttribute('aria-pressed', 'false');

  await play(app);
  await state(phone, 'following').catch(() => {});
  const first = await title(phone);
  await next(app, phone).click();
  await expect(hint(app, phone)).toBeVisible();
  await expectSong(phone, first);
  await shot(app, phone, 'member-playing-hint');
  await held(app, next(app, phone), 700);
  await expect.poll(() => title(phone)).not.toBe(first);
});

test('larger text: the bar with the beat light and the hint keep their words whole @smoke @desktop', async ({ app }) => {
  await openLiveOn(app, SEED.gigToday);
  const phone = await member(app, SEED.gigToday);
  await largeText({ ...app, page: phone }, 1.6);
  await expect(beat(app, phone)).toBeVisible();
  await shot(app, phone, 'large-beat');
  expect(await brokenWords(liveTransport(phone))).toEqual([]);
  expect(await cutText(liveTransport(phone))).toEqual([]);
  await play(app);
  // Until the member's phone knows the song plays, a tap there still steps.
  await expect(next(app, phone)).toHaveAccessibleDescription(app.t('While a song plays, hold to change song, or pick it in the setlist.'));
  // Past the count-in and its card, the beats go by without the whole page being sized again: busy with that at
  // every beat, a slow machine never took the tap.
  await phone.waitForTimeout(5000);
  expect(await phone.evaluate(() => new Promise<number>((done) => {
    let passes = 0;
    const seen = new MutationObserver((changes) => changes.length > 200 && passes++); // the whole page at once
    seen.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['style'] });
    setTimeout(() => { seen.disconnect(); done(passes); }, 3000);
  }))).toBeLessThanOrEqual(1); // (once, when something new comes on the page: "Up next")
  await next(app, phone).click();
  await expect(hint(app, phone)).toBeVisible();
  await shot(app, phone, 'large-hint');
});
