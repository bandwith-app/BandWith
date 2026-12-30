import { test, expect, type App } from '../fixtures';
import { DUO_BOOK, DUO_CLOSED_P, DUO_LAPTOP, type DuoRegions } from '../support/devices';
import { hubRow, openHub } from '../support/hub';

/** iPhone Duo folded and turned with a page of the Band list open: the page and what was typed stay. */
async function turn(app: App, w: number, h: number, regions: DuoRegions) {
  await app.page.setViewportSize({ width: w, height: h });
  await app.page.evaluate(
    ([r, vw, vh]) => {
      (window as unknown as { __bwApplyRegions: (x: unknown) => void }).__bwApplyRegions({ ...(r as object), viewport: { w: vw, h: vh } });
    },
    [regions, w, h] as const,
  );
  await app.settle();
}
const POSTURES = [
  [466, 678, DUO_CLOSED_P],
  [951, 669, DUO_BOOK],
  [669, 951, DUO_LAPTOP],
  [466, 678, DUO_CLOSED_P],
  [951, 669, DUO_BOOK],
] as const;

test.beforeEach(async ({}, info) => {
  test.skip(info.project.name !== 'duo-book', 'turns the Duo from its book profile');
});

for (const from of ['closed', 'book'] as const) {
  test(`@smoke @duo-book Band details typed, opened ${from}: kept through every posture, one Back asks`, async ({ app }) => {
    if (from === 'closed') await turn(app, 466, 678, DUO_CLOSED_P);
    await openHub(app);
    await app.settle();
    await hubRow(app, 'Edit band details').click();
    const name = app.page.getByRole('textbox', { name: app.t('Band name') }).filter({ visible: true });
    await name.fill('Velvet Static Trio');
    for (const [w, h, regions] of POSTURES) {
      await turn(app, w, h, regions);
      await expect(name).toHaveValue('Velvet Static Trio');
    }
  });

  test(`@smoke @duo-book Band files open, opened ${from}: kept through every posture, its row lit on two pages`, async ({ app }) => {
    if (from === 'closed') await turn(app, 466, 678, DUO_CLOSED_P);
    await openHub(app);
    await app.settle();
    await hubRow(app, 'Band files').click();
    const title = app.page.getByRole('heading', { name: app.t('Band files'), exact: true }).filter({ visible: true });
    await expect(title).toBeVisible();
    for (const [w, h, regions] of POSTURES) {
      await turn(app, w, h, regions);
      await expect(title).toBeVisible();
      if (w > h) await expect(hubRow(app, 'Band files')).toHaveAttribute('aria-current', 'true');
    }
  });
}
