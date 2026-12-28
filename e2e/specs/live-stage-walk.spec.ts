import { test, expect, type App } from '../fixtures';
import { eventDetail, isWide, openEvent, SEED } from '../support/flows';
import { savedSetlistButton, showGigSetlist } from '../support/event';
import { big, member, openLiveOn, state, transport } from '../support/liveBand';
import { exitLive, expectSong, liveDialog, openSetlistView, songName, songOnScreen } from '../support/live';
import { settle } from '../support/settle';

/**
 * What went wrong on stage in the walk of Dec 27: a song touched by mistake moved the whole band with no way
 * back, Live opened on a setlist that was not the one on the page, and nothing said where a set ends.
 */
/** What the song's name says to a screen reader, in every layout: "05/11 … Last of set 1. Next: …". */
const strip = (app: App) => songName(app.page);
const next = (app: App) => transport(app.page).getByRole('button', { name: app.t('Next song'), exact: true }).click();

test('Next by mistake while the song plays: Undo puts the whole band back, and the song goes on', async ({ app }) => {
  test.slow();
  await openLiveOn(app, SEED.gigToday);
  const other = await member(app, SEED.gigToday);
  const first = (await songOnScreen(app.page).innerText()).trim();
  await big(app.page).click();
  await expect(app.page.locator('[data-line="1:0"][data-follow-now]').first()).toBeAttached({ timeout: 25_000 });
  await next(app);
  // It is offered for 3 seconds: nothing is waited for in between.
  await app.page.locator('[data-swipe-undo]').filter({ visible: true }).first().click();
  await expectSong(app.page, first);
  await expectSong(other, first);
  // Running still, further on: not from the top.
  await state(app.page, 'going');
  await expect(app.page.locator('[data-line^="1:"][data-follow-now]').first()).toBeAttached();
  await expect(other.locator('[data-line^="1:"][data-follow-now]').first()).toBeAttached();
});

test('two sets: named in the list, and the last song of the first one says so', async ({ app }) => {
  await openEvent(app, SEED.gigToday);
  await app.button('Open Live', { exact: true }).first().click();
  await app.settle();
  const name = app.t('Last of set {n}', { n: 1 });
  await expect(strip(app)).not.toHaveAttribute('aria-label', new RegExp(name));
  for (let i = 0; i < 4; i++) await next(app);
  await expect(strip(app)).toHaveAttribute('aria-label', new RegExp(name));
  await app.check('the last song of set 1');
  await openSetlistView(app);
  const list = app.page.getByRole('list', { name: app.t('Setlist') }).filter({ visible: true }).first();
  await expect(list.locator('[data-set-head]')).toHaveText([app.t('Set {n}', { n: 1 }), app.t('Set {n}', { n: 2 })], { ignoreCase: true });
  await app.check('the sets in the setlist');
});

test('setlist changes not saved: Live asks, and opens without them if that is the answer', async ({ app }) => {
  await openEvent(app, SEED.gigToday);
  const songs = await showGigSetlist(app);
  await savedSetlistButton(app, songs).click();
  await app.page.getByRole('button', { name: /Wedding — dinner \+ party/i }).last().click();
  await app.settle();
  const close = app.page.getByRole('button', { name: app.t('Close sheet'), exact: true }).filter({ visible: true });
  if (await close.count()) await close.last().click();
  await app.settle();
  await app.button('Open Live', { exact: true }).first().click();
  const ask = app.page.getByRole('dialog', { name: app.t('Save the setlist changes?') });
  await expect(ask).toBeVisible();
  await expect(liveDialog(app, SEED.gigToday)).toHaveCount(0);
  await app.check('Live asks about the setlist changes');
  await ask.getByRole('button', { name: app.t('Open without them') }).click();
  await expect(liveDialog(app, SEED.gigToday)).toBeAttached();
  await expectSong(app.page, 'Superstition');
});

test('no signal: the line over Live stops promising that the band follows', async ({ app, context }) => {
  await openEvent(app, SEED.gigToday);
  const bar = eventDetail(app).getByTestId('ed-primary-bar');
  await expect(bar).toContainText(app.t('The band follows your screen'));
  await context.setOffline(true);
  await expect(bar).toContainText(app.t("Offline · the band can't follow you"));
  await app.check('the way into Live with no signal');
  await context.setOffline(false);
  await expect(bar).toContainText(app.t('The band follows your screen'));
});

