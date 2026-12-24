import { test, expect, DB_KEY, DEMO_USER_ID, type App } from '../fixtures';
import { escapeRe } from '../support/flows';
import { SMALL } from '../../src/lib/__fixtures__/siteSetlistCodes';

/**
 * A setlist made with the free setlist maker on the website arrives in the
 * app: a new person finds its songs in the onboarding and the setlist in the
 * new band; someone with an account gets one sheet, and no song twice.
 */

const PROFILES = ['phone-portrait', 'ipad-landscape', 'duo-book'];
const LINK = `/?start=signup&src=tool-setlist#setlist=${SMALL}`;
const BAND = 'The Late Trains';
const SETLIST = 'Spring Fair · Montclair';

type Row = Record<string, any>;
const heading = (app: App, source: string) =>
  app.page.getByRole('heading', { name: new RegExp(escapeRe(app.t(source)), 'i') }).first();
const button = (app: App, source: string, vars?: Record<string, string | number>) =>
  app.page.getByRole('button', { name: app.t(source, vars), exact: true });

/** The setlist named after the list, in the band of that name, with its songs in order. */
async function onServer(app: App, band: string) {
  const db = (await app.readDb()) as Record<string, Row[]>;
  const b = db.bands.find((x) => x.name === band)!;
  const songs = db.songs.filter((s) => s.band_id === b.id);
  const lists = db.setlists.filter((s) => s.band_id === b.id && s.name === SETLIST);
  const rows = db.setlist_songs
    .filter((r) => r.setlist_id === lists[0]?.id)
    .sort((a, c) => a.position - c.position)
    .map((r) => [songs.find((s) => s.id === r.song_id)?.title, r.set_number]);
  return { songs: songs.map((s) => s.title as string), lists: lists.length, rows };
}

const ORDER = [['Superstition', 1], ['Valerie', 1], ['Caffè Città', 1], ['September', 2]];

test.beforeEach(() => {
  test.skip(!PROFILES.includes(test.info().project.name), 'phone, tablet and the open Duo are enough');
});

/**
 * A new person on this device: signed out, no band, the email code on. Set
 * before the app's own scripts on the next load (once): the app already open
 * keeps the demo data in memory and would write its band back.
 */
async function asNewPerson(app: App) {
  await app.page.addInitScript(
    ({ k, me }) => {
      if (sessionStorage.getItem('bw-e2e-new')) return;
      sessionStorage.setItem('bw-e2e-new', '1');
      const d = JSON.parse(localStorage.getItem(k) || '{}');
      d.band_members = (d.band_members || []).filter((m: { user_id: string }) => m.user_id !== me);
      d.demo_deputy_gigs = [];
      d.band_deputies = (d.band_deputies || []).filter((x: { user_id?: string }) => x.user_id !== me);
      for (const p of d.profiles || []) if (p.id === me) Object.assign(p, { role: 'member', user_mode: null });
      localStorage.setItem(k, JSON.stringify(d));
      for (const key of Object.keys(localStorage)) if (key.startsWith('bw:')) localStorage.removeItem(key);
      indexedDB.deleteDatabase('bandwith_offline_db');
      localStorage.removeItem('bw-demo-session');
      localStorage.setItem('bw-demo-confirm-email', '1');
    },
    { k: DB_KEY, me: DEMO_USER_ID },
  );
}

