import { test, expect } from '../fixtures';
import { openCreate, openRow } from '../support/flows';

/**
 * Number fields of a new quote (owner, Dec 15): a chevron opens the app's
 * picker sheet with the likely values; typing in the field still works.
 */
test('quote number pickers: guests from the list, minutes per set, then typing still wins', async ({ app }) => {
  await openCreate(app, 'New quote');
  await app.page.getByPlaceholder(app.t('Client full name')).filter({ visible: true }).first().fill('Rachel Kim');
  await openRow(app, 'Kind of event and details');
  await openRow(app, 'Lineup');
  const pick = async (field: string, value: string) => {
    const open = app.page.getByRole('button', { name: app.t('Pick from the list: {label}', { label: app.t(field) }) }).filter({ visible: true }).first();
    await open.scrollIntoViewIfNeeded();
    await open.click();
    const group = app.page.getByRole('radiogroup', { name: app.t(field) });
    await expect(group).toBeVisible();
    await group.getByRole('radio', { name: value, exact: true }).click();
    await expect(group).toBeHidden();
  };

  await pick('Guest count', '200');
  const guests = app.page.getByLabel(app.t('Guest count (optional)')).filter({ visible: true }).first();
  await expect(guests).toHaveValue('200');

  // The list holds only the lengths that fit the night (walk F6): with the band's three sets, no 90.
  await pick('Number of sets', '2');
  await pick('Mins per set', app.t('{minutes} min', { minutes: 90 }));
  await expect(app.page.getByLabel(`${app.t('Mins per set')}: 90`).filter({ visible: true }).first()).toBeVisible();

  // A value typed by hand is kept, and the picker shows it as the one chosen.
  await guests.fill('180');
  const open = app.page.getByRole('button', { name: app.t('Pick from the list: {label}', { label: app.t('Guest count') }) }).filter({ visible: true }).first();
  await open.click();
  const group = app.page.getByRole('radiogroup', { name: app.t('Guest count') });
  await expect(group.getByRole('radio', { name: '180', exact: true })).toHaveAttribute('aria-checked', 'true');
});
