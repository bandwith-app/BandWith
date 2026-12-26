import { test, expect, type App } from '../fixtures';
import { openEvent, SEED, systemBack } from '../support/flows';
import { bandGear, gigKit, itemForm, openAddGear, openDetails, seen, shot } from '../support/gear';
import { openHubPage } from '../support/hub';
import { cutText, largeText } from '../support/largeText';

/** Gear with the phone's text at 200%: every word is whole, also a long German one. */

const LONG = 'Bühnenanschlussverlängerungskabel mit Ersatzsicherungen';
const LIST = ['Shure SM58 x4', LONG, 'Boss RC-5', 'XLR cable x12'];

const longName = (app: App) =>
  app.editDb((db) => {
    const boxes = db.inventory.find((i) => i.name === 'DI boxes')!;
    Object.assign(boxes, { name: LONG, location: 'Rehearsal room, second shelf' });
  });

/** The gear pages: the list, and beside it what is open. */
const hub = (app: App) => app.page.locator('.bw-pane-hub, .bw-hub-shell').filter({ visible: true }).last();

test('gear at 200% text: the list, an item, and adding @smoke', async ({ app }) => {
  await longName(app);
  await openHubPage(app, 'Gear & inventory');
  await largeText(app);
  expect.soft(await cutText(hub(app)), 'the list').toEqual([]);
  await shot(app, 'gear-text-1-list');
  const { form, field } = await openAddGear(app);
  expect.soft(await cutText(form), 'Add gear').toEqual([]);
  await field.fill('Shure Beta 58 x2');
  await app.settle();
  expect.soft(await cutText(form), 'a line read').toEqual([]);
  await shot(app, 'gear-text-2-read');
  await field.press('Enter');
  await expect(form.getByText(app.t('Added now · {count}', { count: 1 }))).toBeVisible();
  await app.settle();
  expect.soft(await cutText(form), 'one added').toEqual([]);
  await shot(app, 'gear-text-3-added');
  await openDetails(app, form);
  await app.settle();
  expect.soft(await cutText(form), 'the details').toEqual([]);
  await shot(app, 'gear-text-4-details');
  await app.check('gear at 200%');
});

