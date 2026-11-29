import { test, expect, type App } from '../fixtures';
import { openEvent, eventDetail, SEED } from '../support/flows';

/**
 * Release checklist P7 + P8 (emulator pass 11-23, plan live-v2 A6): nothing
 * the user taps may sit under the iPhone Duo's clock / camera block.
 *
 * P7: Laptop pose, a gig or quote: the hero's top bar ran under the clock,
 *     so its Help button was hidden behind it.
 * P8: closed Duo, Calendar: the type filters (All, Gigs, Rehearsals, Quotes,
 *     Drafts) ran into the block, Drafts cut off beside the clock. The
 *     simulator reports that block 84 × 174 pt, taller than the profile's.
 */

type Box = { x: number; y: number; w: number; h: number };

async function statusBlock(app: App): Promise<Box | null> {
  return app.page.evaluate(
    () => (window as unknown as { __bwRegions?: { status?: Box | null } }).__bwRegions?.status ?? null,
  );
}

const overlap = (r: { left: number; top: number; right: number; bottom: number }, s: Box) =>
  Math.min(r.right, s.x + s.w) - Math.max(r.left, s.x) > 1 && Math.min(r.bottom, s.y + s.h) - Math.max(r.top, s.y) > 1;

test.describe('@smoke nothing to tap under the clock block', () => {
  for (const title of [SEED.gigToday, SEED.tentativeGig]) {
    test(`Laptop pose: the top bar of "${title}" clears the clock (P7)`, async ({ app }) => {
      test.skip(test.info().project.name !== 'duo-laptop', 'Laptop pose only');
      await openEvent(app, title);
      const help = eventDetail(app).getByRole('button', { name: app.t('Help for this screen') }).first();
      await expect(help).toBeVisible();
      const s = await statusBlock(app);
      expect(s, 'the Laptop profile reports a clock block').not.toBeNull();
      const r = await help.evaluate((el) => el.getBoundingClientRect().toJSON());
      expect(overlap(r, s!), `Help at x ${Math.round(r.left)}..${Math.round(r.right)}, y ${Math.round(r.top)}..${Math.round(r.bottom)}`).toBe(false);
      // And it is the button that gets the tap there, nothing on top of it.
      const onTop = await help.evaluate((el) => {
        const b = el.getBoundingClientRect();
        const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        return !!hit && (hit === el || el.contains(hit));
      });
      expect(onTop).toBe(true);
      await app.check(`Laptop ${title}, Help clear of the clock`);
    });
  }

  test('closed Duo: every Calendar filter is whole and beside the clock, not under it (P8)', async ({ app }) => {
    test.skip(test.info().project.name !== 'duo-closed', 'closed Duo only');
    // The block as the closed Duo simulator reports it (iOS 27.2).
    await app.page.evaluate(() => {
      const w = window as unknown as { __bwApplyRegions: (r: unknown) => void; __bwRegions: object };
      w.__bwApplyRegions({ ...w.__bwRegions, status: { x: 382, y: 0, w: 84, h: 174, edge: 'right' }, viewport: { w: window.innerWidth, h: window.innerHeight } });
    });
    await app.settle();
    await app.tab('Calendar');
    const group = app.page.getByRole('group', { name: app.t('Filter by type') }).filter({ visible: true }).first();
    await expect(group).toBeVisible();
    const s = (await statusBlock(app))!;
    const chips = await group.evaluate((g) => {
      const box = g.getBoundingClientRect();
      return Array.from(g.querySelectorAll('button')).map((b) => {
        const r = b.getBoundingClientRect();
        return { name: (b.textContent || '').trim(), left: r.left, top: r.top, right: r.right, bottom: r.bottom, clipped: r.left < box.left - 1 || r.right > box.right + 1 };
      });
    });
    expect(chips.length, 'admin filters: All, Gigs, Rehearsals, Quotes, Drafts').toBe(5);
    for (const c of chips) {
      expect(c.clipped, `${c.name} cut off by the row`).toBe(false);
      expect(overlap(c, s), `${c.name} under the clock block (x ${Math.round(c.left)}..${Math.round(c.right)}, y ${Math.round(c.top)}..${Math.round(c.bottom)})`).toBe(false);
    }
    await app.check('closed Duo Calendar filters clear of the clock');
  });
});
