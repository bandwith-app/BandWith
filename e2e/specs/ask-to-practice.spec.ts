import { test, expect, type App } from '../fixtures';
import { openRepertoire, openSong, openSongOptions, songPage } from '../support/songs';
import { cutText, largeText } from '../support/largeText';

/** "Ask to practice" (370, 371): an admin asks some of the band for a song; it is in their To practice, and one line in the song's menu. A member keeps it for themselves, or suggests it. */
const SONG = 'Last Train to Bay Ridge';
const WORDS = 'Listen to the ending';
type Rows = Record<string, Array<Record<string, unknown>>>;

const askSheet = (app: App) => app.page.getByRole('dialog', { name: app.t('Ask to practice') });
async function openAsk(app: App) {
  await openSongOptions(app);
  await app.page.getByRole('dialog').filter({ visible: true }).last().getByText(app.t('Ask to practice'), { exact: true }).click();
  await expect(askSheet(app)).toBeVisible();
}
const asks = async (app: App) => {
  const db = (await app.readDb()) as unknown as Rows;
  return (db.rehearsal_notes ?? []).filter((n) => !n.event_id).map((n) => ({ ...n, people: (db.rehearsal_note_assignees ?? []).filter((a) => a.note_id === n.id) }));
};
/** Marta asks me. */
const askedByMarta = (app: App) =>
  app.editDb((raw, { me }) => {
    const db = raw as unknown as Rows;
    const song = db.songs.find((s) => s.title === SONG)!;
    const marta = db.profiles.find((p) => /Marta/.test(String(p.full_name)))!;
    const at = new Date(Date.now() - 20 * 60_000).toISOString();
    const id = '00000000-0000-4000-8000-0000000a5c01';
    (db.rehearsal_notes = db.rehearsal_notes ?? []).unshift({ id, band_id: song.band_id, event_id: null, occurrence_date: at.slice(0, 10), session_id: null, song_id: song.id, song_title: SONG, preset: null, section: null, line: null, body: WORDS, scope: 'members', status: 'open', marked_at_s: null, created_by: marta.id, ok_by: null, ok_at: null, created_at: at, updated_at: at });
    (db.rehearsal_note_assignees = db.rehearsal_note_assignees ?? []).unshift({ note_id: id, user_id: me, practised_at: null, created_at: at });
  });
const asked = (app: App) => app.page.locator('[data-asked]').filter({ visible: true });