test('gear at 200% text: a pasted list, and an item open @smoke', async ({ app }) => {
  await longName(app);
  await openHubPage(app, 'Gear & inventory');
  await largeText(app);
  const { form, field } = await openAddGear(app);
  await field.focus();
  await app.page.evaluate((value) => {
    const data = new DataTransfer();
    data.setData('text/plain', value);
    document.activeElement!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, LIST.join('\n'));
  await expect(form.getByRole('heading', { name: app.t('{count} items from your list', { count: 4 }) })).toBeVisible();
  await app.settle();
  expect.soft(await cutText(form), 'a pasted list').toEqual([]);
  await shot(app, 'gear-text-5-pasted');
  await form.getByRole('button', { name: app.t('Add {count} items', { count: 4 }), exact: true }).click();
  await form.getByRole('button', { name: app.t('Done'), exact: true }).click();
  await expect(form).toHaveCount(0);
  await seen(app.page.getByRole('button', { name: app.t('Edit {name}', { name: 'XR18 mixer' }) })).click();
  await app.settle();
  expect.soft(await cutText(itemForm(app, 'XR18 mixer')), 'an item').toEqual([]);
  await shot(app, 'gear-text-6-item');
});

test('gear at 200% text: the kits, one open, its gigs, a new one @smoke', async ({ app }) => {
  await longName(app);
  await openHubPage(app, 'Gear & inventory');
  await largeText(app);
  await seen(app.page.getByRole('tab', { name: new RegExp(`^${app.t('Kits')}`) }).or(app.button('Kits'))).click();
  await app.settle();
  expect.soft(await cutText(hub(app)), 'the kits').toEqual([]);
  await shot(app, 'gear-text-7-kits');
  await seen(app.button('New kit', { exact: true })).click();
  const sheet = app.page.getByRole('dialog', { name: new RegExp(app.t('New kit')) });
  await expect(sheet.getByLabel(app.t('Kit name'))).toBeVisible();
  await app.settle();
  expect.soft(await cutText(sheet), 'a new kit').toEqual([]);
  await sheet.getByLabel(app.t('Find or add gear')).fill('Loop pedal x2');
  await app.settle();
  expect.soft(await cutText(sheet), 'a new kit, something to add').toEqual([]);
  await shot(app, 'gear-text-8-new-kit');
});

test('gear at 200% text: a kit open, and the gigs it can go on @smoke', async ({ app }) => {
  await longName(app);
  await openHubPage(app, 'Gear & inventory');
  await largeText(app);
  await seen(app.page.getByRole('tab', { name: new RegExp(`^${app.t('Kits')}`) }).or(app.button('Kits'))).click();
  await seen(app.page.getByRole('button', { name: /Club · full PA/i })).click();
  const page = app.page.locator('[aria-label="Club · full PA"]').filter({ visible: true }).last();
  await expect(page).toBeVisible();
  await app.settle();
  expect.soft(await cutText(page), 'a kit').toEqual([]);
  await shot(app, 'gear-text-9-kit');
  await page.getByRole('button', { name: app.t('Use for a gig'), exact: true }).click();
  const gigs = app.page.getByRole('dialog', { name: new RegExp(app.t('Use for a gig')) }).last();
  await expect(gigs.getByRole('checkbox').first()).toBeVisible();
  await app.settle();
  expect.soft(await cutText(gigs), 'its gigs').toEqual([]);
  await shot(app, 'gear-text-10-kit-gigs');
});

test('gear at 200% text: a gig’s kit, ticked, and another one picked @smoke', async ({ app }) => {
  await longName(app);
  await openEvent(app, SEED.wedding);
  await largeText(app);
  const kit = await gigKit(app);
  const boxes = (await bandGear(app, kit)).getByRole('checkbox');
  await boxes.first().click();
  await boxes.nth(1).click();
  await app.settle();
  expect.soft(await cutText(kit), 'the kit').toEqual([]);
  await kit.evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await shot(app, 'gear-text-11-gig-kit');
  // A phone: the kit is a sheet, with the button at its foot; a big screen has EDIT beside its heading.
  await kit.getByRole('button', { name: app.t('Change the kit'), exact: true }).or(kit.getByRole('button', { name: new RegExp(`^${app.t('EDIT')}: `, 'i') })).first().click();
  const pick = app.page.getByRole('dialog', { name: new RegExp(app.t('Kit for this gig')) }).last();
  await expect(pick.getByRole('checkbox').first()).toBeVisible();
  await app.settle();
  expect.soft(await cutText(pick), 'the kits to pick').toEqual([]);
  await shot(app, 'gear-text-12-pick');
});

/* The longest status (In Reparatur) on the narrowest phone. */
test.describe('in German, 320 px wide', () => {
  test.use({ lang: 'de', viewport: { width: 320, height: 640 } });
  test.beforeEach(() => test.skip(test.info().project.name !== 'phone-portrait', 'one narrow phone is enough'));

  test('gear at 200% text: the list and a gig’s kit', async ({ app }) => {
    await longName(app);
    await openHubPage(app, 'Gear & inventory');
    await largeText(app);
    expect.soft(await cutText(hub(app)), 'the list').toEqual([]);
    await app.page.getByRole('button', { name: app.t('Edit {name}', { name: LONG }) }).filter({ visible: true }).first().evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await shot(app, 'gear-text-13-list-de');
    await systemBack(app);
    await systemBack(app);
    await openEvent(app, SEED.wedding);
    const kit = await gigKit(app);
    await bandGear(app, kit);
    await app.settle();
    expect.soft(await cutText(kit), 'the kit').toEqual([]);
    await kit.getByRole('checkbox').first().evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await shot(app, 'gear-text-14-kit-de');
  });
});
