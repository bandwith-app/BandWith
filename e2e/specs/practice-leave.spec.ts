import type { Locator } from '@playwright/test';
import { test, expect, type App } from '../fixtures';
import { EVENT_IDS } from '../support/event';
import { eventOption, openCreate, SEED, systemBack } from '../support/flows';
import { FOCUS, isLaptop, openWithFocusSongs, type SeedNote } from '../support/live';
import { caseShot, serveTrack, steadyClock } from '../support/practice';
import { openRepertoire, openSong, playRecording, songPage } from '../support/songs';

/**
 * Leaving Practice stops the music (owner, 12-22): from the menu, a notification or a gig, the song went on
 * under the page that opened, its player over that page or beneath a panel. Now it stops, the page opens,
 * and a notice offers Resume: the same page, song and point.
 */

type SongRow = Record<string, unknown> & { id: string; title: string; audio_url?: string | null };
const SET = 'Rooftop set';

/** Rooftop set with a recording on every song, Ferry Lights first. */
async function prepare(app: App) {
  await serveTrack(app);
  await app.editDb((db) => {
    const songs = db.songs as SongRow[];
    const setlist = (db.setlists as { id: string; name: string; song_count?: number }[]).find((x) => x.name === SET)!;
    const of = (title: string) => songs.find((s) => s.title === title)!;
    of('Valerie').audio_url = of('Ferry Lights').audio_url;
    db.setlist_songs = [
      ...(db.setlist_songs as { setlist_id: string }[]).filter((x) => x.setlist_id !== setlist.id),
      ...['Ferry Lights', 'Valerie'].map((title, i) => ({ id: `row-${i}`, setlist_id: setlist.id, song_id: of(title).id, position: i + 1, set_number: 1, notes: null, created_at: '2026-11-01T12:00:00.000Z' })),
    ];
    setlist.song_count = 2;
  });
  await steadyClock(app);
}

const mini = (app: App) => app.page.getByRole('region', { name: app.t('Now playing') });
const reader = (app: App) => app.page.locator('.bw-fold-reader').filter({ visible: true });
const notice = (app: App) => app.page.locator('.bw-toast').filter({ has: app.page.getByRole('button', { name: app.t('Resume'), exact: true }) });
const resume = (app: App) => notice(app).getByRole('button', { name: app.t('Resume'), exact: true });
const twoPane = (app: App) => app.page.evaluate(() => document.documentElement.hasAttribute('data-bw-two-pane'));
const setlistPage = (app: App) => app.page.locator('.bw-pane-detail').filter({ hasText: SET, visible: true }).last();
/** Where the song is, by the player's own slider. */
const seconds = async (app: App) => Number(await mini(app).getByRole('slider').inputValue());
const push = async (app: App, detail: Record<string, unknown>) => {
  await app.page.evaluate((d) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: d })), detail);
  await app.settle();
};
/**
 * Another section: its tab, or its notification where the page covers the tabs (a phone, the closed Duo,
 * a tablet held upright: there Back comes first, and that alone already leaves).
 */
const goTo = async (app: App, tab: 'Home' | 'Calendar', screen: Record<string, unknown>) => {
  const button = app.page.getByRole('button', { name: new RegExp(`^${app.t(tab)}(,|$)`) }).filter({ visible: true }).first();
  const free = (await button.count()) > 0 && (await button.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
  }));
  if (free) await app.tab(tab);
  else await push(app, screen);
};
const goHome = (app: App) => goTo(app, 'Home', { screen: 'home' });
const goCalendar = (app: App) => goTo(app, 'Calendar', { screen: 'event' });
/** From a song's page to the Repertoire's list (one page at a time). */
const backToList = (app: App) =>
  // On the Duo it is in the strip at the side.
  app.page.getByRole('button', { name: new RegExp(`^(${app.t('Go back')}|${app.t('Back')}|${app.t('Back to repertoire')})`) }).filter({ visible: true }).last().click();
const closeReader = async (app: App) => {
  await reader(app).getByRole('button', { name: new RegExp(`^(${app.t('Close lyrics')}|${app.t('Close')})$`) }).first().click();
  await expect(reader(app)).toHaveCount(0);
};

