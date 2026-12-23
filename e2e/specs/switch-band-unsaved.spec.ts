import type { Locator } from '@playwright/test';
import { test, expect } from '../fixtures';
import { expectQuestion, keepEditing } from '../support/b2';
import { editSheet, sectionEdit } from '../support/event';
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
  test.skip(!(await switchBand.count()) || !(await onTop(switchBand)), 'The gig covers Home: no band to switch from here.');
  await sectionEdit(app, 'LINEUP').click();
  const sheet = editSheet(app, 'Lineup');
  await expect(sheet).toBeVisible();
  await app.settle();
  const box = sheet.getByRole('checkbox', { name: SEED.members[0], exact: true });
  await box.click();
  test.skip(!(await onTop(switchBand)), 'The lineup sheet covers the header here.');

  const choose = async (band: string) => {
    await switchBand.click();
    const list = app.page.getByRole('dialog', { name: app.t('Your bands') });
    await expect(list).toBeVisible();
    await app.settle();
    await list.getByRole('button', { name: new RegExp(band) }).click();
  };
  await choose('Hudson Horns');
  const q = await expectQuestion(app, 'Save the lineup?', 'Save');
  await q.getByRole('button', { name: app.t('Keep editing'), exact: true }).click();
  await expect(box, 'the change is still there').toHaveAttribute('aria-checked', 'false');
  await expect(switchBand).toContainText('Velvet Static');

  await choose('Hudson Horns');
  await (await expectQuestion(app, 'Save the lineup?', 'Save')).getByRole('button', { name: app.t('Discard'), exact: true }).click();
  await expect(sheet).toBeHidden();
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
