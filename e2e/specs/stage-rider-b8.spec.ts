import { join } from 'node:path';
import { test, expect, type App } from '../fixtures';
import { openEvent, eventDetail, SEED } from '../support/flows';

/**
 * Block 8 "Stage and rider" (Dec 20 feedback 257, 258, 259, 260, 261, 314):
 * the venue sees the same stage plot the band sees.
 *
 * - 257: "Who brings what" that could not save keeps my text, with the error
 *   and Try again above Save, in the sheet.
 * - 258: Share link on a suggested stage saves it first.
 * - 259: a change after the venue agreed says so, with Send the new version.
 * - 260: another admin's change is shown before mine is written.
 * - 261: Delete layout has Undo; New layout asks before a half-finished edit.
 * - 314: a new layout gets its own name ("Trio 2").
 *
 * Each case saves its screen as e2e/.results/shots/<case>-<device>.png (the
 * CI uploads them on every run) to compare with the "after" drawings.
 */

const isWide = (app: App) => app.page.evaluate(() => document.documentElement.hasAttribute('data-bw-wide'));

const riderScreen = (app: App) =>
  app.page
    .getByRole('dialog', { name: app.t('Rider & stage') })
    .or(app.page.getByRole('region', { name: app.t('Rider & stage'), exact: true }))
    .first();

async function openRiderStage(app: App) {
  if (await isWide(app)) {
    await app.page.getByRole('tab', { name: app.t('RIDER & STAGE') }).click();
    await expect(app.page.getByRole('tab', { name: app.t('RIDER & STAGE') })).toHaveAttribute('aria-selected', 'true');
  } else {
    await eventDetail(app).getByRole('button', { name: `${app.t('OPEN')}: ${app.t('RIDER & STAGE')}` }).click();
    await expect(riderScreen(app)).toBeVisible();
  }
  await app.settle();
}

/** A picture of this screen on this device, for the CI artifact "e2e-shots-<shard>". */
async function shot(app: App, name: string) {
  await app.settle();
  const info = test.info();
  await app.page.screenshot({ path: join(info.project.outputDir, 'shots', `${name}-${info.project.name}.png`) });
}

/** The demo makes the stage's saves fail (dev builds only), as a server error would. */
const failStageWrites = (app: App, on: boolean) =>
  app.page.evaluate((v) => {
    const w = window as unknown as { __bwDemoWrites?: Record<string, string> };
    w.__bwDemoWrites = { ...(w.__bwDemoWrites ?? {}), event_stage: v ? 'fail' : '' };
  }, on);

/** The wedding's stage row in the live demo database. */
const weddingStage = (app: App) =>
  app.page.evaluate(() => {
    const db = (globalThis as unknown as { __bwDemoDb: () => Record<string, Record<string, unknown>[]> }).__bwDemoDb();
    const ev = db.events.find((e) => e.title === 'Hudson Valley Wedding')!;
    return db.event_stage.find((s) => s.event_id === ev.id) as Record<string, unknown>;
  });

/** The web share sheet answers "shared" (WebKit's own would wait for a person). */
const stubShare = (app: App) =>
  app.page.evaluate(() => {
    (navigator as unknown as { share: () => Promise<void> }).share = async () => {};
  });

const bringsSheet = (app: App) => app.page.getByRole('dialog', { name: app.t('Who brings what') });