/** Repertoire → Setlists → Rooftop set → Practice setlist, its lyrics closed, 12 seconds in. */
async function practiseSetlist(app: App) {
  await openRepertoire(app);
  await app.page
    .getByRole('tab', { name: new RegExp(`^${app.t('Setlists')}`) })
    .or(app.page.getByRole('button', { name: new RegExp(`^${app.t('Setlists')}`) }))
    .filter({ visible: true })
    .first()
    .click();
  await app.settle();
  await app.page.getByRole('button').filter({ hasText: SET, visible: true }).first().click();
  await app.settle();
  await setlistPage(app).getByRole('button', { name: app.t('Practice setlist') }).click();
  await expect(reader(app)).toBeVisible();
  await closeReader(app);
  await expect(mini(app)).toContainText('Ferry Lights');
  await mini(app).getByRole('slider').fill('12');
}

/** The music stopped and says so: nothing of the player is left. */
async function stopped(app: App, words: 'Practice stopped' | 'Music stopped' | RegExp) {
  await expect(notice(app)).toContainText(typeof words === 'string' ? app.t(words) : words);
  await expect(mini(app)).toHaveCount(0);
  expect(await app.page.evaluate(() => document.documentElement.hasAttribute('data-bw-mini-player'))).toBe(false);
}

/** The whole notice answers a tap, and nothing of the menu is under it. */
const noticeClear = (app: App) =>
  notice(app).evaluate((el) => {
    const b = el.getBoundingClientRect();
    const out: string[] = [];
    if (b.left < 0 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1) out.push('off the screen');
    for (const x of [b.left + 20, b.left + b.width / 2, b.right - 20]) {
      const hit = document.elementFromPoint(x, b.top + b.height / 2);
      if (!el.contains(hit)) out.push(`covered at ${Math.round(x)}`);
    }
    for (const nav of document.querySelectorAll('nav')) {
      const n = nav.getBoundingClientRect();
      if (n.width && n.height && n.left < b.right - 1 && n.right > b.left + 1 && n.top < b.bottom - 1 && n.bottom > b.top + 1) out.push('over the menu');
    }
    return out;
  });

test('a setlist practiced, then another section: it stops, and Resume brings it all back @smoke @desktop', async ({ app }, info) => {
  test.slow();
  await prepare(app);
  await practiseSetlist(app);
  await app.settle();
  await caseShot(app, info.project.name, 'practice-leave-1-playing');

  await goCalendar(app);
  await stopped(app, 'Practice stopped');
  await app.settle();
  expect(await noticeClear(app)).toEqual([]);
  // Its button answers 44 px high.
  expect(await resume(app).evaluate((el) => {
    const b = el.getBoundingClientRect();
    const at = (y: number) => el.contains(document.elementFromPoint(b.left + b.width / 2, y));
    return at(b.top + b.height / 2 - 21) && at(b.top + b.height / 2 + 21);
  })).toBe(true);
  // The focus stays where it was: the notice is read out, never jumped to.
  expect(await resume(app).evaluate((el) => el === document.activeElement)).toBe(false);
  await expect(app.page.locator('[data-bw-toast-live="status"]')).toContainText(app.t('Practice stopped'));
  await caseShot(app, info.project.name, 'practice-leave-2-notice');

  await resume(app).press('Enter');
  await expect(notice(app)).toHaveCount(0);
  await expect(mini(app)).toContainText('Ferry Lights');
  await expect(mini(app)).toContainText(app.t('{n} of {total} · {name}', { n: 1, total: 2, name: SET }));
  await expect(mini(app).getByRole('button', { name: app.t('Pause') })).toBeVisible();
  await expect(setlistPage(app).getByTestId('practiced-row')).toHaveCount(1);
  expect(await seconds(app)).toBeGreaterThanOrEqual(12);
  expect(await seconds(app)).toBeLessThan(39);
  await expect(reader(app)).toHaveCount(0);
  await app.settle();
  await caseShot(app, info.project.name, 'practice-leave-3-resumed');
  // It is the page's again: the next song plays, and leaving stops it once more.
  await mini(app).getByRole('button', { name: app.t('Next song') }).click();
  await expect(mini(app)).toContainText('Valerie');
  await goHome(app);
  await stopped(app, 'Practice stopped');
  await app.check('Home, after the music stopped');
});

