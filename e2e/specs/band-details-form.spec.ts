import { test, expect } from '../fixtures';
import { openHub } from '../support/hub';

/**
 * Band details (Account hub › the band's card › Edit), as the owner saw them
 * on 12-06: the colors sat in a 4 × 2 block on the left with half of the
 * pane empty, and the logo's line was cut ("Band card, switch…") where the
 * pane is narrow. On every device: the logo's line is read whole, and the
 * colors fill their rows from edge to edge, eight on a row, or two rows of
 * four where eight dots would touch. A color is a 44 px tall tap, 34 px wide
 * at least (a calendar day is 32).
 */
test('@smoke Band details: the logo line is whole and the colors fill their rows', async ({ app }) => {
  await openHub(app);
  await app.page
    .getByRole('region', { name: app.t('Current band') })
    .getByRole('button', { name: app.t('Edit band details'), exact: true })
    .click();
  const group = app.page.getByRole('radiogroup', { name: app.t('Calendar color') });
  await group.scrollIntoViewIfNeeded();
  await expect(group).toBeVisible();
  // Fonts in: a measure before them would be of the fallback face.
  await app.page.evaluate(() => document.fonts.ready);

  const colors = () =>
    group.evaluate((g) => {
      const box = g.getBoundingClientRect();
      const dots = [...g.querySelectorAll<HTMLElement>('[data-band-swatch]')].map((d) => d.getBoundingClientRect());
      const rows = new Map<number, DOMRect[]>();
      for (const d of dots) rows.set(Math.round(d.top), [...(rows.get(Math.round(d.top)) ?? []), d]);
      const lines = [...rows.values()];
      const near = (a: number, b: number) => Math.abs(a - b) <= 1.5;
      return {
        perRow: lines.map((l) => l.length),
        // Each row starts and ends on the group's edges.
        edgeToEdge: lines.every((l) => near(l[0].left, box.left) && near(l[l.length - 1].right, box.right)),
        // Neighbours never touch.
        apart: lines.every((l) => l.every((d, i) => i === 0 || d.left - l[i - 1].right >= 6)),
        smallTargets: [...g.querySelectorAll<HTMLElement>('[role="radio"]')].filter((r) => {
          const b = r.getBoundingClientRect();
          return b.width < 33.5 || b.height < 43.5;
        }).length,
        offScreen: dots.filter((d) => d.left < -1 || d.right > window.innerWidth + 1).length,
      };
    });
  await expect
    .poll(async () => {
      const c = await colors();
      return { ...c, perRow: c.perRow.join('+') };
    })
    .toEqual({ perRow: expect.stringMatching(/^(8|4\+4)$/), edgeToEdge: true, apart: true, smallTargets: 0, offScreen: 0 });

  // The logo's line: all of it, never cut with an ellipsis.
  const line = app.page.getByText(app.t('Band card, switcher & quote PDFs'), { exact: true }).filter({ visible: true }).first();
  await expect(line).toBeVisible();
  expect(await line.evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && getComputedStyle(el).textOverflow !== 'ellipsis')).toBe(true);
  const title = app.page.getByText(app.t('Band logo'), { exact: true }).filter({ visible: true }).first();
  expect(await title.evaluate((el) => el.getClientRects().length)).toBe(1);

  await app.check('Account hub, band details open');
});