test.describe('Stage and rider (block 8)', () => {
  test('257: Who brings what keeps my text when the save fails, Try again saves it', async ({ app }) => {
    await openEvent(app, SEED.wedding);
    await openRiderStage(app);
    await failStageWrites(app, true);
    await app.page.getByRole('button', { name: app.t('Edit who brings what') }).first().click();
    const sheet = bringsSheet(app);
    const brings = sheet.getByRole('textbox', { name: new RegExp(app.t('BAND BRINGS · one per line').split(' ·')[0]) });
    await brings.fill('PA 2× 12" + sub\nDrums: Marta');
    await sheet.getByRole('button', { name: app.t('SAVE'), exact: true }).click();
    await expect(sheet.getByRole('alert')).toContainText(app.t('Not saved. Your text is here.'));
    await expect(brings).toHaveValue('PA 2× 12" + sub\nDrums: Marta');
    const again = sheet.getByRole('button', { name: app.t('Try again') });
    await expect(again).toBeVisible();
    // A phone held sideways: the two buttons share a row, so the typed text stays in view.
    if ((app.page.viewportSize()?.height ?? 1000) <= 520) {
      const a = (await again.boundingBox())!;
      const b = (await sheet.getByRole('button', { name: app.t('SAVE'), exact: true }).boundingBox())!;
      expect(Math.abs(a.y - b.y)).toBeLessThan(2);
      expect(b.x).toBeGreaterThanOrEqual(a.x + a.width);
    }
    await shot(app, '257-not-saved');
    await failStageWrites(app, false);
    await sheet.getByRole('button', { name: app.t('Try again') }).click();
    await expect(sheet).toHaveCount(0);
    expect((await weddingStage(app)).band_brings).toEqual(['PA 2× 12" + sub', 'Drums: Marta']);
  });

  test('258: sharing the link of a suggested stage saves it first', async ({ app }) => {
    await openEvent(app, SEED.gigToday);
    await openRiderStage(app);
    await app.button('CREATE RIDER').first().click();
    await app.settle();
    const share = app.page.getByRole('button', { name: app.t('SHARE LINK WITH THE VENUE') }).or(app.page.getByRole('button', { name: app.t('SHARE'), exact: true })).first();
    await stubShare(app);
    await share.click();
    await expect(app.page.getByText(new RegExp(`^${app.t('Stage saved.')}`)).first()).toBeVisible();
    await shot(app, '258-stage-saved');
    // What the venue's link reads (bw_rider_view, migration 209) is that row: not an empty page.
    const row = await app.page.evaluate(() => {
      const db = (globalThis as unknown as { __bwDemoDb: () => Record<string, Record<string, unknown>[]> }).__bwDemoDb();
      const ev = db.events.find((e) => e.title === 'Rooftop Session')!;
      return db.event_stage.find((s) => s.event_id === ev.id) ?? null;
    });
    expect(row).not.toBeNull();
    expect((row!.plots as unknown[]).length).toBeGreaterThan(0);
    expect(Array.isArray(row!.inputs)).toBe(true);
  });

  test('259: a change after the venue agreed says so and sends the new version', async ({ app }) => {
    await openEvent(app, SEED.wedding);
    await openRiderStage(app);
    await app.page.getByRole('button', { name: app.t('Edit who brings what') }).first().click();
    const sheet = bringsSheet(app);
    await sheet.getByRole('textbox', { name: new RegExp(app.t('VENUE PROVIDES · one per line').split(' ·')[0]) }).fill('Power 2× 20A\nStage 20 × 13 ft\nTwo wedges');
    await sheet.getByRole('button', { name: app.t('SAVE'), exact: true }).click();
    await expect(sheet).toHaveCount(0);
    await expect(app.page.getByText(app.t('Changed after the venue agreed')).first()).toBeVisible();
    // Exact: getByText would also match "Changed after the venue agreed".
    await expect(app.page.getByText(app.t('VENUE AGREED'), { exact: true })).toHaveCount(0);
    expect((await weddingStage(app)).venue_agreed).toBe(false);
    await shot(app, '259-changed-after-agreed');
    await stubShare(app);
    // In the page's bar: Send, with what and to whom over it. Beside the gig: on the rider's card.
    const inBar = app.page.locator('[data-bottom-action]').filter({ hasText: app.t('Send') }).getByRole('button', { name: app.t('Send'), exact: true });
    await inBar.or(app.page.getByRole('button', { name: app.t('Send the new version') })).filter({ visible: true }).first().click();
    await expect(app.page.getByText(app.t('Technical rider · v{version}', { version: 4 })).or(app.page.getByText(app.t('TECHNICAL RIDER · V{version}', { version: 4 }))).first()).toBeVisible();
    await expect(app.page.getByText(app.t('Changed after the venue agreed'))).toHaveCount(0);
  });

  test('260: the other admin changed the stage meanwhile: See both, Use mine', async ({ app }) => {
    await openEvent(app, SEED.wedding);
    await openRiderStage(app);
    // Marta changes the mixer while my screen is open.
    await app.page.evaluate(() => {
      const db = (globalThis as unknown as { __bwDemoDb: () => Record<string, Record<string, unknown>[]> }).__bwDemoDb();
      const ev = db.events.find((e) => e.title === 'Hudson Valley Wedding')!;
      const marta = db.profiles.find((p) => p.full_name === 'Marta C.')!;
      const s = db.event_stage.find((x) => x.event_id === ev.id)!;
      Object.assign(s, { mixer: 'X32', revision: Number(s.revision ?? 0) + 1, updated_by: marta.id, updated_at: new Date().toISOString() });
    });
    await app.page.getByRole('button', { name: app.t('Edit who brings what') }).first().click();
    const sheet = bringsSheet(app);
    await sheet.getByRole('textbox', { name: new RegExp(app.t('VENUE PROVIDES · one per line').split(' ·')[0]) }).fill('Power 2× 20A\nTwo wedges');
    await sheet.getByRole('button', { name: app.t('SAVE'), exact: true }).click();
    const ask = app.page.getByRole('dialog', { name: app.t('{name} changed the stage', { name: 'Marta' }) });
    await expect(ask).toBeVisible();
    // Nothing of mine written over hers yet.
    expect((await weddingStage(app)).mixer).toBe('X32');
    await ask.getByRole('button', { name: app.t('See both') }).click();
    await expect(ask.getByText('X32').first()).toBeVisible();
    await shot(app, '260-see-both');
    await ask.getByRole('button', { name: app.t('Use mine') }).click();
    await expect(ask).toHaveCount(0);
    await expect(sheet).toHaveCount(0);
    const row = await weddingStage(app);
    expect(row.mixer).toBe('X32');
    expect(row.venue_provides).toEqual(['Power 2× 20A', 'Two wedges']);
  });

  test('261 + 314: Delete layout has Undo; New layout asks first and gets its own name', async ({ app }) => {
    await openEvent(app, SEED.wedding);
    await openRiderStage(app);
    await app.page.getByRole('button', { name: app.t('Edit the stage plot') }).first().click();
    await app.page.getByRole('button', { name: new RegExp(app.t('DELETE LAYOUT')) }).first().click();
    await expect(app.page.getByText(app.t('Layout deleted')).first()).toBeVisible();
    await shot(app, '261-layout-deleted');
    await app.page.getByRole('button', { name: app.t('Undo') }).first().click();
    await expect(app.page.getByRole('tab', { name: 'Trio' }).first()).toBeVisible();
    expect(((await weddingStage(app)).plots as { name: string }[]).map((p) => p.name)).toEqual(['Full band', 'Trio']);

    // A half-finished rename: New layout asks, and saves nothing by itself.
    await app.page.getByRole('button', { name: app.t('Edit the stage plot') }).first().click();
    await app.page.getByLabel(app.t('Layout name')).first().fill('Full ba');
    await app.page.getByRole('button', { name: app.t('+ NEW LAYOUT') }).first().click();
    const ask = app.page.getByRole('dialog', { name: app.t('Save your changes?') });
    await expect(ask).toBeVisible();
    expect(((await weddingStage(app)).plots as { name: string }[]).map((p) => p.name)).toEqual(['Full band', 'Trio']);
    await ask.getByRole('button', { name: new RegExp(app.t('Discard'), 'i') }).click();
    await expect(app.page.getByLabel(app.t('Layout name')).first()).toHaveValue('Trio 2');
    expect(((await weddingStage(app)).plots as { name: string }[]).map((p) => p.name)).toEqual(['Full band', 'Trio', 'Trio 2']);
    await shot(app, '314-trio-2');
  });
});

