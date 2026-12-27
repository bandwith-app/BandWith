import path from 'node:path';
import type { Locator } from '@playwright/test';
import { test, expect, type App } from '../fixtures';
import { openEvent, eventDetail, systemBack, SEED, liveControl } from '../support/flows';
import { openWith } from '../support/rehearsal';
import { besideList, openHubPage, chip, pickFilter } from '../support/hub';
import { itemForm, openAddGear } from '../support/gear';
import { exitLive, openWithFocusSongs, openLive as openRehearsalLive, isLaptop, WEEKLY } from '../support/live';

/**
 * Block 8 "Live and gear" (12-20 feedback, cases 241 242 245 264 265 266 268):
 * audio never stops by mistake, and the gear pages say what they hold.
 * Every test saves its screens (e2e/.results/shots/, uploaded by CI on every
 * run) to compare with the "after" drawings on each device profile.
 */

/** Saves the screen as it is now, for the before/after comparison. */
async function shot(app: App, name: string) {
  await app.settle();
  const info = test.info();
  // The computer runs inside the phone project, at a computer's size.
  const where = (app.page.viewportSize()?.width ?? 0) >= 1400 ? 'computer' : info.project.name;
  await app.page.screenshot({ path: path.join(info.project.outputDir, 'shots', `${name}--${where}.png`) });
}

/** A short silent WAV: the Regia only needs something it can play. */
function silentWav(seconds = 30): Buffer {
  const rate = 8000;
  const data = rate * seconds * 2;
  const b = Buffer.alloc(44 + data);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + data, 4);
  b.write('WAVE', 8);
  b.write('fmt ', 12);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(data, 40);
  return b;
}

const visible = (l: Locator) => l.filter({ visible: true }).first();

test.describe('241 · 242 · the stage manager’s audio', () => {
  test.use({ autoOpen: false });

  test('@smoke while the audio plays: Turn off is held, and leaving Live asks first', async ({ app }) => {
    test.skip(isLaptop(), 'the floor wedge is a musician’s screen: no stage manager controls there');
    test.slow();
    const title = SEED.gigToday;
    await app.page.context().route('**/regia-b8/**', (route) =>
      route.fulfill({ status: 200, contentType: 'audio/wav', body: silentWav(), headers: { 'access-control-allow-origin': '*' } }),
    );
    await openWith(app, (db) => {
      db.songs.forEach((s, i) => {
        s.audio_url = `https://media.example/regia-b8/${i}.wav`;
      });
    });
    await openEvent(app, title);
    await visible(app.button('Open Live', { exact: true })).click();
    const stage = app.page.getByRole('dialog', { name: app.t('Live: {title}', { title }) });
    await expect(stage).toBeAttached();
    await app.settle();
    await (await liveControl(app, stage, 'Stage manager: play audio here')).click();
    // Its own full screen first: Back to admin, then the bar in Live.
    await visible(app.page.getByRole('button', { name: app.t('Back to admin'), exact: true })).click();
    const backAsk = app.page.getByRole('alertdialog', { name: app.t('Back to admin?') });
    await expect(backAsk).toBeVisible();
    await backAsk.getByRole('button', { name: app.t('Back to admin'), exact: true }).click();
    const bar = app.page.getByRole('region', { name: app.t('Stage manager'), exact: true }).filter({ visible: true });
    await expect(bar).toBeVisible();
    // Audio ready, then Play: the song plays to the mixer.
    await expect(bar.getByText(/Audio ready/)).toBeVisible({ timeout: 20_000 });
    await bar.getByRole('button', { name: /^Play/ }).first().click();
    await expect(bar.getByRole('button', { name: app.t('Pause') })).toBeVisible({ timeout: 20_000 });

    // 242: Turn off is held while it plays.
    const off = bar.getByRole('button', { name: `${app.t('Turn off')} · ${app.t('Hold to turn off')}` });
    await expect(off).toBeVisible();
    await expect(off).toContainText(app.t('Hold to turn off'));
    await off.click();
    await expect(bar.getByRole('button', { name: app.t('Pause') })).toBeVisible();
    await shot(app, '242-hold-to-turn-off');

    // 241: Exit Live asks; Stay in Live keeps the audio playing.
    await exitLive(app);
    const ask = app.page.getByRole('dialog', { name: app.t('Stop the band’s audio?') });
    await expect(ask).toBeVisible();
    await expect(ask).toContainText(app.t('It’s playing to the mixer.'));
    await shot(app, '241-stop-the-audio');
    await ask.getByRole('button', { name: app.t('Stay in Live'), exact: true }).click();
    await expect(ask).toHaveCount(0);
    await expect(stage).toBeAttached();
    await expect(bar.getByRole('button', { name: app.t('Pause') })).toBeVisible();

    // System Back asks too; Stop and exit leaves.
    await systemBack(app);
    await expect(ask).toBeVisible();
    await ask.getByRole('button', { name: app.t('Stop and exit'), exact: true }).click();
    await expect(stage).toHaveCount(0);
    await expect(eventDetail(app)).toBeVisible();
  });
});

