import { test, expect, type App } from '../fixtures';
import { openRepertoire, openSong, openSongOptions, songPage } from '../support/songs';

/** "Ask to practice" (370): an admin asks some of the band for a song; it is in their To practice, and one line in the song's menu. */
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
  return (db.rehearsal_notes ?? []).filter((n) => !n.event_id).map((n) => ({ ...n, people: db.rehearsal_note_assignees.filter((a) => a.note_id === n.id) }));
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

test('a member has no way to ask', async ({ app }) => {
  await app.setRole('member');
  await openRepertoire(app);
  await openSong(app, SONG);
  await openSongOptions(app);
  await expect(app.page.getByRole('dialog').filter({ visible: true }).last().getByText(app.t('Ask to practice'), { exact: true })).toHaveCount(0);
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