test('a gig from a notification, then Back: each one leaves; the lyrics open at the time come back @smoke', async ({ app }) => {
  test.slow();
  await prepare(app);
  const two = await twoPane(app);
  await openRepertoire(app);
  await openSong(app, 'Ferry Lights');
  await songPage(app).getByRole('button', { name: new RegExp(`^${app.t('Practice')}`) }).filter({ visible: true }).first().click();
  await expect(reader(app)).toBeVisible();

  // A gig from a notification, over the lyrics: on one page it stops there.
  await push(app, { screen: 'event', eventId: EVENT_IDS.weeklyRehearsal });
  if (two) {
    // Two columns: the Repertoire is still on screen, so it goes on, its player over the list.
    await expect(mini(app)).toContainText('Ferry Lights');
    const box = (await mini(app).boundingBox())!;
    const gig = (await app.page.locator('.bw-event-detail').last().boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(gig.x + 1);
    await goHome(app);
  }
  await stopped(app, 'Practice stopped');
  await resume(app).click();
  await expect(two ? mini(app) : reader(app)).toContainText('Ferry Lights');
  await expect(app.page.locator('.bw-event-detail').filter({ visible: true })).toHaveCount(two ? 1 : 0);
  if (two) return;

  // A sheet over the page is not another page.
  await closeReader(app);
  await expect(mini(app)).toContainText('Ferry Lights');
  await songPage(app).getByRole('button', { name: app.t('Options'), exact: true }).click();
  await app.settle();
  await expect(mini(app).getByRole('button', { name: app.t('Pause') })).toHaveCount(1);
  await app.page.keyboard.press('Escape');
  await app.settle();
  // Back to the list: another page of the Repertoire.
  await backToList(app);
  await stopped(app, 'Practice stopped');
  await resume(app).click();
  await expect(songPage(app)).toBeVisible();
  await expect(mini(app)).toContainText('Ferry Lights');
});

test('a song played on its own: "Music stopped"; paused before leaving, nothing is said @smoke', async ({ app }) => {
  test.slow();
  await prepare(app);
  await openRepertoire(app);
  await openSong(app, 'Ferry Lights');
  await playRecording(app);
  await expect(mini(app)).toContainText('Ferry Lights');
  await goHome(app);
  await stopped(app, 'Music stopped');
  await resume(app).click();
  await expect(songPage(app)).toBeVisible();
  await expect(mini(app)).toContainText('Ferry Lights');
  await mini(app).getByRole('button', { name: app.t('Pause') }).click();
  await goHome(app);
  await app.settle();
  await expect(mini(app)).toHaveCount(0);
  await expect(notice(app)).toHaveCount(0);
});

test('a notification about the same setlist, another app in front, a form that asks first: it plays on @smoke', async ({ app }) => {
  test.slow();
  await prepare(app);
  await practiseSetlist(app);
  const id = ((await app.readDb()).setlists as { id: string; name: string }[]).find((x) => x.name === SET)!.id;
  await push(app, { screen: 'repertoire', focus: { kind: 'setlist', id } });
  await expect(mini(app).getByRole('button', { name: app.t('Pause') })).toBeVisible();
  await expect(setlistPage(app)).toBeVisible();
  await app.page.evaluate(() => {
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('blur'));
  });
  // Changes not saved: the question first, and Keep editing keeps the music.
  await setlistPage(app).getByRole('button', { name: app.t('Edit'), exact: true }).first().click();
  await app.settle();
  await setlistPage(app).getByRole('textbox').first().fill('Rooftop set, late');
  await app.page.evaluate(() => window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'home' } })));
  const ask = app.page.getByRole('button', { name: app.t('Keep editing'), exact: true });
  await expect(ask).toBeVisible();
  await expect(mini(app)).toHaveCount(1);
  await ask.click();
  await app.settle();
  await expect(mini(app)).toContainText('Ferry Lights');
  await expect(notice(app)).toHaveCount(0);
});