test.describe('a new person', () => {
  test('@smoke signs up with a setlist link: its songs are in the step, and the band has the setlist', async ({ app }) => {
    await asNewPerson(app);
    await app.page.goto(LINK);
    await expect(heading(app, 'Create account')).toBeVisible();
    const mine = ((await app.readDb()).band_members as Row[]).filter((m) => m.user_id === DEMO_USER_ID);
    expect(mine, 'setup: the new person must have no band').toEqual([]);
    // The list is off the address at once.
    expect(app.page.url()).not.toContain('setlist=');
    await app.page.getByPlaceholder(app.t('Your name'), { exact: true }).fill('Alex Rivera');
    await app.page.getByPlaceholder('you@email.com', { exact: true }).fill('alex.rivera@example.com');
    await app.page.getByPlaceholder(app.t('Password'), { exact: true }).fill('correct horse battery');
    await button(app, 'Continue').click();
    await expect(heading(app, 'Check your email')).toBeVisible();
    await app.page.getByLabel(app.t('Confirmation code'), { exact: true }).fill('482913');

    await expect(heading(app, 'What brings you here?')).toBeVisible();
    await app.page.getByRole('radio', { name: new RegExp(escapeRe(app.t('Manage my band'))) }).click();
    await button(app, 'Continue').click();
    await app.page.getByPlaceholder('The Groovemasters').fill(BAND);
    await button(app, 'Continue').click();
    await expect(heading(app, 'Tell us about you')).toBeVisible({ timeout: 15_000 });
    await button(app, 'Guitar').click();
    await button(app, 'Continue').click();
    await expect(heading(app, 'Invite your bandmates')).toBeVisible();
    await button(app, 'Skip for now').click();

    await expect(heading(app, 'Build your repertoire')).toBeVisible();
    await expect(app.page.getByText(app.t('{count} songs from your setlist', { count: 4 }))).toBeVisible();
    for (const [title] of ORDER) await expect(button(app, 'Remove {title}', { title })).toBeVisible();
    await app.check('the songs step with the setlist from the website');
    await button(app, 'Continue').click();

    await expect(heading(app, 'Ready to rock.')).toBeVisible();
    await expect(app.page.getByTestId('onboarding-setlist')).toContainText(SETLIST);
    await app.check('Ready to rock with the setlist');
    await button(app, 'Go to Home').click();
    await expect(button(app, 'Home').first()).toBeVisible({ timeout: 30_000 });
    // Used up: no sheet asks for it again.
    await expect(app.page.getByText(app.t('Your setlist is here'))).toHaveCount(0);

    const saved = await onServer(app, BAND);
    expect(saved.songs.sort()).toEqual(['Caffè Città', 'September', 'Superstition', 'Valerie']);
    expect(saved.lists).toBe(1);
    expect(saved.rows).toEqual(ORDER);
  });
});

test('@smoke an account with some of the songs already: one sheet, no song twice, Open setlist and Undo', async ({ app }) => {
  const band = 'Velvet Static';
  const before = await onServer(app, band);
  const titles = ORDER.map(([title]) => title as string);
  const known = titles.filter((title) => before.songs.includes(title));
  expect(known.length).toBeGreaterThan(0);

  await app.page.goto(LINK);
  await expect(app.page.getByText(app.t('Your setlist is here'))).toBeVisible({ timeout: 30_000 });
  await expect(app.page.getByText(app.t('{count} already in your repertoire', { count: known.length }))).toBeVisible();
  await app.check('Your setlist is here');
  await button(app, 'Add to {band}', { band }).click();

  await expect(button(app, 'Open setlist')).toBeVisible();
  const added = await onServer(app, band);
  expect(added.lists).toBe(1);
  expect(added.rows).toEqual(ORDER);
  expect(added.songs).toHaveLength(before.songs.length + titles.length - known.length);

  // Others play in this band: Undo takes the setlist only, and says so first.
  await expect(app.page.getByText(app.t('Undo removes only the setlist. The new songs stay in the repertoire.'))).toBeVisible();
  await button(app, 'Undo').click();
  await expect.poll(async () => (await onServer(app, band)).lists).toBe(0);
  expect((await onServer(app, band)).songs).toHaveLength(added.songs.length);
  await expect(app.page.getByText(app.t('The new songs stay in the repertoire.')).first()).toBeVisible();
  await button(app, 'Done').click();

  // Put off by the Undo: it waits in Songs & setlists; added again, its page opens.
  await app.page.reload();
  await expect(button(app, 'Home').first()).toBeVisible({ timeout: 30_000 });
  await expect(app.page.getByText(app.t('Your setlist is here'))).toHaveCount(0);
  await app.page.goto(LINK);
  await button(app, 'Add to {band}', { band }).click();
  await button(app, 'Open setlist').click();
  await expect(app.page.getByText(SETLIST).filter({ visible: true }).first()).toBeVisible();
  await app.check('the setlist from the website, open');
});