test.describe('245 · a rehearsal in Live, the Duo folded like a laptop', () => {
  test.use({ autoOpen: false });

  test('@smoke the deck has the next song and End rehearsal; the summary comes up over Live', async ({ app }) => {
    await openWithFocusSongs(app, { minutesAgo: 12 });
    await openEvent(app, WEEKLY);
    await openRehearsalLive(app);
    if (!isLaptop()) {
      await shot(app, '245-live-rehearsal');
      return;
    }
    const deck = app.page.getByRole('region', { name: app.t('Controls'), exact: true });
    // With the lyrics on the display, the deck says what comes next.
    await expect(app.page.locator('.bw-fold-display')).toContainText('Paper boats on the');
    await expect(deck).toContainText('Harbor Lights');
    const end = deck.getByRole('button', { name: app.t('End rehearsal'), exact: true });
    await expect(end).toBeInViewport({ ratio: 1 });
    await shot(app, '245-laptop-deck');
    await app.check('Live folded like a laptop, with the rehearsal controls');
    await end.click();
    await deck.getByRole('button', { name: app.t('End now'), exact: true }).click();
    const summary = app.page.getByRole('dialog', { name: app.t('Rehearsal summary') });
    await expect(summary).toBeVisible();
    // On top: what is at Done's centre is Done itself.
    const done = summary.getByRole('button', { name: app.t('Done'), exact: true });
    const onTop = await done.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    });
    expect(onTop, 'the summary’s Done is under another layer').toBe(true);
    await shot(app, '245-laptop-summary');
    await done.click();
    await expect(summary).toHaveCount(0);
    await expect(deck).toBeVisible();
  });
});

/** The gig's Gear row: on tablets in the Rider & stage tab. */
async function gigGear(app: App): Promise<Locator> {
  const region = eventDetail(app).getByRole('region', { name: app.t('Gear'), exact: true });
  if (!(await region.count())) {
    const tab = visible(eventDetail(app).getByRole('tab', { name: new RegExp(app.t('RIDER & STAGE'), 'i') }).or(eventDetail(app).getByRole('button', { name: new RegExp(`^${app.t('RIDER & STAGE')}$`, 'i') })));
    await tab.click();
  }
  await expect(region).toBeAttached();
  await region.scrollIntoViewIfNeeded();
  return region;
}

test.describe('264 · a gig with no gear kit', () => {
  test.use({ autoOpen: false });

  test('@smoke the gig shows Gear: No kit yet, and Make a gear kit opens a new kit for it', async ({ app }) => {
    await openWith(app, (db) => {
      db.gear_kits = [];
      db.gear_kit_items = [];
      db.event_gear_kits = [];
    });
    await openEvent(app, SEED.wedding);
    // Phones: its tile, which says there is none and opens the new kit itself.
    await expect(eventDetail(app).getByTestId('detail-tiles').or(eventDetail(app).getByRole('tablist')).filter({ visible: true }).first()).toBeVisible();
    if (await visible(eventDetail(app).getByTestId('detail-tiles')).count()) {
      const tile = visible(eventDetail(app).getByTestId('tile-kit'));
      await expect(tile).toContainText(app.t('Gear kit'));
      await expect(tile).toContainText(app.t('None yet'));
      await shot(app, '264-gig-no-kit');
      await tile.click();
    } else {
      const gear = await gigGear(app);
      await expect(gear).toContainText(app.t('No kit yet'));
      await shot(app, '264-gig-no-kit');
      await gear.getByRole('button', { name: app.t('Make a gear kit'), exact: true }).click();
    }
    const sheet = app.page.getByRole('dialog', { name: new RegExp(app.t('New kit')) });
    await expect(sheet).toBeVisible();
    await shot(app, '264-new-kit-from-gig');
  });

  test('@smoke an empty gear list: the first item is typed in the new kit', async ({ app }) => {
    await openWith(app, (db) => {
      db.inventory = [];
      db.gear_kits = [];
      db.gear_kit_items = [];
      db.event_gear_kits = [];
    });
    await openHubPage(app, 'Gear & inventory');
    await visible(app.button('Kits')).click();
    await visible(app.button('New kit', { exact: true })).click();
    const sheet = app.page.getByRole('dialog', { name: new RegExp(app.t('New kit')) });
    await sheet.getByLabel(app.t('Kit name')).fill('Acoustic duo');
    await shot(app, '264-empty-gear-new-kit');
    const find = sheet.getByLabel(app.t('Find or add gear'));
    await find.fill('Shure SM58 x4');
    await find.press('Enter');
    await expect(sheet.getByRole('checkbox', { name: /Shure SM58/ })).toBeChecked();
    await expect(find).toHaveValue('');
    await expect(sheet.getByLabel(app.t('Kit name'))).toHaveValue('Acoustic duo');
    await shot(app, '264-first-item-in-the-kit');
  });
});

