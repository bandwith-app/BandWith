import { test, expect, type App } from '../fixtures';
import { SEED } from '../support/flows';

/**
 * Owner, 30 Nov: on Home every event showed in lime, while the calendar, the
 * event page and the rehearsal screens give each type its own colour. Part U
 * keeps lime for the one primary action and "your turn": an event keeps its
 * type's accent on Home too (as P6 did for the chat list). Light and dark
 * theme, every device profile (Duo Laptop pose: the Band desk poster).
 */

/** A CSS custom property resolved to the rgb() the browser paints. */
const token = (app: App, name: string) =>
  app.page.evaluate((v) => {
    const probe = document.createElement('div');
    probe.style.backgroundColor = `var(${v})`;
    document.body.appendChild(probe);
    const c = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return c;
  }, name);

const paint = (app: App, testId: string) =>
  app.page
    .getByTestId(testId)
    .filter({ visible: true })
    .first()
    .evaluate((el) => ({ bg: getComputedStyle(el).backgroundColor, fg: getComputedStyle(el).color }));

const laptop = () => test.info().project.name === 'duo-laptop';

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Home event colours, ${scheme} theme`, () => {
    test.beforeEach(async ({ app }) => {
      await app.page.emulateMedia({ colorScheme: scheme });
      await app.page.reload();
      await expect(app.page.locator('html')).toHaveClass(scheme === 'dark' ? /(^|\s)dark(\s|$)/ : /^(?!.*\bdark\b).*$/);
    });

    test(`@smoke a gig is lime, the rehearsal after it blue (${scheme})`, async ({ app }) => {
      if (laptop()) {
        // The Band desk poster covers Home in Laptop pose.
        const poster = app.page.getByLabel(`Next gig: ${SEED.gigToday}`, { exact: true }).filter({ visible: true }).first();
        await expect(poster).toBeVisible();
        expect(await poster.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(await token(app, '--accent-gig'));
        await app.check(`Band desk, gig colour (${scheme})`);
        return;
      }
      await expect(app.page.getByTestId('next-up').filter({ visible: true }).first()).toHaveAttribute('data-kind', 'gig');
      expect((await paint(app, 'next-up')).bg).toBe(await token(app, '--accent-gig'));
      const row = app.page.getByTestId('coming-up').filter({ visible: true }).first().locator('li', { hasText: SEED.rehearsalTomorrow });
      const bar = row.locator('[data-kind]').first();
      await expect(bar).toHaveAttribute('data-kind', 'rehearsal');
      expect(await bar.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(await token(app, '--accent-rehearsal'));
      // A solo gig (no band) is personal pink, as in the calendar.
      const solo = app.page.getByTestId('coming-up').filter({ visible: true }).first().locator('li', { hasText: SEED.personal }).locator('[data-kind]').first();
      await expect(solo).toHaveAttribute('data-kind', 'personal');
      expect(await solo.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(await token(app, '--accent-personal'));
      await app.check(`Home, gig next (${scheme})`);
    });

    test(`@smoke a rehearsal next up is blue with its own ink, not lime (${scheme})`, async ({ app }) => {
      test.skip(laptop(), 'Laptop pose shows the Band desk, whose poster is the next confirmed gig');
      // Today's gig called off: tomorrow's rehearsal is next up.
      await app.editDb((db) => {
        const gig = db.events.find((e) => e.title === SEED.gigToday)!;
        gig.status = 'cancelled';
      });
      const card = app.page.getByTestId('next-up').filter({ visible: true }).first();
      await expect(card).toHaveAttribute('data-kind', 'rehearsal');
      await expect(card).toContainText(SEED.rehearsalTomorrow);
      const { bg, fg } = await paint(app, 'next-up');
      expect(bg).toBe(await token(app, '--accent-rehearsal'));
      expect(bg).not.toBe(await token(app, '--accent'));
      expect(fg).toBe(await token(app, '--accent-rehearsal-fg'));
      // The ghost action keeps a visible outline in the card's ink (it lost it once: Tailwind
      // read a bare color-mix() border as a width).
      const directions = card.getByRole('button', { name: app.t('Directions'), exact: true });
      const border = await directions.evaluate((el) => {
        const s = getComputedStyle(el);
        return { width: s.borderTopWidth, color: s.borderTopColor };
      });
      // 1.5 px in CSS; the browser snaps it to device pixels (1px at DPR 2, 1.33px at DPR 3).
      expect(parseFloat(border.width)).toBeGreaterThanOrEqual(1);
      expect(border.color).not.toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
      await app.check(`Home, rehearsal next (${scheme})`);
    });
  });
}