test('a form from the + menu: beside the list it plays on; a new gig takes the whole screen, it stops, and Resume comes back @smoke', async ({ app }) => {
  test.slow();
  await prepare(app);
  await practiseSetlist(app);
  const two = await twoPane(app);
  // The open Duo's strip has no + beside a setlist: its notification opens the same form.
  const plus = app.page.getByRole('button', { name: new RegExp(`^${app.t('Create')}(,|$)`) }).filter({ visible: true });
  const menu = two && (await plus.count()) > 0;
  if (menu) {
    // One in the page's column: the setlists stay beside it, with the player over them.
    await openCreate(app, 'Add personal gig');
    const form = app.page.getByRole('dialog', { name: app.t('Add personal gig') });
    await expect(form).toBeVisible();
    await expect(mini(app).getByRole('button', { name: app.t('Pause') })).toHaveCount(1);
    await expect(notice(app)).toHaveCount(0);
    const [player, box] = [(await mini(app).boundingBox())!, (await form.boundingBox())!];
    expect(player.x + player.width).toBeLessThanOrEqual(box.x + 1);
    await form.getByRole('button', { name: app.t('Close'), exact: true }).first().click();
    await expect(form).toHaveCount(0);
    await openCreate(app, 'New gig');
  } else await push(app, { screen: 'newGig' });
  await stopped(app, 'Practice stopped');
  // Its button stays free under the notice.
  const next = app.page.getByRole('button', { name: new RegExp(`^(${app.t('Next')}|${app.t('Create gig')})$`) }).filter({ visible: true }).last();
  const n = (await next.boundingBox())!;
  const m = (await notice(app).boundingBox())!;
  const apart = m.y + m.height <= n.y || m.y >= n.y + n.height || m.x + m.width <= n.x || m.x >= n.x + n.width;
  expect(apart, `the notice ${JSON.stringify(m)} is over the form's button ${JSON.stringify(n)}`).toBe(true);
  await resume(app).click();
  await expect(next).toHaveCount(0);
  await expect(setlistPage(app)).toBeVisible();
  await expect(mini(app)).toContainText('Ferry Lights');
  // To be seen and tapped, not only there: the page lifted itself over the closing form, and over the player.
  await mini(app).getByRole('button', { name: app.t('Pause') }).click({ trial: true });
});

/** Left with its lyrics open, then Resume: they are in front of `page`, a tap reaches them, and Back closes them first. */
async function lyricsBackOver(app: App, page: Locator) {
  await mini(app).getByRole('button', { name: app.t('Lyrics'), exact: true }).click();
  await expect(reader(app)).toBeVisible();
  await push(app, { screen: 'newGig' });
  await stopped(app, /./);
  await resume(app).click();
  await expect(reader(app)).toBeVisible();
  await app.settle();
  // A page may still go above what appears in its first moments (raiseLayer.ts, 1.5 s).
  await app.page.waitForTimeout(1700);
  await reader(app).getByRole('button', { name: new RegExp(`^(${app.t('Close lyrics')}|${app.t('Close')})$`) }).first().click({ trial: true });
  await systemBack(app);
  await expect(reader(app)).toHaveCount(0);
  await expect(page).toBeVisible();
  await expect(mini(app)).toHaveCount(1);
  await expect(notice(app)).toHaveCount(0);
}

test('a song left with its lyrics open: Resume brings them back in front, Back closes them first @smoke', async ({ app }) => {
  test.slow();
  await prepare(app);
  await openRepertoire(app);
  await openSong(app, 'Ferry Lights');
  await playRecording(app);
  await expect(mini(app)).toContainText('Ferry Lights');
  await lyricsBackOver(app, songPage(app));
});

test('a setlist left with its lyrics open: Resume brings them back in front of its page; closed by hand, they stay closed @smoke', async ({ app }) => {
  test.slow();
  await prepare(app);
  await practiseSetlist(app);
  await lyricsBackOver(app, setlistPage(app));
  // Closed and left at once: the player comes back alone.
  await mini(app).getByRole('button', { name: app.t('Lyrics'), exact: true }).click();
  await expect(reader(app)).toBeVisible();
  await reader(app).getByRole('button', { name: new RegExp(`^(${app.t('Close lyrics')}|${app.t('Close')})$`) }).first().click();
  await push(app, { screen: 'newGig' });
  await stopped(app, 'Practice stopped');
  await resume(app).click();
  await expect(mini(app)).toContainText('Ferry Lights');
  await expect(reader(app)).toHaveCount(0);
  await mini(app).getByRole('button', { name: app.t('Pause') }).click({ trial: true });
});

