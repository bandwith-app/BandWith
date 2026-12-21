import { test, expect, type App } from '../fixtures';
import { openEvent, openCreate, eventDetail, escapeRe, SEED } from '../support/flows';
import { openHubPage } from '../support/hub';

/**
 * Rehearsals with subs (block 4-5, piece H1, Dec 20 feedback):
 * 120 the demo rehearsals have songs, notes and tasks.
 * 189 New rehearsal has a "Subs" group: the gig's booked sub is ticked.
 * 190 the gig lists its rehearsals ("Ivo M. invited") and adds one, filled in.
 * 191 the sub (on BandWith) reads the rehearsal: for which gig, its songs,
 *     "I'll be there" / "Can't make it".
 * 231 New rehearsal starts from a saved setlist: its songs enter.
 * 234 a rehearsal is edited on its own page, never on the old Edit page.
 * 285 the sub answers the rehearsal poll for the gig.
 * Demo band (New York): Leo M. (me); subs Luca T., Noa B., Ivo M.
 */
async function shot(app: App, name: string) {
  await app.settle();
  await app.page.screenshot({ path: `e2e/.results/shots/${name}-${test.info().project.name}.png` });
}

test('120: the weekly rehearsal shows its songs, notes and tasks @smoke', async ({ app }) => {
  await openEvent(app, SEED.rehearsalTomorrow);
  const page = eventDetail(app);
  await expect(page.getByText(new RegExp(escapeRe(app.t('FOCUS SONGS')))).first()).toBeVisible();
  await expect(page.getByText(app.t('No songs yet'), { exact: true })).toHaveCount(0);
  await expect(page.getByText('Superstition').first()).toBeVisible();
  await app.check('rehearsal with songs');
  await page.getByText('Superstition').first().scrollIntoViewIfNeeded();
  await shot(app, '120-weekly');
});

test('190: the wedding lists its rehearsal and Add a rehearsal starts one filled in (189 Subs) @smoke', async ({ app }) => {
  await openEvent(app, SEED.wedding);
  const page = eventDetail(app);
  const section = page.getByRole('region', { name: app.t('Rehearsals for this gig') });
  await section.scrollIntoViewIfNeeded();
  await expect(section).toContainText(app.t('{names} invited', { names: 'Ivo' }));
  await app.check('gig: rehearsals for this gig');
  await shot(app, '190-gig');
  await section.getByRole('button', { name: app.t('Add a rehearsal'), exact: true }).click();
  await app.settle();
  const forGig = app.page.getByLabel(app.t('For a gig (optional)')).filter({ visible: true }).first();
  await expect(forGig).toHaveValue(/.+/);
  const subs = app.page.getByRole('group', { name: app.t('Subs') }).filter({ visible: true }).first();
  const ivo = subs.getByRole('button', { name: /Ivo M\./ });
  await expect(ivo).toHaveAttribute('aria-pressed', 'true');
  await ivo.scrollIntoViewIfNeeded();
  await app.check('new rehearsal: subs');
  await shot(app, '189-wizard');
});

test('191: the sub reads the rehearsal for the gig and answers it (285 poll) @smoke', async ({ app }) => {
  await openHubPage(app, 'Sub gigs');
  const card = app.page.getByRole('article').filter({ hasText: app.t('New rehearsal') }).first();
  await card.scrollIntoViewIfNeeded();
  await expect(card).toContainText(app.t('For {gig}', { gig: 'Summer Wedding' }));
  await expect(card.getByRole('button', { name: app.t("I'll be there") })).toBeVisible();
  await app.check('sub: rehearsal card');
  await shot(app, '191-sub');
  const poll = app.page.getByRole('group', { name: app.t('When can you rehearse?') }).first();
  await poll.scrollIntoViewIfNeeded();
  await poll.getByRole('button').first().click();
  await poll.getByRole('button', { name: app.t('Send my dates') }).click();
  await expect(poll).toContainText(app.t('Sent'));
  await shot(app, '285-sub-poll');
});

test('231: New rehearsal starts from a saved setlist @smoke', async ({ app }) => {
  await openCreate(app, 'New rehearsal');
  const next = app.button('Next', { exact: true }).last();
  if (await next.isVisible()) {
    await next.click();
    await app.settle();
    await app.button('Not booked yet', { exact: true }).first().click();
    await app.button('Next', { exact: true }).last().click();
    await app.settle();
    await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Setlist'))}`) }).first().click();
  }
  await app.page.getByRole('button', { name: app.t('Start from a saved setlist') }).filter({ visible: true }).first().click();
  await app.page.getByRole('button', { name: /Rooftop set/ }).filter({ visible: true }).first().click();
  await app.settle();
  await expect(app.page.getByText(app.t('No songs yet'), { exact: true })).toHaveCount(0);
  await app.check('new rehearsal: songs from a saved setlist');
  await shot(app, '231-setlist');
});

test('234: a rehearsal is edited on its own page @smoke', async ({ app }) => {
  await openEvent(app, SEED.rehearsalTomorrow);
  const page = eventDetail(app);
  await page.getByText('Superstition').first().scrollIntoViewIfNeeded();
  const edits = page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('EDIT'))}: ${escapeRe(app.t('FOCUS SONGS'))}`) });
  if (await edits.count()) {
    await edits.first().click();
    await app.settle();
  }
  await expect(app.page.getByText(app.t('Edit rehearsal'), { exact: true })).toHaveCount(0);
  await app.check('rehearsal: setlist edit stays on the page');
  await shot(app, '234-rehearsal');
});
