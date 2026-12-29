import { test, expect, type App } from '../fixtures';
import { openEvent, SEED, systemBack } from '../support/flows';
import { addByEnter, bandGear, gigKit, itemForm, openAddGear, seen, shot } from '../support/gear';
import { chip, openHubPage } from '../support/hub';
import { openWith } from '../support/rehearsal';

/**
 * Gear as easy as the rest of the app (owner, Dec 22): one field to add, a pasted list, a kit made
 * as you type, and the gig's kit ticked off while loading, with or without signal (310). Every
 * screen is saved for the look on each profile.
 */

const LIST = ['Shure SM58 x4', 'Mic stand x4', 'XLR cable x12', 'DI box x2', 'Boss RC-5', 'Triton 6x9', '2x12 cabinet', 'Power strip', 'Snare', 'Gaffer tape'];

const paste = (app: App, text: string) =>
  app.page.evaluate((value) => {
    const data = new DataTransfer();
    data.setData('text/plain', value);
    document.activeElement!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, text);

async function addSome(app: App) {
  await openHubPage(app, 'Gear & inventory');
  await shot(app, 'gear-01-list');
  await app.check('Gear list');
  // Nothing of the rows scrolling beneath shows, or is tapped, over Add gear.
  const covered = await seen(app.button('Add gear')).evaluate((el) => {
    const r = el.getBoundingClientRect();
    return Array.from({ length: 60 }, (_, i) => document.elementFromPoint(r.left + r.height / 2 + ((r.width - r.height) * i) / 59, r.top + r.height / 2))
      .filter((hit) => !el.contains(hit))
      .map((hit) => hit?.closest('button')?.getAttribute('aria-label') ?? hit?.tagName);
  });
  expect(covered).toEqual([]);
  const { form, field } = await openAddGear(app);
  await shot(app, 'gear-02-add');
  // How the line was read shows, and one tap puts it back.
  await field.fill('Shure Beta 58 x2');
  await expect(form.getByRole('status').filter({ hasText: app.t('Read as {count} × {name}.', { count: 2, name: 'Shure Beta 58' }) })).toBeVisible();
  await expect(form.getByRole('button', { name: app.t('Keep as typed'), exact: true })).toBeVisible();
  await shot(app, 'gear-03-read');
  await app.check('Add gear, a line read');
  await field.press('Enter');
  await expect(form.getByText(app.t('Added now · {count}', { count: 1 }))).toBeVisible();
  await addByEnter(app, form, 'Sax stand');
  await expect(form.getByText(app.t('Added now · {count}', { count: 2 }))).toBeVisible();
  await shot(app, 'gear-04-two-added');
  // Undo takes back the last one only.
  await form.getByRole('button', { name: app.t('Undo {name}', { name: 'Sax stand' }) }).click();
  await expect(form.getByText(app.t('Added now · {count}', { count: 1 }))).toBeVisible();
  await expect.poll(async () => (await app.readDb()).inventory.filter((i) => ['Shure Beta 58', 'Sax stand'].includes(i.name as string)).map((i) => [i.name, i.quantity, i.category])).toEqual([['Shure Beta 58', 2, 'Microphones']]);
  await form.getByRole('button', { name: app.t('Done'), exact: true }).click();
  await expect(form).toHaveCount(0);
}

async function pasteTen(app: App) {
  await openHubPage(app, 'Gear & inventory');
  const { form, field } = await openAddGear(app);
  await field.focus();
  await paste(app, LIST.map((l) => `- ${l}`).join('\n\n'));
  const head = form.getByRole('heading', { name: app.t('{count} items from your list', { count: 10 }) });
  await expect(head).toBeFocused();
  for (const kept of ['Boss RC-5', 'Triton 6x9', '2x12 cabinet']) await expect(form.getByText(kept, { exact: true })).toBeVisible();
  await expect(form.getByRole('button', { name: app.t('Keep “{text}” as typed', { text: 'XLR cable x12' }) })).toBeVisible();
  await shot(app, 'gear-05-list-to-check');
  await app.check('Add gear, a pasted list');
  await form.getByRole('button', { name: app.t('Add {count} items', { count: 10 }), exact: true }).click();
  await expect(form.getByText(app.t('Added now · {count}', { count: 10 }))).toBeVisible();
  await expect(field).toBeFocused();
  await shot(app, 'gear-06-ten-added');
}

async function packTheVan(app: App) {
  await openEvent(app, SEED.wedding);
  const kit = await gigKit(app);
  // What I bring first, whole; the band's gear under it, one tap away: the two that need a look come first.
  await expect(kit.getByRole('status').first()).toHaveText(app.t('{done} of {total} packed', { done: 0, total: 1 }));
  const band = await bandGear(app, kit);
  const boxes = band.getByRole('checkbox');
  await expect(boxes.first()).toContainText('DI boxes');
  await expect(boxes.first()).toContainText(app.t('In repair'));
  await shot(app, 'gear-07-gig-kit');
  await boxes.nth(1).click();
  await expect(boxes.nth(1)).toBeChecked();
  await expect(boxes.nth(1)).toContainText(`${app.t('Packed')} · ${app.t('You')}`);
  // In repair, taken anyway: said on the row.
  await boxes.first().click();
  await expect(boxes.first()).toContainText(app.t('Packed anyway'));
  await expect(band.getByRole('status')).toHaveText(app.t('{done} of {total} packed', { done: 2, total: 12 }));
  await shot(app, 'gear-08-two-packed');
  await app.check('A gig’s kit, two packed');
  for (const box of await kit.getByRole('checkbox').all()) if (!(await box.isChecked())) await box.click();
  await expect(kit.getByRole('status')).toHaveText([app.t('{done} of {total} packed', { done: 1, total: 1 }), app.t('All {count} packed', { count: 12 })]);
  await expect.poll(async () => (await app.readDb()).event_gear_packed.filter((r) => r.packed).length).toBe(13);
  await kit.scrollIntoViewIfNeeded();
  await shot(app, 'gear-09-all-packed');
}

test.describe('add gear', () => {
  test('@smoke type, Enter, the next one: how it was read shows, Undo takes it back', async ({ app }) => {
    await addSome(app);
  });

  test('@smoke a pasted list is checked, then added in one go', async ({ app }) => {
    await pasteTen(app);
  });

  test('@smoke typed and not added: leaving asks, Keep editing keeps it', async ({ app }) => {
    await openHubPage(app, 'Gear & inventory');
    const { form, field } = await openAddGear(app);
    await field.fill('Sax stand');
    await systemBack(app);
    const ask = seen(app.page.getByRole('dialog', { name: new RegExp(`^${app.t('Save')}`) }));
    await expect(ask).toBeVisible();
    await ask.getByRole('button', { name: app.t('Keep editing'), exact: true }).click();
    await expect(field).toHaveValue('Sax stand');
  });
});

test('@smoke find: by name, by place, and only what needs a look', async ({ app }) => {
  await openHubPage(app, 'Gear & inventory');
  const row = (name: string) => app.page.getByRole('button', { name: app.t('Edit {name}', { name }) }).filter({ visible: true });
  // On the Duo the field opens from the bar.
  const search = seen(app.page.getByRole('searchbox', { name: new RegExp(`^${app.t('Search equipment')}`) }));
  if (!(await search.count())) await seen(app.page.getByRole('button', { name: app.t('Search equipment'), exact: true })).click();
  await search.fill('case b');
  await expect(row('Sub 18"')).toHaveCount(1);
  await expect(row('XR18 mixer')).toHaveCount(0);
  await search.fill('');
  await seen(chip(app, app.t('Needs a look'))).click();
  await expect(row('DI boxes')).toHaveCount(1);
  await expect(row('XR18 mixer')).toHaveCount(0);
  await shot(app, 'gear-10-needs-a-look');
  await row('DI boxes').click();
  const form = itemForm(app, 'DI boxes');
  await expect(form.getByRole('button', { name: app.t('In repair'), exact: true })).toHaveAttribute('aria-pressed', 'true');
  await shot(app, 'gear-11-item');
  await app.check('An item open');
});

test('@smoke a kit: find what is there, add what isn’t, without leaving it', async ({ app }) => {
  await openHubPage(app, 'Gear & inventory');
  await seen(app.page.getByRole('tab', { name: new RegExp(`^${app.t('Kits')}`) }).or(app.button('Kits'))).click();
  await seen(app.button('New kit', { exact: true })).click();
  const sheet = app.page.getByRole('dialog', { name: new RegExp(app.t('New kit')) });
  await sheet.getByLabel(app.t('Kit name')).fill('Club duo');
  const find = sheet.getByLabel(app.t('Find or add gear'));
  await find.fill('sm58');
  await sheet.getByRole('checkbox', { name: /Shure SM58/ }).click();
  await find.fill('Loop pedal');
  await shot(app, 'gear-12-kit-add');
  await find.press('Enter');
  await expect(sheet.getByRole('checkbox', { name: /Loop pedal/ })).toBeChecked();
  await expect(sheet.getByText(app.t('{count} selected', { count: 2 }))).toBeVisible();
  await shot(app, 'gear-13-kit');
  await app.check('A new kit');
  await sheet.getByRole('button', { name: app.t('Create kit'), exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect.poll(async () => (await app.readDb()).gear_kits.some((k) => k.name === 'Club duo')).toBe(true);
});

test.describe('pack the van', () => {
  test('@smoke what needs a look first, who packed it, all packed in words', async ({ app }) => {
    test.slow(); // thirteen ticks and four pictures: 47 s of 60 on the laptop pose
    await packTheVan(app);
  });

  test('@smoke no signal: the tick stays and waits, and goes when the signal is back', async ({ app }) => {
    await openEvent(app, SEED.wedding);
    const kit = await gigKit(app);
    const box = (await bandGear(app, kit)).getByRole('checkbox').nth(2);
    await app.page.context().setOffline(true);
    await box.click();
    await expect(box).toBeChecked();
    await expect(box).toContainText(app.t('Waiting for signal'));
    await shot(app, 'gear-14-no-signal');
    await app.page.context().setOffline(false);
    await expect.poll(async () => (await app.readDb()).event_gear_packed.length, { timeout: 15_000 }).toBe(1);
    await expect(box).not.toContainText(app.t('Waiting for signal'));
    await expect(box).toBeChecked();
  });
});

test.describe('a member', () => {
  test.use({ role: 'member', autoOpen: false });

  test('@smoke on the lineup: ticks too, and sees who did', async ({ app }) => {
    await openWith(app, (db, { me }) => {
      const other = db.profiles.find((p) => p.id !== me && db.band_members.some((m) => m.user_id === p.id))!;
      const item = db.inventory.find((i) => i.name === 'XR18 mixer')!;
      const gig = db.event_gear_kits[0].event_id;
      db.event_gear_packed = [{ event_id: gig, inventory_id: item.id, packed: true, changed_by: other.id, changed_at: new Date().toISOString() }];
      if (!db.event_members.some((m) => m.event_id === gig && m.user_id === me)) db.event_members.push({ id: 'em-gear', event_id: gig, user_id: me, status: 'confirmed' });
    });
    await openEvent(app, SEED.wedding);
    const kit = await gigKit(app);
    await expect(kit.getByRole('status')).toHaveText([app.t('{done} of {total} packed', { done: 0, total: 1 }), app.t('{done} of {total} packed', { done: 1, total: 12 })]);
    const first = kit.getByRole('checkbox').first();
    await first.click();
    await expect(first).toBeChecked();
    const band = await bandGear(app, kit);
    await expect(band.getByRole('checkbox', { name: /XR18 mixer/ })).toContainText(new RegExp(`${app.t('Packed')} · \\S`));
    await shot(app, 'gear-15-member');
  });
});

test.describe('on a computer', () => {
  test.use({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false });
  test.beforeEach(() => test.skip(test.info().project.name !== 'phone-portrait', 'one computer run is enough'));

  test('add gear', async ({ app }) => addSome(app));
  test('a pasted list', async ({ app }) => pasteTen(app));
  test('pack the van', async ({ app }) => packTheVan(app));
});