test('two columns: with the lyrics open, another setlist or song tapped in the list opens in front @smoke', async ({ app }) => {
  test.slow();
  test.skip(!(await twoPane(app)), 'One page at a time: the lyrics take the whole screen.');
  await prepare(app);
  await practiseSetlist(app);
  const OTHER = 'Weekly rehearsal';
  // In the Repertoire's list: Home, behind it, has a "Weekly rehearsal" of its own.
  const row = (name: string) => app.page.getByTestId('repertoire-hub').getByRole('button').filter({ hasText: name, visible: true }).first();
  const lyrics = async () => {
    await mini(app).getByRole('button', { name: app.t('Lyrics'), exact: true }).click();
    await expect(reader(app)).toBeVisible();
    await app.settle();
  };
  const inFront = async (name: string) => {
    await expect(reader(app)).toHaveCount(0);
    const page = app.page.locator('.bw-pane-detail').filter({ hasText: name, visible: true }).last();
    await expect(page.getByRole('heading', { name, exact: true }).first()).toBeVisible();
    await page.getByRole('button', { name: app.t('Options'), exact: true }).first().click({ trial: true });
    // The song plays on, in the small player.
    await expect(mini(app).getByRole('button', { name: app.t('Pause') })).toHaveCount(1);
  };
  await lyrics();
  await row(OTHER).click();
  await inFront(OTHER);
  // The same once Resume has brought the lyrics back.
  await row(SET).click();
  await expect(setlistPage(app)).toBeVisible();
  await lyrics();
  await push(app, { screen: 'newGig' });
  await stopped(app, 'Practice stopped');
  await resume(app).click();
  await expect(reader(app)).toContainText('Ferry Lights');
  await app.settle();
  await row(OTHER).click();
  await inFront(OTHER);
});

test('two columns: a quote edited beside the list, it plays on @smoke', async ({ app }) => {
  test.slow();
  test.skip(!(await twoPane(app)), 'One page at a time: the gig alone already stopped it.');
  await prepare(app);
  await practiseSetlist(app);
  const gig = ((await app.readDb()).events as { id: string; title: string }[]).find((x) => x.title === SEED.tentativeGig)!;
  await push(app, { screen: 'event', eventId: gig.id });
  await expect(mini(app)).toContainText('Ferry Lights');
  await eventOption(app, 'Edit quote');
  const form = app.page.locator('[data-wizard-type=quote]').filter({ visible: true }).last();
  await expect(form).toBeVisible();
  await app.settle();
  await expect(mini(app).getByRole('button', { name: app.t('Pause') })).toHaveCount(1);
  await expect(notice(app)).toHaveCount(0);
  const [player, box] = [(await mini(app).boundingBox())!, (await form.boundingBox())!];
  expect(player.x + player.width).toBeLessThanOrEqual(box.x + 1);
});

test('a suggestion heard, then Home: Resume opens that same suggestion @smoke', async ({ app }) => {
  test.slow();
  await prepare(app);
  await app.editDb((db) => {
    const songs = db.songs as SongRow[];
    songs.find((s) => s.title === 'Lantern Street')!.audio_url = songs.find((s) => s.title === 'Ferry Lights')!.audio_url;
  });
  await steadyClock(app);
  const wanted = ((await app.readDb()).song_suggestions as { id: string; kind: string; status: string }[]).find((x) => x.kind === 'new_song' && x.status === 'pending')!;
  await push(app, { screen: 'songSuggestions', suggestionId: wanted.id });
  const page = app.page.getByRole('dialog', { name: app.t('Suggestions'), exact: true });
  const itsSong = page.getByText('Lantern Street').filter({ visible: true });
  const accept = page.getByRole('button', { name: app.t('Accept'), exact: true });
  await expect(accept).toBeVisible();
  await expect(itsSong.first()).toBeVisible();
  await page.getByRole('button', { name: new RegExp(`${app.t('Play')}( |$)`) }).filter({ visible: true }).first().click();
  await expect(mini(app)).toContainText('Lantern Street');
  await goHome(app);
  await stopped(app, 'Music stopped');
  await resume(app).click();
  await expect(accept).toBeVisible();
  await expect(itsSong.first()).toBeVisible();
  await expect(mini(app)).toContainText('Lantern Street');
  await expect(mini(app).getByRole('button', { name: app.t('Pause') })).toBeVisible();
});

/** A note from last week's rehearsal on a song with a recording, for me. */
const NOTES: SeedNote[] = [{ id: '20000000-0000-4000-8000-000000000b09', song: FOCUS[0], preset: 'tempo', body: 'Tempo: 96', forMe: true, byOther: true, daysBefore: 7 }];