async function addCableUnderFilter(app: App) {
  await openHubPage(app, 'Gear & inventory');
  await pickFilter(app, 'Category', 'Microphones');
  const { form, field } = await openAddGear(app);
  // 265: what the name doesn't tell goes in the filter's category; what it tells wins.
  await field.fill('Blue Yeti');
  await expect(form.getByRole('button', { name: new RegExp(`^${app.t('Details')}`) })).toContainText(app.t('Microphones'));
  await shot(app, '265-add-on-the-filter');
  await field.fill('XLR cable 25 ft');
  await form.getByRole('button', { name: app.t('Add'), exact: true }).click();
  await expect(form.getByRole('status').filter({ hasText: app.t('{name} added. What’s next?', { name: 'XLR cable 25 ft' }) })).toBeVisible();
  await form.getByRole('button', { name: app.t('Done'), exact: true }).click();
  await expect(form).toHaveCount(0);
  await expect(visible(chip(app, app.t('All')))).toHaveAttribute('aria-pressed', 'true');
  // Beside the list it is open, and its row says so; elsewhere its row is lit.
  const row = (await besideList(app)) ? app.page.locator('.bw-hub-list li').filter({ has: app.page.locator('[aria-current="true"]') }) : app.page.locator('li[data-just-added="true"]');
  await expect(visible(row)).toContainText('XLR cable 25 ft');
  await expect(visible(row)).toBeInViewport({ ratio: 0.99 });
  if (await besideList(app)) await expect(itemForm(app, 'XLR cable 25 ft')).toBeVisible();
  await shot(app, '265-added-and-selected');
}

async function askToDeleteClubKit(app: App) {
  await openHubPage(app, 'Gear & inventory');
  await visible(app.button('Kits')).click();
  await visible(app.page.getByRole('button', { name: /Club · full PA/ })).click();
  // The kit's own Edit (the list behind has others).
  // A dialog on its own, a region beside the list (Duo book, wide splits).
  const detail = visible(app.page.getByRole('dialog', { name: 'Club · full PA' }).or(app.page.getByRole('region', { name: 'Club · full PA' })));
  await detail.getByRole('button', { name: app.t('Edit'), exact: true }).first().click();
  const editor = app.page.getByRole('dialog', { name: new RegExp(app.t('Edit kit')) });
  await editor.getByRole('button', { name: app.t('Delete kit'), exact: true }).click();
  const ask = app.page.getByRole('alertdialog', { name: app.t('Delete {name}?', { name: 'Club · full PA' }) });
  await expect(ask).toBeVisible();
  await expect(ask).toContainText(SEED.wedding);
  return ask;
}

test.describe('265 · 266 · 268 · gear', () => {
  test('@smoke 265: an item added under a filter that hides it is shown and selected', async ({ app }) => {
    await addCableUnderFilter(app);
  });

  test('@smoke 268: deleting a kit names the gigs that use it; Keep keeps it, Delete has Undo', async ({ app }) => {
    const ask = await askToDeleteClubKit(app);
    await shot(app, '268-delete-kit-ask');
    await ask.getByRole('button', { name: app.t('Keep'), exact: true }).click();
    await expect(ask).toHaveCount(0);
    const editor = app.page.getByRole('dialog', { name: new RegExp(app.t('Edit kit')) });
    await editor.getByRole('button', { name: app.t('Delete kit'), exact: true }).click();
    await ask.getByRole('button', { name: app.t('Delete'), exact: true }).click();
    await expect(visible(app.page.getByRole('button', { name: app.t('Undo'), exact: true }))).toBeVisible();
    await shot(app, '268-deleted-with-undo');
  });
});

test.describe('266 · a member opens band gear', () => {
  test.use({ role: 'member' });

  test('@smoke the band’s item opens read-only: where it is and its notes', async ({ app }) => {
    await app.editDb((db) => {
      const mic = db.inventory.find((i) => i.name === 'Shure SM58')!;
      mic.location = 'Blackbox Studios, room 2, the grey road case under the desk';
      mic.notes = 'Capsule 3 crackles: use it last';
    });
    await openHubPage(app, 'Gear & inventory');
    await visible(app.page.getByRole('button', { name: app.t('Open {name}', { name: 'Shure SM58' }) })).click();
    const sheet = itemForm(app, 'Shure SM58');
    await expect(sheet).toContainText('Blackbox Studios, room 2, the grey road case under the desk');
    await expect(sheet).toContainText('Capsule 3 crackles: use it last');
    await shot(app, '266-member-reads-band-gear');
  });
});

test.describe('on a computer', () => {
  test.use({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false });

  test('265 on a computer screen', async ({ app }) => {
    test.skip(test.info().project.name !== 'phone-portrait', 'one computer run is enough');
    await addCableUnderFilter(app);
  });

  test('268 on a computer screen', async ({ app }) => {
    test.skip(test.info().project.name !== 'phone-portrait', 'one computer run is enough');
    await askToDeleteClubKit(app);
    await shot(app, '268-delete-kit-ask');
  });
});