/**
 * The screens of the block on every device (phone, tablet, Duo in every
 * posture, and a computer-sized window on the tablet project), saved for the
 * comparison with the drawings. Flows are checked above; these only stage
 * each screen.
 */
test.describe('Stage and rider screens (block 8)', () => {
  test.use({ autoOpen: false });

  /** A computer-sized window is a test of its own (on the tablet project): two sizes in one test ran out of its minute on CI. */
  const SIZES = [
    { name: 'on every device', tag: '', size: null },
    { name: 'on a computer', tag: '-desktop', size: { width: 1440, height: 900 } },
  ];

  for (const { name, tag, size } of SIZES) {
    test(`@smoke 259 and 260 ${name}`, async ({ app }) => {
      test.slow(); // Three screens and two starts of the app: 44 s on a busy CI tablet.
      test.skip(!!size && test.info().project.name !== 'ipad-landscape', 'a computer-sized window: once');
      await app.open();
      if (size) await app.page.setViewportSize(size);
      await openEvent(app, SEED.wedding);
      await openRiderStage(app);
      // 259: the plot changed after the venue agreed (the server marks it).
      await app.page.evaluate(() => {
        const db = (globalThis as unknown as { __bwDemoDb: () => Record<string, Record<string, unknown>[]> }).__bwDemoDb();
        const ev = db.events.find((e) => e.title === 'Hudson Valley Wedding')!;
        const s = db.event_stage.find((x) => x.event_id === ev.id)!;
        Object.assign(s, { venue_agreed: false, agreed_reset_at: new Date().toISOString(), revision: Number(s.revision ?? 0) + 1 });
        localStorage.setItem('bw-demo-db-v7', JSON.stringify(db));
      });
      // Reopen so the screen reads it. open() loads the page anew; a reload()
      // first would be cut short, and the app's stale-build reload would then
      // interrupt the goto.
      await app.open();
      if (size) await app.page.setViewportSize(size);
      await openEvent(app, SEED.wedding);
      await openRiderStage(app);
      await expect(app.page.getByText(app.t('Changed after the venue agreed')).first()).toBeVisible();
      await shot(app, `259${tag}`);
      // 260: Marta changes the mixer while the sheet is open.
      await app.page.evaluate(() => {
        const db = (globalThis as unknown as { __bwDemoDb: () => Record<string, Record<string, unknown>[]> }).__bwDemoDb();
        const ev = db.events.find((e) => e.title === 'Hudson Valley Wedding')!;
        const marta = db.profiles.find((p) => p.full_name === 'Marta C.')!;
        const s = db.event_stage.find((x) => x.event_id === ev.id)!;
        Object.assign(s, { mixer: 'X32', revision: Number(s.revision ?? 0) + 1, updated_by: marta.id });
      });
      await app.page.getByRole('button', { name: app.t('Edit who brings what') }).first().click();
      await bringsSheet(app).getByRole('textbox', { name: new RegExp(app.t('VENUE PROVIDES · one per line').split(' ·')[0]) }).fill('Power 2× 20A\nTwo wedges');
      await bringsSheet(app).getByRole('button', { name: app.t('SAVE'), exact: true }).click();
      const ask = app.page.getByRole('dialog', { name: app.t('{name} changed the stage', { name: 'Marta' }) });
      await expect(ask).toBeVisible();
      await ask.getByRole('button', { name: app.t('See both') }).click();
      await shot(app, `260${tag}`);
      await ask.getByRole('button', { name: app.t('Use mine') }).click();
      await expect(ask).toHaveCount(0);
      // 257: the same sheet when the save fails.
      await failStageWrites(app, true);
      await app.page.getByRole('button', { name: app.t('Edit who brings what') }).first().click();
      await bringsSheet(app).getByRole('textbox', { name: new RegExp(app.t('BAND BRINGS · one per line').split(' ·')[0]) }).fill('PA\nDrums: Marta');
      await bringsSheet(app).getByRole('button', { name: app.t('SAVE'), exact: true }).click();
      await expect(bringsSheet(app).getByRole('alert')).toContainText(app.t('Not saved. Your text is here.'));
      await shot(app, `257${tag}`);
      await failStageWrites(app, false);
      await bringsSheet(app).getByRole('button', { name: app.t('Try again') }).click();
      await expect(bringsSheet(app)).toHaveCount(0);
    });
  }

  for (const { name, tag, size } of SIZES) {
    test(`@smoke 261 and 314 ${name}`, async ({ app }) => {
      test.skip(!!size && test.info().project.name !== 'ipad-landscape', 'a computer-sized window: once');
      await app.open();
      if (size) await app.page.setViewportSize(size);
      await openEvent(app, SEED.wedding);
      await openRiderStage(app);
      await app.page.getByRole('button', { name: app.t('Edit the stage plot') }).first().click();
      await app.page.getByRole('button', { name: new RegExp(app.t('DELETE LAYOUT')) }).first().click();
      // Delete is at the bottom of the editor: the Undo must not be left above the screen.
      await expect(app.page.getByText(app.t('Layout deleted')).first()).toBeInViewport({ ratio: 1 });
      await expect(app.page.getByRole('button', { name: app.t('Undo') }).first()).toBeInViewport({ ratio: 1 });
      await shot(app, `261${tag}`);
      await app.page.getByRole('button', { name: app.t('Undo') }).first().click();
      await expect(app.page.getByRole('tab', { name: 'Trio' }).first()).toBeVisible();
      await app.page.getByRole('button', { name: app.t('Edit the stage plot') }).first().click();
      await app.page.getByRole('button', { name: app.t('+ NEW LAYOUT') }).first().click();
      await expect(app.page.getByLabel(app.t('Layout name')).first()).toHaveValue('Trio 2');
      await expect(app.page.getByLabel(app.t('Layout name')).first()).toBeInViewport({ ratio: 1 });
      await shot(app, `314${tag}`);
    });
  }

  test('@smoke 258 on every device', async ({ app }) => {
    await app.open();
    await openEvent(app, SEED.gigToday);
    await openRiderStage(app);
    await app.button('CREATE RIDER').first().click();
    await app.settle();
    const share = app.page.getByRole('button', { name: app.t('SHARE LINK WITH THE VENUE') }).or(app.page.getByRole('button', { name: app.t('SHARE'), exact: true })).first();
    await stubShare(app);
    await share.click();
    await expect(app.page.getByText(new RegExp(`^${app.t('Stage saved.')}`)).first()).toBeVisible();
    await shot(app, '258');
  });
});
