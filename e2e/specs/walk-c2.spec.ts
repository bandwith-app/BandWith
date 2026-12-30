import { test, expect, type App } from '../fixtures';
import { openCreate, openRow } from '../support/flows';
import { openRepertoire, openSong, openSongMenus, songPage } from '../support/songs';
import { textZoom } from '../support/textZoom';

/** What the second walk as a member found (Dec 30). */
const shot = async (app: App, name: string) => {
  if (process.env.POINT_SHOTS) await app.page.screenshot({ path: `${process.env.POINT_SHOTS}/${name}-${test.info().project.name}.png` });
};

for (const by of [1.5, 2])
  test(`@smoke text at ${by * 100}%: a song’s last row is on the screen, its views and Play (F1)`, async ({ app }) => {
    await textZoom(app.page, by);
    await app.page.reload();
    await app.settle();
    await openRepertoire(app);
    await openSong(app, 'Last Train to Bay Ridge');
    await openSongMenus(app);
    await app.settle();
    await shot(app, `row-${by}`);
    const row = songPage(app).locator('[data-main-row]');
    // The views may scroll in their own strip; the strip and every other button are inside the row.
    const out = await row.evaluate((r) => {
      const box = r.getBoundingClientRect();
      const strip = r.querySelector('[role="tablist"]');
      const seen = [...r.querySelectorAll<HTMLElement>('button, [role="tablist"]')].filter((b) => b.getClientRects().length && (b === strip || !strip?.contains(b)));
      return seen.map((b) => [b.getAttribute('aria-label') || b.textContent || b.tagName, b.getBoundingClientRect()] as const).filter(([, b]) => b.left < box.left - 1 || b.right > box.right + 1 || b.width < 40).map(([n]) => n);
    });
    expect(out).toEqual([]);
    const strip = await row.locator('[role="tablist"]').boundingBox();
    if (strip) expect(strip.width).toBeGreaterThan(80);
  });

test('@smoke @desktop To practice beside the list: no song of it is lit, and a hidden one is not “from rehearsals” (F2, F4)', async ({ app }) => {
  await app.editDb((raw, { me }) => {
    const db = raw as unknown as Record<string, Array<Record<string, unknown>>>;
    const song = db.songs.find((s) => s.title === 'Last Train to Bay Ridge')!;
    const at = new Date(Date.now() - 60_000).toISOString();
    const id = '00000000-0000-4000-8000-0000000a5c02';
    (db.rehearsal_notes = db.rehearsal_notes ?? []).unshift({ id, band_id: song.band_id, event_id: null, occurrence_date: at.slice(0, 10), session_id: null, song_id: song.id, song_title: song.title, preset: null, section: null, line: null, body: 'Second try', scope: 'members', status: 'open', marked_at_s: null, created_by: me, ok_by: null, ok_at: null, created_at: at, updated_at: at, only_me: true });
    (db.rehearsal_note_assignees = db.rehearsal_note_assignees ?? []).unshift({ note_id: id, user_id: me, practised_at: null, created_at: at });
  });
  await app.setRole('member');
  await openRepertoire(app);
  await app.page.getByRole('button', { name: new RegExp(`^${app.t('To practice')}`) }).filter({ visible: true }).last().click();
  const page = app.page.getByRole('dialog', { name: app.t('To practice') });
  await expect(page).toBeVisible();
  await app.settle();
  await shot(app, 'practise-beside');
  await expect(app.page.locator('[data-hub-row][aria-current="true"]').filter({ visible: true })).toHaveCount(0);
  await page.getByRole('button', { name: app.t('Hide {title} from Home', { title: 'Last Train to Bay Ridge' }), exact: true }).click();
  await app.page.keyboard.press('Escape');
  await expect(page).toBeHidden();
  await app.settle();
  const card = app.page.getByRole('button', { name: new RegExp(`^${app.t('To practice')}`) }).filter({ visible: true }).last();
  await expect(card).toContainText(app.t('{count} hidden', { count: 1 }));
  await expect(card).not.toContainText(app.t('{count} songs from rehearsals', { count: 0 }));
});

test('@smoke @desktop one left out: it is no longer the full band, in a quote and in a rehearsal; two faces are never the same (F5, F6)', async ({ app }) => {
  await openCreate(app, 'New quote');
  await app.page.getByPlaceholder(app.t('Client full name')).filter({ visible: true }).first().fill('Rachel Kim');
  await openRow(app, 'Lineup');
  const full = () => app.page.getByText(app.t('Full band'), { exact: true }).filter({ visible: true }).first().locator('xpath=ancestor-or-self::button[1]');
  const isOn = () => full().evaluate((b) => b.getAttribute('aria-checked') === 'true' || b.getAttribute('aria-pressed') === 'true');
  await expect.poll(isOn).toBe(true);
  const faces = await app.page.locator('[data-faces]').filter({ visible: true }).first().locator('span').allInnerTexts();
  expect(new Set(faces).size).toBe(faces.length);
  await app.page.getByRole('button', { name: app.t('Customize') }).filter({ visible: true }).first().click();
  await app.page.locator('li').filter({ hasText: /Marta/ }).filter({ has: app.page.locator('input') }).filter({ visible: true }).first().locator('button').first().click();
  await expect.poll(isOn).toBe(false);
  await shot(app, 'quote-lineup');
});

test('@smoke @desktop a rehearsal without one of the band is not “Full Band” (F5)', async ({ app }) => {
  await openCreate(app, 'New rehearsal');
  await openRow(app, 'Who comes');
  const on = (name: string) =>
    app.page.locator('[role="radiogroup"] button').filter({ hasText: new RegExp(`^${app.t(name)}`) }).filter({ visible: true }).first().evaluate((b) => b.getAttribute('aria-checked') === 'true' || b.getAttribute('aria-pressed') === 'true');
  await expect.poll(() => on('Full Band')).toBe(true);
  await app.page.locator('li > button[aria-pressed="true"]').filter({ hasText: /Marta/ }).filter({ visible: true }).first().click();
  await expect.poll(() => on('Full Band')).toBe(false);
  expect(await on('Other')).toBe(true);
  // Tapping the one already lit changes nothing: who was left out stays out.
  await app.page.locator('[role="radiogroup"] button').filter({ hasText: new RegExp(`^${app.t('Other')}`) }).filter({ visible: true }).first().click();
  await expect(app.page.locator('li > button[aria-pressed="false"]').filter({ hasText: /Marta/ }).filter({ visible: true })).toHaveCount(1);
  await app.page.locator('li > button[aria-pressed="false"]').filter({ hasText: /Marta/ }).filter({ visible: true }).first().click();
  await expect.poll(() => on('Full Band')).toBe(true);
});
