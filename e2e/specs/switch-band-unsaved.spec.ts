import type { Locator } from '@playwright/test';
import { test, expect } from '../fixtures';
import { expectQuestion, keepEditing } from '../support/b2';
import { savedSetlistButton, showGigSetlist } from '../support/event';
import { eventDetail, SEED } from '../support/flows';
import { openHub } from '../support/hub';

/**
 * Two columns (tablets, the open Duo): a gig open beside Home, with changes not saved yet.
 * Switching band closes the gig, so it asks first, as every other way out does.
 */
const OTHER = 'e2e00000-0000-4000-8000-00000000c0a2';
/** Could a finger reach it. */
const onTop = (target: Locator) =>
  target.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!top && (top === el || el.contains(top));
  });

test('@smoke switching band with unsaved changes on the open gig asks first', async ({ app }) => {
  await app.editDb((db, { me }) => {
    const now = '2026-01-10T12:00:00.000Z';
    db.bands.push({ ...db.bands[0], id: OTHER, name: 'Hudson Horns', slug: 'hudson-horns', created_by: me, created_at: now });
    db.band_members.push({ id: 'e2e00000-0000-4000-8000-00000000c0b2', band_id: OTHER, user_id: me, role: 'admin', instrument: 'Vocals', default_fee: 200, is_active: true, joined_at: now, created_at: now });
  });
  await app.tab('Home');
  await app.page.getByRole('button', { name: new RegExp(`^${app.t('Open')}( |$)`) }).filter({ visible: true }).first().click();
  await expect(eventDetail(app)).toContainText(new RegExp(SEED.gigToday, 'i'));
  await expect(eventDetail(app)).toBeVisible();
  await app.settle();
  const switchBand = app.page.getByRole('button', { name: new RegExp(app.t('Switch band')) }).filter({ visible: true }).first();
  // One column: the gig covers Home, there is no band to switch from here.
  const covered = !(await switchBand.count()) || !(await onTop(switchBand));
  expect(covered && ['ipad-landscape', 'duo-book'].includes(test.info().project.name), 'two columns: the band can be switched beside the gig').toBe(false);
  test.skip(covered, 'One column: the gig covers Home.');
  // Another setlist in this one's place: waits for Save, on the gig's page.
  const songs = await showGigSetlist(app);
  await savedSetlistButton(app, songs).click();
  await app.page.getByRole('button', { name: /Wedding — dinner \+ party/i }).last().click();
  await app.settle();
  const close = app.page.getByRole('button', { name: app.t('Close sheet'), exact: true }).filter({ visible: true });
  if (await close.count()) await close.last().click();
  await app.settle();
  const waiting = app.page.getByRole('region', { name: app.t('Unsaved changes') }).filter({ visible: true });
  await expect(waiting).toBeVisible();

  const choose = async (band: string) => {
    await switchBand.click();
    const list = app.page.getByRole('dialog', { name: app.t('Your bands') });
    await expect(list).toBeVisible();
    await app.settle();
    await list.getByRole('button', { name: new RegExp(band) }).click();
  };
  const ask = app.page.getByRole('dialog').filter({ hasText: app.t('Save the setlist changes?') }).last();
  await choose('Hudson Horns');
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: app.t('Keep editing'), exact: true }).first().click();
  await expect(ask).toBeHidden();
  await expect(waiting, 'the change is still there').toBeVisible();
  await expect(switchBand).toContainText('Velvet Static');

  await choose('Hudson Horns');
  await ask.getByRole('button', { name: app.t('Discard'), exact: true }).click();
  await expect(waiting).toHaveCount(0);
  await expect(app.page.getByRole('button', { name: new RegExp(app.t('Switch band')) }).filter({ visible: true }).first()).toContainText('Hudson Horns');
});

test('@smoke signing out with the profile half-typed beside the menu asks first', async ({ app }) => {
  await openHub(app);
  const name = app.page.getByLabel(app.t('Full name'), { exact: true });
  await app.settle();
  test.skip(!(await name.count()), 'One pane: the profile covers the menu.');
  await name.fill('Leo Marino');
  await app.page.getByRole('button', { name: new RegExp(`^${app.t('Sign out')}`) }).filter({ visible: true }).first().click();
  const q = await expectQuestion(app, 'Save your changes?', 'Save');
  await keepEditing(app, q);
  await expect(name, 'still signed in, the text is there').toHaveValue('Leo Marino');
});