test('To practice: the lyrics closed, it plays on over that list; closed, it stops; Resume brings it back @smoke', async ({ app }) => {
  test.slow();
  await openWithFocusSongs(app, undefined, NOTES);
  await serveTrack(app);
  await app.editDb((db) => {
    const songs = db.songs as SongRow[];
    songs.find((s) => s.title === FOCUS[0])!.audio_url = songs.find((s) => s.title === 'Ferry Lights')!.audio_url;
  });
  await steadyClock(app);
  if (isLaptop()) {
    // Laptop pose: Home is under the Band desk; the Repertoire's own row opens the same list.
    await openRepertoire(app);
    await app.page.getByRole('button', { name: new RegExp(`^${app.t('To practice')}`) }).filter({ visible: true }).first().click();
  } else await app.page.getByRole('button', { name: `${app.t('See all')}: ${app.t('To practice')}` }).click();
  await app.settle();
  const list = app.page.getByRole('dialog', { name: app.t('To practice'), exact: true });
  await list.getByRole('button', { name: app.t('Open {title}', { title: FOCUS[0] }) }).click();
  await expect(reader(app)).toBeVisible();
  // Practice plays the recording; Play beside it only moves the words.
  await reader(app).getByRole('button', { name: new RegExp(`^${app.t('Practice')}\\s*\\d`) }).filter({ visible: true }).first().click();
  await expect(app.page.getByRole('region', { name: app.t('Practice player') })).toBeVisible();
  await closeReader(app);
  await expect(mini(app)).toContainText(FOCUS[0]);
  await app.settle();
  // Over its own list, never over Home beside it.
  const [player, page] = [(await mini(app).boundingBox())!, (await list.boundingBox())!];
  expect(player.x).toBeGreaterThanOrEqual(page.x - 1);
  expect(player.x + player.width).toBeLessThanOrEqual(page.x + page.width + 1);
  await systemBack(app);
  await stopped(app, 'Practice stopped');
  await resume(app).click();
  await expect(list).toBeVisible();
  await expect(mini(app)).toContainText(FOCUS[0]);
  await lyricsBackOver(app, list);
});

test('a song just deleted, then another one left: Undo and Resume both answer @smoke', async ({ app }) => {
  test.skip(await twoPane(app), 'beside its list the music goes on: the two never meet');
  test.slow();
  await prepare(app);
  const db = await app.readDb();
  const used = new Set((db.setlist_songs as { song_id: string }[]).map((x) => x.song_id));
  const spare = (db.songs as SongRow[]).find((s) => !used.has(s.id) && !['Ferry Lights', 'Paper Boats'].includes(s.title))!;
  // Undo waits 10 s: longer here, a slow machine takes that to get to the other song.
  await app.page.evaluate(() => {
    const real = window.setTimeout.bind(window);
    window.setTimeout = ((f: TimerHandler, ms?: number, ...rest: unknown[]) => real(f, ms === 10_000 ? 60_000 : ms, ...rest)) as typeof window.setTimeout;
  });
  await openRepertoire(app);
  await openSong(app, spare.title);
  await songPage(app).getByRole('button', { name: app.t('Options'), exact: true }).click();
  // Its name goes on with its hint, "You can undo for 10 seconds".
  await app.page.getByRole('dialog').filter({ visible: true }).last().getByRole('button', { name: new RegExp(`^${app.t('Delete')}`) }).click();
  await app.settle();
  const undo = app.page.getByRole('button', { name: app.t('Undo'), exact: true }).filter({ visible: true });
  await expect(undo).toHaveCount(1);
  await openSong(app, 'Ferry Lights');
  await playRecording(app);
  await expect(mini(app)).toContainText('Ferry Lights');
  // Back to the list: leaving the Repertoire itself would finish the delete, and its Undo would go.
  await backToList(app);
  await stopped(app, 'Music stopped');
  await app.settle();
  await undo.click({ trial: true });
  await resume(app).click({ trial: true });
});

test('the Duo folded with a gig open over the song: the list it played over is gone, so it stops @smoke', async ({ app }) => {
  const book = await app.page.evaluate(() => typeof (window as unknown as { __bwApplyRegions?: unknown }).__bwApplyRegions === 'function');
  test.skip(!book || !(await twoPane(app)), 'needs the Duo open on two pages');
  test.slow();
  await prepare(app);
  await openRepertoire(app);
  await openSong(app, 'Ferry Lights');
  await playRecording(app);
  await push(app, { screen: 'event', eventId: EVENT_IDS.weeklyRehearsal });
  await expect(mini(app)).toContainText('Ferry Lights');
  await app.page.setViewportSize({ width: 466, height: 678 });
  await app.page.evaluate(() =>
    (window as unknown as { __bwApplyRegions: (r: unknown) => void }).__bwApplyRegions({
      status: { x: 382, y: 0, w: 84, h: 82, edge: 'right' },
      division: null,
      hinge: { status: 'closed', angle: 0 },
      viewport: { w: 466, h: 678 },
    }),
  );
  await stopped(app, 'Music stopped');
});
