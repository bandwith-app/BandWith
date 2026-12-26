import { test, expect, type App } from '../fixtures';
import { caseShot, leaveSong, openSetlist, playButton, playing, serveTrack, setlistOf, steadyClock } from '../support/practice';
import { songPage } from '../support/songs';

/**
 * A setlist played with its songs closed (owner, 12-22, on a computer): the browser's own player only
 * moved by seconds in the same song, the app had no way to the next one, the setlist stopped at the end
 * of a song and its page looked as if nothing had started. In 2.0 "Practice setlist" is "Play setlist" and
 * its songs open on the song page; the promises are the same.
 */
const SET = 'Rooftop set';

/** Ferry Lights and Valerie with a recording, Superstition between them with none. */
const rooftop = (app: App) =>
  setlistOf(app, SET, ['Ferry Lights', 'Superstition', 'Valerie'], (of) => {
    of('Valerie').audio_url = of('Ferry Lights').audio_url;
    of('Superstition').audio_url = null;
  });

/** The system's media controls, stood in for: what the app tells them, and their buttons (`press`). Before the page loads (rooftop reloads it). */
async function watchMedia(app: App) {
  await app.page.addInitScript(() => {
    const handlers: Record<string, ((d: { action: string }) => void) | null> = {};
    const ms = { metadata: null, playbackState: 'none', setPositionState() {}, setActionHandler: (a: string, h: ((d: { action: string }) => void) | null) => void (handlers[a] = h) };
    Object.defineProperty(navigator, 'mediaSession', { configurable: true, value: ms });
    Object.assign(window, { __media: { ms, handlers }, MediaMetadata: class { constructor(d: object) { Object.assign(this, d); } } });
  });
}
type Media = { ms: { metadata: { title: string; album: string } | null; playbackState: string }; handlers: Record<string, unknown> };
const media = (app: App) =>
  app.page.evaluate(() => {
    const { ms, handlers } = (window as unknown as { __media: Media }).__media;
    return { title: ms.metadata?.title ?? null, album: ms.metadata?.album ?? null, state: ms.playbackState, previous: !!handlers.previoustrack, next: !!handlers.nexttrack, seconds: !!handlers.seekforward };
  });
const press = (app: App, action: string) =>
  app.page.evaluate((a) => (window as unknown as { __media: { handlers: Record<string, (d: { action: string }) => void> } }).__media.handlers[a]({ action: a }), action);

test('Play setlist goes on with its songs closed: the next song, previous and next, its page @smoke @desktop', async ({ app }, info) => {
  test.slow();
  await serveTrack(app);
  await watchMedia(app);
  await rooftop(app);
  await steadyClock(app);
  const { page } = app;
  const panel = await openSetlist(app, SET);
  const start = panel.getByRole('button', { name: app.t('Play setlist'), exact: true });
  await start.click();

  // The song page, where it is in the setlist, playing.
  await expect(songPage(app).locator('[data-set-place]').first()).toContainText(app.t('{n} of {total}', { n: 1, total: 3 }));
  await playing(app);
  await leaveSong(app);

  // The mini player: where it is, Previous off at the start, Next on.
  const mini = page.getByRole('region', { name: app.t('Now playing') });
  const place = (n: number) => app.t('{n} of {total} · {name}', { n, total: 3, name: SET });
  await expect(mini).toContainText('Ferry Lights');
  await expect(mini).toContainText(place(1));
  await expect(mini.getByRole('button', { name: app.t('Previous song') })).toBeDisabled();
  await expect(mini.getByRole('button', { name: app.t('Next song') })).toBeEnabled();
  // The setlist's page: running, its song marked.
  await expect(start).toHaveCount(0);
  await expect(panel.getByRole('button', { name: app.t('Pause'), exact: true })).toBeVisible();
  const row = panel.getByTestId('practiced-row');
  await expect(row).toHaveCount(1);
  const marked = () => row.evaluate((el) => el.parentElement?.textContent ?? '');
  expect(await marked()).toContain('Ferry Lights');
  // The system's controls: the song, the setlist, songs instead of seconds.
  await expect.poll(() => media(app)).toEqual({ title: 'Ferry Lights', album: SET, state: 'playing', previous: false, next: true, seconds: false });
  await app.settle();
  await caseShot(app, info.project.name, 'setlist-1-playing');

  // Its page pauses and resumes it.
  await panel.getByRole('button', { name: app.t('Pause'), exact: true }).click();
  await expect(panel.getByRole('button', { name: app.t('Resume'), exact: true })).toBeVisible();
  await expect.poll(async () => (await media(app)).state).toBe('paused');
  await panel.getByRole('button', { name: app.t('Resume'), exact: true }).click();

  // The song ends: Valerie starts by itself (Superstition has nothing to play), the page stays closed.
  await mini.getByRole('slider').fill('39');
  await expect(mini).toContainText('Valerie', { timeout: 20_000 });
  await expect(mini).toContainText(place(3));
  await expect(mini.getByRole('button', { name: app.t('Pause') })).toBeVisible();
  await expect(mini.getByRole('button', { name: app.t('Next song') })).toBeDisabled();
  await expect(songPage(app)).toHaveCount(0);
  expect(await marked()).toContain('Valerie');
  await expect.poll(() => media(app)).toEqual({ title: 'Valerie', album: SET, state: 'playing', previous: true, next: false, seconds: false });
  await caseShot(app, info.project.name, 'setlist-2-next');

  // Previous from outside the app.
  await press(app, 'previoustrack');
  await expect(mini).toContainText('Ferry Lights');
  await expect(songPage(app)).toHaveCount(0);

  // The song again, still in the setlist: playing from where it is.
  await mini.getByRole('button', { name: app.t('Lyrics'), exact: true }).click();
  await expect(songPage(app).locator('[data-set-place]').first()).toContainText(app.t('{n} of {total}', { n: 1, total: 3 }));
  await expect(playButton(app)).toHaveAttribute('data-play', 'playing');
  // One player on screen: the page's.
  await expect(mini).toHaveCount(0);
  await leaveSong(app);
  await expect(mini).toContainText('Ferry Lights');
  await mini.getByRole('button', { name: app.t('Next song') }).click();
  await expect(mini).toContainText('Valerie');

  // Closing the player ends it all.
  await mini.getByRole('button', { name: app.t('Close the player') }).click();
  await expect(mini).toHaveCount(0);
  await expect(start).toBeVisible();
  await expect(row).toHaveCount(0);
  await expect.poll(() => media(app)).toEqual({ title: null, album: null, state: 'none', previous: false, next: false, seconds: false });
});