test('a member with no signal: one truth on the screen, and it follows again by itself', async ({ app, context }) => {
  test.slow();
  await openLiveOn(app, SEED.gigToday);
  const other = await member(app, SEED.gigToday);
  await state(other, 'following');
  await context.setOffline(true);
  await state(other, 'cut');
  await expect(transport(other)).toContainText(app.t('No signal'));
  await expect(other.getByText(app.t('Offline · not following')).filter({ visible: true }).first()).toBeVisible();
  await context.setOffline(false);
  await state(other, 'following');
});

test('Play setlist on the gig: only for you, and nothing starts before Play', async ({ app }) => {
  await openEvent(app, SEED.gigToday);
  if (await isWide(app)) await eventDetail(app).getByRole('tab', { name: app.t('Setlist') }).click();
  else await eventDetail(app).getByTestId('tile-setlist').click();
  await app.button('Play setlist', { exact: true }).first().click();
  const card = app.page.locator('[data-song-soon="tap"]').filter({ visible: true }).first();
  await expect(card).toContainText(app.t('Only for you'));
  await app.page.waitForTimeout(4_000);
  await expect(card).toBeVisible();
  await app.check('Play setlist waits');
  await card.getByRole('button').click();
  await expect(card).toHaveCount(0);
});

test('the leader’s phone is gone: the other admin takes the lead from the song', async ({ app }) => {
  test.slow();
  await openLiveOn(app, SEED.gigToday);
  await big(app.page).click();
  const other = await member(app, SEED.gigToday, 'admin');
  const take = transport(other).getByRole('button', { name: app.t('Take the lead') });
  await expect(take).toHaveCount(0);
  await app.page.goto('about:blank');
  await expect(take).toBeVisible({ timeout: 30_000 });
  // A tap meant for what stood there a moment ago does nothing (the bar's own rule).
  await other.waitForTimeout(1_500);
  await take.click();
  // It leads now: the same bar as every leader's.
  await expect(take).toHaveCount(0);
  await expect(other.getByText(app.t('Leading'), { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await expect(big(other)).toHaveAttribute('data-state', /^(play|going)$/);
});

// The third walk, R1: "In sync with the leader" over Live with nobody there.
test('the gig page says in sync only while somebody leads', async ({ app }) => {
  await openLiveOn(app, SEED.gigToday);
  const other = await member(app, SEED.gigToday);
  await exitLive({ ...app, page: other, settle: () => settle(other), button: (n: string, o: { exact?: boolean } = {}) => other.getByRole('button', { name: app.t(n), exact: o.exact ?? false }).filter({ visible: true }) } as unknown as App);
  const said = (words: string) => other.getByText(words).filter({ visible: true }).first();
  await expect(said(app.t('In sync with {name}', { name: '' }).trim())).toBeVisible();
  await app.page.close();
  await expect(said(app.t('Waiting for the leader'))).toBeVisible();
  // …and Live, opened now, says the same.
  await other.getByRole('button', { name: app.t('Open Live'), exact: true }).filter({ visible: true }).first().click();
  await state(other, 'alone');
  await expect(big(other)).toContainText(app.t('Waiting for the leader'), { ignoreCase: true });
});

// The third walk, R6: "VORSCHAU · 02/…". Whatever else the line says, the song's number is whole.
test('a look at another song: its number is never cut', async ({ app }) => {
  await openLiveOn(app, SEED.gigToday);
  const other = await member(app, SEED.gigToday);
  if ((other.viewportSize()?.width ?? 0) < 600) await other.setViewportSize({ width: 360, height: 780 });
  await transport(other).getByRole('button', { name: app.t('Next song'), exact: true }).click();
  await state(other, 'back');
  const where = other.locator('[data-v2-where]').filter({ visible: true });
  if (!(await where.count())) return; // a rail or a page of its own beside the song: the number is in the list
  const cut = await where.evaluate((el) => {
    const room = el.closest('[data-v2-status]')!.getBoundingClientRect();
    return el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline' ? 'cut' : el.getBoundingClientRect().right > room.right + 0.5 ? 'out' : '';
  });
  expect(cut).toBe('');
  await expect(where).toHaveText(/^02\/\d\d$/);
});