test('@smoke @desktop an admin asks one person: it is saved for them alone, and asking again says who hasn’t yet', async ({ app }) => {
  await openRepertoire(app);
  await openSong(app, SONG);
  await openAsk(app);
  const sheet = askSheet(app);
  await expect(sheet.getByRole('button', { name: app.t('Send'), exact: true })).toBeDisabled();
  await sheet.getByRole('checkbox', { name: /Sam/ }).click();
  await sheet.getByLabel(app.t('A few words (optional)')).fill(WORDS);
  await app.check('Ask to practice');
  await sheet.getByRole('button', { name: app.t('Send'), exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(async () => (await asks(app)).map((n) => [(n as Record<string, unknown>).body, n.people.length])).toEqual([[WORDS, 1]]);
  // My own page stays only the song.
  await expect(asked(app)).toHaveCount(0);
  await expect(app.page.getByRole('group', { name: app.t('From rehearsals') }).filter({ visible: true })).toHaveCount(0);
  await openAsk(app);
  await expect(askSheet(app).getByRole('checkbox', { name: /Sam/ })).toContainText(app.t('Not yet'));
  await expect(askSheet(app).getByRole('checkbox', { name: /Lena/ })).not.toContainText(app.t('Not yet'));
});

test('@smoke @desktop the whole band, with no words', async ({ app }) => {
  await openRepertoire(app);
  await openSong(app, SONG);
  await openAsk(app);
  const sheet = askSheet(app);
  await sheet.getByRole('checkbox', { name: app.t('The whole band'), exact: true }).click();
  await expect(sheet.getByRole('checkbox', { checked: false })).toHaveCount(0);
  await sheet.getByRole('button', { name: app.t('Send'), exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(async () => (await asks(app)).map((n) => n.people.length)).toEqual([4]);
});

test('@smoke @desktop who is asked: To practice, the song with one line in its menu, a tap leaves only the song, marked it is done', async ({ app }) => {
  await askedByMarta(app);
  await app.setRole('member');
  await openRepertoire(app);
  // Home has the words too, under the Repertoire.
  await app.page.getByRole('button', { name: new RegExp(`^${app.t('To practice')}`) }).filter({ visible: true }).last().click();
  const page = app.page.getByRole('dialog', { name: app.t('To practice') });
  await expect(page.getByText(app.t('{name} asks you to practice it', { name: 'Marta C.' }))).toBeVisible();
  await page.getByText(SONG, { exact: true }).first().click();
  await expect(asked(app)).toContainText(WORDS);
  await app.check('The song somebody asked for');
  // The line covers none of the page's own first words.
  await expect.poll(() => app.page.evaluate(() => {
    const line = [...document.querySelectorAll('[data-asked]')].pop()!;
    const page = line.closest('[data-testid="song-reading"]')!;
    page.querySelector('[data-song-body]')!.scrollTop = 0;
    return page.querySelector('[data-took-place]')!.getBoundingClientRect().top - line.getBoundingClientRect().bottom;
  })).toBeGreaterThanOrEqual(-1);
  const mark = asked(app).getByRole('button', { name: app.t('Mark practiced'), exact: true });
  // Beside the list, and on the Laptop pose's Deck, the menu is simply there.
  if (!/laptop|book/.test(test.info().project.name)) {
    // One tap: only the song. Another: the menu, and the line in it.
    const words = songPage(app).getByText('Leave the porch light', { exact: false }).first();
    await words.click();
    await expect(page.or(app.page.locator('[data-menu="top"][data-away]')).first()).toBeAttached();
    await expect.poll(() => app.page.locator('[data-menu="top"]').last().getAttribute('data-away')).not.toBeNull();
    await app.settle();
    await words.click();
  }
  await mark.click();
  await expect(asked(app).getByRole('button', { name: app.t('Practiced'), exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => !!(await asks(app))[0].people[0].practised_at).toBe(true);
});

/** A member of the band suggests it. */
const suggestedBy = (app: App, who: RegExp, n: number, message: string | null) =>
  app.editDb((raw) => {
    const db = raw as unknown as Rows;
    const song = db.songs.find((s) => s.title === SONG)!;
    const by = db.profiles.find((p) => who.test(String(p.full_name)))!;
    const at = new Date(Date.now() - n * 60_000).toISOString();
    (db.song_suggestions = db.song_suggestions ?? []).unshift({ id: `00000000-0000-4000-8000-0000000a5d0${n}`, band_id: song.band_id, song_id: song.id, song_title: song.title, kind: 'practice', proposed: {}, original: {}, message, status: 'pending', reason: null, applied: null, created_by: by.id, created_at: at, reviewed_by: null, reviewed_at: null });
  });
const ideas = async (app: App) => (((await app.readDb()) as unknown as Rows).song_suggestions ?? []).filter((g) => g.kind === 'practice');
const forSheet = (app: App) => app.page.getByRole('dialog', { name: app.t('Who is it for?') });
async function openFor(app: App) {
  await openSongOptions(app);
  await app.page.getByRole('dialog').filter({ visible: true }).last().getByText(app.t('Ask to practice'), { exact: true }).click();
  await expect(forSheet(app)).toBeVisible();
}

test('@smoke @desktop a member, only for me: in my To practice, marked it goes; no admin is asked anything', async ({ app }) => {
  await app.setRole('member');
  await openRepertoire(app);
  await openSong(app, SONG);
  await openFor(app);
  await forSheet(app).getByLabel(app.t('A few words (optional)')).fill(WORDS);
  await app.check('Ask to practice, a member');
  await forSheet(app).getByRole('button', { name: app.t('Add'), exact: true }).click();
  await expect(forSheet(app)).toBeHidden();
  await expect.poll(async () => (await asks(app)).map((n) => [(n as Record<string, unknown>).only_me, (n as Record<string, unknown>).body, n.people.length])).toEqual([[true, WORDS, 1]]);
  expect(await ideas(app)).toHaveLength(0);
  await expect(asked(app)).toContainText(WORDS);
  await asked(app).getByRole('button', { name: app.t('Mark practiced'), exact: true }).click();
  await expect.poll(async () => !!(await asks(app))[0].people[0].practised_at).toBe(true);
});

test('@smoke @desktop a member, for the band: it goes to the admins, and the song says it waits', async ({ app }) => {
  await app.setRole('member');
  await openRepertoire(app);
  await openSong(app, SONG);
  await openFor(app);
  await forSheet(app).getByRole('radio', { name: new RegExp(`^${app.t('The band')}`) }).click();
  await forSheet(app).getByLabel(app.t('A few words (optional)')).fill(WORDS);
  await app.check('An idea for the band');
  await forSheet(app).getByRole('button', { name: app.t('Send'), exact: true }).click();
  await expect(forSheet(app)).toBeHidden();
  await expect.poll(async () => (await ideas(app)).map((g) => [g.message, g.status])).toEqual([[WORDS, 'pending']]);
  expect(await asks(app)).toHaveLength(0);
  // Said again: it takes the place of the first.
  await openFor(app);
  await expect(forSheet(app).getByRole('radio', { name: new RegExp(app.t('You suggested it already. Sending again takes its place.')) })).toBeVisible();
  await forSheet(app).getByRole('radio', { name: new RegExp(`^${app.t('The band')}`) }).click();
  await forSheet(app).getByRole('button', { name: app.t('Send'), exact: true }).click();
  await expect(forSheet(app)).toBeHidden();
  await expect.poll(async () => (await ideas(app)).map((g) => g.status).sort()).toEqual(['pending', 'withdrawn']);
});

/** The admin's list of suggestions, from the Repertoire. */
async function openSuggestions(app: App) {
  await openRepertoire(app);
  await app.page.getByRole('button', { name: new RegExp(app.t('Suggestions from members')) }).filter({ visible: true }).last().click();
  const list = app.page.getByRole('dialog', { name: app.t('Suggestions'), exact: true });
  await expect(list).toBeVisible();
  return list;
}

test('@smoke @desktop two members suggest the same song: one row, the sheet filled in, sent to the whole band; the list is still there', async ({ app }) => {
  await suggestedBy(app, /Sam/, 2, WORDS);
  await suggestedBy(app, /Marta/, 1, null);
  const list = await openSuggestions(app);
  const row = list.getByRole('button', { name: new RegExp(SONG) });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(/Marta.*Sam/);
  await app.check('A song to practice, suggested');
  await row.click();
  const sheet = askSheet(app);
  await expect(sheet.locator('[data-idea]')).toContainText(/Marta.*Sam/);
  await expect(sheet.getByRole('checkbox', { checked: false })).toHaveCount(0);
  await expect(sheet.getByLabel(app.t('A few words (optional)'))).toHaveValue(WORDS);
  await app.check('The ask filled in');
  await sheet.getByRole('button', { name: app.t('Send'), exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(async () => (await asks(app)).map((n) => [(n as Record<string, unknown>).body, n.people.length])).toEqual([[WORDS, 4]]);
  await expect.poll(async () => (await ideas(app)).map((g) => g.status)).toEqual(['accepted', 'accepted']);
  await expect(list).toBeVisible();
  await expect(row).toHaveCount(0);
});

test('@smoke @desktop Not now: nobody is asked, and Back from the sheet leaves it to answer', async ({ app }) => {
  await suggestedBy(app, /Sam/, 1, WORDS);
  const list = await openSuggestions(app);
  const row = list.getByRole('button', { name: new RegExp(SONG) });
  await row.click();
  await expect(askSheet(app).locator('[data-idea]')).toBeVisible();
  await askSheet(app).getByRole('button', { name: app.t('Close'), exact: true }).first().click();
  await expect(askSheet(app)).toBeHidden();
  await expect(row).toBeVisible();
  await row.click();
  await askSheet(app).getByRole('button', { name: app.t('Not now'), exact: true }).click();
  await expect(askSheet(app)).toBeHidden();
  await expect(row).toHaveCount(0);
  await expect(list).toBeVisible();
  expect((await ideas(app)).map((g) => g.status)).toEqual(['rejected']);
  expect(await asks(app)).toHaveLength(0);
});

test('@smoke @desktop asked by an admin, and kept for me too: both lines, each marked by itself, no words under them', async ({ app }) => {
  await app.setRole('member');
  await askedByMarta(app);
  await openRepertoire(app);
  await openSong(app, SONG);
  await openFor(app);
  await forSheet(app).getByLabel(app.t('A few words (optional)')).fill('My solo');
  await forSheet(app).getByRole('button', { name: app.t('Add'), exact: true }).click();
  await expect(forSheet(app)).toBeHidden();
  const marks = asked(app).getByRole('button', { name: app.t('Mark practiced'), exact: true });
  await expect(marks).toHaveCount(2);
  await app.check('Asked, and mine');
  await expect.poll(() => app.page.evaluate(() => {
    const line = [...document.querySelectorAll('[data-asked]')].pop()!;
    const page = line.closest('[data-testid="song-reading"]')!;
    page.querySelector('[data-song-body]')!.scrollTop = 0;
    return page.querySelector('[data-took-place]')!.getBoundingClientRect().top - line.getBoundingClientRect().bottom;
  })).toBeGreaterThanOrEqual(-1);
  await marks.last().click();
  await expect.poll(async () => (await asks(app)).map((n) => [!!(n as Record<string, unknown>).only_me, !!n.people[0].practised_at]).sort()).toEqual([[false, false], [true, true]]);
});

test('@smoke @desktop a member with no signal: both wait on the device, and go when it is back', async ({ app }) => {
  await app.setRole('member');
  await openRepertoire(app);
  await openSong(app, SONG);
  await openFor(app);
  await app.page.context().setOffline(true);
  await forSheet(app).getByLabel(app.t('A few words (optional)')).fill(WORDS);
  await forSheet(app).getByRole('button', { name: app.t('Add'), exact: true }).click();
  await expect(forSheet(app)).toBeHidden();
  // Kept here, and already mine to practice.
  await expect(asked(app)).toContainText(WORDS);
  expect(await asks(app)).toHaveLength(0);
  await openFor(app);
  await forSheet(app).getByRole('radio', { name: new RegExp(`^${app.t('The band')}`) }).click();
  await forSheet(app).getByRole('button', { name: app.t('Send'), exact: true }).click();
  await expect(forSheet(app)).toBeHidden();
  expect(await ideas(app)).toHaveLength(0);
  await app.page.context().setOffline(false);
  await expect.poll(async () => (await asks(app)).map((n) => [(n as Record<string, unknown>).only_me, n.people.length]), { timeout: 20_000 }).toEqual([[true, 1]]);
  await expect.poll(async () => (await ideas(app)).map((g) => g.status), { timeout: 20_000 }).toEqual(['pending']);
});

test('@smoke @desktop practiced with no signal: still so when it is back', async ({ app }) => {
  await app.setRole('member');
  await openRepertoire(app);
  await openSong(app, SONG);
  await openFor(app);
  await forSheet(app).getByRole('button', { name: app.t('Add'), exact: true }).click();
  await expect(forSheet(app)).toBeHidden();
  await expect.poll(async () => (await asks(app)).length).toBe(1);
  await app.page.context().setOffline(true);
  await asked(app).getByRole('button', { name: app.t('Mark practiced') }).click();
  const done = asked(app).getByRole('button', { name: app.t('Practiced'), exact: true });
  await expect(done).toBeVisible();
  await app.settle();
  await app.page.context().setOffline(false);
  await expect.poll(async () => !!(await asks(app))[0].people[0].practised_at, { timeout: 20_000 }).toBe(true);
  // What the screen read before the signal went is not what it says now.
  await app.page.waitForTimeout(1500);
  await expect(done).toBeVisible();
});

test.describe('in German, with the phone’s largest text', () => {
  test.use({ lang: 'de' });
  test('@smoke @desktop nothing is cut: who it is for, the idea in the list, and the sheet that answers it', async ({ app }) => {
    await suggestedBy(app, /Sam/, 2, WORDS);
    await suggestedBy(app, /Marta/, 1, null);
    const list = await openSuggestions(app);
    await largeText(app);
    expect(await cutText(list)).toEqual([]);
    await list.getByRole('button', { name: new RegExp(SONG) }).click();
    await expect(askSheet(app).locator('[data-idea]')).toBeVisible();
    await app.settle();
    expect(await cutText(askSheet(app))).toEqual([]);
    await expect(askSheet(app).getByRole('button', { name: app.t('Not now'), exact: true })).toBeInViewport();
    await app.setRole('member');
    await openRepertoire(app);
    await openSong(app, SONG);
    await openFor(app);
    await largeText(app);
    expect(await cutText(forSheet(app))).toEqual([]);
    await forSheet(app).getByRole('radio', { name: new RegExp(`^${app.t('The band')}`) }).click();
    expect(await cutText(forSheet(app))).toEqual([]);
    await expect(forSheet(app).getByRole('button', { name: app.t('Send'), exact: true })).toBeInViewport();
  });
});

test('@smoke @desktop its notification opens the song with what was asked', async ({ app }) => {
  await askedByMarta(app);
  await app.editDb((raw, { me }) => {
    const db = raw as unknown as Rows;
    const song = db.songs.find((s) => s.title === SONG)!;
    const at = new Date().toISOString();
    db.notifications.unshift({ id: '00000000-0000-4000-8000-0000000a5c02', user_id: me, band_id: song.band_id, type: 'song_updated', title: `To practice · ${SONG}`, body: `Marta C.: ${WORDS}`, data: { server: true, kind: 'summary', practise: true, song_id: song.id, song_title: SONG }, read: false, created_at: at });
  });
  await app.page.getByRole('button', { name: new RegExp(`^${app.t('Notifications')}(,|$)`) }).filter({ visible: true }).first().click();
  await app.settle();
  await app.page.locator('[data-inbox-row]').getByText(`Marta C.: ${WORDS}`).filter({ visible: true }).first().click();
  await expect(asked(app)).toContainText(WORDS);
  await expect(songPage(app).getByRole('heading', { level: 1, name: SONG })).toBeVisible();
});

const asking = (app: App) => app.page.getByRole('dialog').filter({ has: app.page.getByRole('button', { name: app.t('Keep editing'), exact: true }) });
/** Every word in the field is on the screen. */
const whole = (app: App) => app.page.getByLabel(app.t('A few words (optional)')).filter({ visible: true }).evaluate((el) => el.scrollHeight - el.clientHeight <= 1 && el.scrollWidth - el.clientWidth <= 1);

test('@smoke @desktop two members’ words are read whole before they are sent (walk A2)', async ({ app }) => {
  await suggestedBy(app, /Sam/, 2, 'We keep losing the harmonies in verse two and the last chorus');
  await suggestedBy(app, /Marta/, 1, 'The ending is never together, let’s slow it down first');
  const list = await openSuggestions(app);
  await list.getByRole('button', { name: new RegExp(SONG) }).click();
  await expect(askSheet(app).getByLabel(app.t('A few words (optional)'))).toHaveValue(/slow it down first.*last chorus|last chorus.*slow it down first/);
  await app.settle();
  expect(await whole(app)).toBe(true);
  if (process.env.POINT_SHOTS) await app.page.screenshot({ path: `${process.env.POINT_SHOTS}/two-ideas-${test.info().project.name}.png` });
});

test('@smoke @desktop said yes with no signal: it isn’t waiting any more, and the signal back sends it once (walk A2)', async ({ app }) => {
  await suggestedBy(app, /Sam/, 1, WORDS);
  const list = await openSuggestions(app);
  const row = list.getByRole('button', { name: new RegExp(SONG) });
  await row.click();
  await expect(askSheet(app).getByRole('checkbox', { checked: false })).toHaveCount(0);
  await app.page.context().setOffline(true);
  await askSheet(app).getByRole('button', { name: app.t('Send'), exact: true }).click();
  await expect(askSheet(app)).toBeHidden({ timeout: 15_000 });
  await expect(row).toHaveCount(0);
  await expect(app.page.getByText(app.t('The suggestions changed meanwhile. Check before you send.'))).toHaveCount(0);
  await app.page.context().setOffline(false);
  await expect.poll(async () => (await ideas(app)).map((g) => g.status), { timeout: 20_000 }).toEqual(['accepted']);
  await expect(row).toHaveCount(0);
  expect(await asks(app)).toHaveLength(1);
});

test('@smoke @desktop words and people picked aren’t lost with one tap (walk A2)', async ({ app }) => {
  await openRepertoire(app);
  await openSong(app, SONG);
  await openAsk(app);
  const sheet = askSheet(app);
  const close = () => sheet.getByRole('button', { name: app.t('Close'), exact: true }).first().click();
  await sheet.getByRole('checkbox', { name: /Sam/ }).click();
  await sheet.getByLabel(app.t('A few words (optional)')).fill(WORDS);
  await close();
  await asking(app).getByRole('button', { name: app.t('Keep editing'), exact: true }).click();
  await expect(sheet.getByLabel(app.t('A few words (optional)'))).toHaveValue(WORDS);
  await expect(sheet.getByRole('checkbox', { name: /Sam/ })).toBeChecked();
  await close();
  await asking(app).getByRole('button', { name: app.t('Discard'), exact: true }).click();
  await expect(sheet).toBeHidden();
  // Nothing written: no question.
  await openAsk(app);
  await close();
  await expect(sheet).toBeHidden();
  await expect(asking(app)).toHaveCount(0);
});
