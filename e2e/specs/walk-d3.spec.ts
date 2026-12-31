import { test, expect, type App } from '../fixtures';
import { openRepertoire, songAction } from '../support/songs';
import { textZoom } from '../support/textZoom';

/** What the third walk found (Dec 30). */
const shot = async (app: App, name: string) => {
  if (process.env.POINT_SHOTS) await app.page.screenshot({ path: `${process.env.POINT_SHOTS}/${name}-${test.info().project.name}.png` });
};
const larger = async (app: App, by: number) => {
  await textZoom(app.page, by);
  await app.page.reload();
  await app.settle();
};

test('@smoke text at 200%: whose songs, no name cut at the start of its row', async ({ app }) => {
  await larger(app, 2);
  await openRepertoire(app);
  await app.settle();
  await shot(app, 'whose');
  const row = app.page.getByRole('tablist', { name: app.t('Whose songs') }).filter({ visible: true });
  if (!(await row.count())) return;
  const cut = await row.first().evaluate((r) => {
    const box = r.getBoundingClientRect();
    const start = [...r.children].filter((c) => c.getBoundingClientRect().left < box.left - 1 && c.getBoundingClientRect().right > box.left + 4);
    return start.length > 0 && !getComputedStyle(r).maskImage.includes('gradient');
  });
  expect(cut).toBe(false);
});

for (const by of [1.5, 2])
  test(`@smoke text at ${by * 100}%: Ask to practice shows whom to ask at once`, async ({ app }) => {
    await larger(app, by);
    await openRepertoire(app);
    await songAction(app, 'Last Train to Bay Ridge', 'Ask to practice');
    const sheet = app.page.getByRole('dialog', { name: app.t('Ask to practice') });
    await expect(sheet.getByRole('checkbox').first()).toBeVisible();
    await app.settle();
    await shot(app, `ask-${by}`);
    const seen = await sheet.getByRole('checkbox').first().evaluate((el) => {
      const b = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(b.x + b.width / 2, b.bottom - 6)) && el.contains(document.elementFromPoint(b.x + b.width / 2, b.top + 6));
    });
    expect(seen).toBe(true);
  });

test('@smoke @desktop with no signal: the Repertoire counts the same suggestions as the list beside it', async ({ app }) => {
  await app.editDb((raw) => {
    const db = raw as unknown as Record<string, Array<Record<string, unknown>>>;
    const song = db.songs.find((s) => s.title === 'Last Train to Bay Ridge')!;
    const sam = db.profiles.find((p) => /^Sam/.test(String(p.full_name)))!;
    const at = new Date(Date.now() - 60_000).toISOString();
    (db.song_suggestions = db.song_suggestions ?? []).unshift({ id: '00000000-0000-4000-8000-0000000d3003', band_id: song.band_id, song_id: song.id, song_title: song.title, kind: 'practice', proposed: {}, original: {}, message: 'The ending', status: 'pending', reason: null, applied: null, created_by: sam.id, created_at: at, updated_at: at, reviewed_by: null, reviewed_at: null });
  });
  await openRepertoire(app);
  const row = app.page.getByRole('button', { name: new RegExp(`^${app.t('Suggestions from members')}`) }).filter({ visible: true }).first();
  const count = async () => Number((await row.getAttribute('aria-label'))?.match(/\d+/)?.[0] ?? 0);
  const before = await count();
  await row.click();
  await app.page.context().setOffline(true);
  await app.page.getByRole('list', { name: app.t('Suggestions') }).getByRole('button').filter({ hasText: 'Last Train to Bay Ridge' }).filter({ hasText: app.t('To practice') }).first().click();
  const ask = app.page.getByRole('dialog', { name: app.t('Ask to practice') });
  await ask.getByRole('button', { name: app.t('Send') }).click();
  await expect(ask).toBeHidden();
  await app.settle();
  await shot(app, 'count-beside');
  if (!(await row.isVisible())) await app.page.keyboard.press('Escape');
  await expect.poll(count).toBe(before - 1);
  await app.page.context().setOffline(false);
});

test('@smoke @desktop past events: the gig open beside the list is lit in it', async ({ app }) => {
  await app.tab('Calendar');
  await app.page.getByRole('button', { name: new RegExp(app.t('Past events archive'), 'i') }).filter({ visible: true }).last().click();
  await app.settle();
  const list = app.page.getByTestId('past-events').filter({ visible: true }).first();
  await expect(list).toBeVisible();
  await expect(app.page.locator('[data-coming-up-row] > [aria-current]').filter({ visible: true })).toHaveCount(0);
  const row = list.locator('[data-coming-up-row] > button').first();
  await row.click();
  await app.settle();
  await shot(app, 'past-open');
  const beside = (await row.isVisible()) && (await row.evaluate((el) => {
    const b = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
  }));
  // One page at a time: the gig is over the list.
  if (beside) await expect(row).toHaveAttribute('aria-current', 'true');
  else expect(['ipad-landscape', 'desktop', 'duo-book']).not.toContain(test.info().project.name);
});
