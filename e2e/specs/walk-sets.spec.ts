import path from 'node:path';
import { test, expect, type App } from '../fixtures';
import { openSetlist } from '../support/practice';
import { textZoom } from '../support/textZoom';

/** The leader's walk of Dec 30, sets and songs: long set names, large text, short and folded screens. */
if (process.env.E2E_DARK) test.use({ colorScheme: 'dark' });

async function shot(app: App, name: string) {
  await app.settle();
  const info = test.info();
  await app.page.screenshot({ path: path.join(process.env.E2E_SHOTS || path.join(info.project.outputDir, 'shots'), `${name}-${info.project.name}.png`) });
}

const LONG = 'Warm-up and first slow dances for guests'; // 40, the longest a set's name can be
const dialog = (app: App) => app.page.getByRole('dialog').filter({ visible: true }).last();

async function edit(app: App) {
  const panel = await openSetlist(app, 'Rooftop set');
  await panel.getByRole('button', { name: app.t('Edit'), exact: true }).first().click();
  await app.settle();
  return panel;
}

async function nameFirstSet(app: App) {
  const set = app.t('Set {n}', { n: 1 });
  await app.page.getByRole('button', { name: app.t('{set} options', { set }), exact: true }).click();
  await app.settle();
  await dialog(app).getByRole('button', { name: new RegExp(`^${app.t('Name this set')}`) }).click();
  await app.settle();
  const field = app.page.getByRole('textbox', { name: app.t('Set name') });
  // The cursor is in it (walk A8): typing goes there with no click first.
  await expect(field).toBeFocused();
  await app.page.keyboard.type(LONG);
  await dialog(app).getByRole('button', { name: app.t('Save'), exact: true }).click();
  await app.settle();
}

/** The long name’s head: the count and minutes whole, the menu on screen, the name two lines at most (at the largest text, as many as it takes: nothing is cut there). */
async function headWhole(app: App, maxLines = 2) {
  const head = app.page.getByRole('heading', { name: LONG }).filter({ visible: true }).first();
  await expect(head).toBeVisible();
  const found = await head.evaluate((h3) => {
    const bar = h3.closest('section')!.firstElementChild as HTMLElement;
    const count = h3.nextElementSibling as HTMLElement;
    const menu = bar.querySelector('button')?.getBoundingClientRect();
    const right = bar.getBoundingClientRect().right;
    return {
      count: count.scrollWidth <= count.clientWidth + 1 && count.getBoundingClientRect().right <= right + 1,
      menu: !menu || (menu.right <= right + 1 && menu.right <= window.innerWidth),
      lines: Math.round(h3.getBoundingClientRect().height / parseFloat(getComputedStyle(h3).lineHeight)),
    };
  });
  expect(found).toMatchObject({ count: true, menu: true });
  expect(found.lines).toBeLessThanOrEqual(maxLines);
}

test('@smoke @desktop a 40-character set name leaves the count, the minutes and the menu (A1, A8)', async ({ app }) => {
  await edit(app);
  await nameFirstSet(app);
  await headWhole(app);
  await shot(app, 'long-name-edit');
});

test('at the largest text: the long name, and the row tools are 44 px (A1, A10)', async ({ app }) => {
  test.skip(!test.info().project.name.startsWith('phone'), 'the phone’s text size');
  await textZoom(app.page, 2);
  await app.page.reload();
  await app.settle();
  await edit(app);
  await nameFirstSet(app);
  await headWhole(app, 4);
  const tools = app.page.locator('[data-setlist-song]').first().getByRole('button', { name: new RegExp(`^(${app.t('Remove song')}|${app.t('Reorder {title}', { title: '.+' })}|${app.t('Move {title} to another set', { title: '.+' })})$`) });
  await expect(tools).toHaveCount(3);
  for (const tool of await tools.all()) {
    const box = (await tool.boundingBox())!;
    expect(Math.round(box.width)).toBeGreaterThanOrEqual(44);
    expect(Math.round(box.height)).toBeGreaterThanOrEqual(44);
    expect((await tool.locator('svg').first().boundingBox())!.width).toBeGreaterThanOrEqual(20);
  }
  await tools.first().scrollIntoViewIfNeeded();
  await shot(app, 'long-name-large');
});

test('the reorder handle takes a 44 px touch (A10)', async ({ app }) => {
  await edit(app);
  const grip = app.page.getByRole('button', { name: new RegExp(`^${app.t('Reorder {title}', { title: '.+' })}$`) }).first();
  await grip.scrollIntoViewIfNeeded();
  const box = (await grip.boundingBox())!;
  for (const dx of [-21, 21]) {
    const hit = await grip.evaluate((el, [x, y]) => el.contains(document.elementFromPoint(x, y)), [box.x + box.width / 2 + dx, box.y + box.height / 2]);
    expect(hit, `${dx} px from its middle`).toBe(true);
  }
});

/** Song rows seen whole and reachable, without scrolling. */
const rowsInSight = (app: App) =>
  app.page.locator('[data-setlist-song]').evaluateAll((rows) =>
    rows.filter((row) => {
      const r = row.getBoundingClientRect();
      return r.height > 0 && [r.top + 2, r.bottom - 2].every((y) => row.contains(document.elementFromPoint(r.left + r.width / 3, y)));
    }).length,
  );

test('@smoke editing a setlist on a folded Duo: the list has the room (A7)', async ({ app }) => {
  const project = test.info().project.name;
  test.skip(!['duo-laptop', 'duo-closed-landscape'].includes(project), 'the two poses of the walk');
  await edit(app);
  await shot(app, 'setlist-edit');
  expect(await rowsInSight(app)).toBeGreaterThanOrEqual(project === 'duo-laptop' ? 4 : 3);
});

test('@smoke New song on the closed Duo sideways: Save stays in the header (A11)', async ({ app }) => {
  test.skip(test.info().project.name !== 'duo-closed-landscape', 'the pose of the walk');
  await app.tab('Create');
  await app.page.getByRole('button', { name: new RegExp(`^${app.t('New song')}`) }).filter({ visible: true }).last().click();
  await app.settle();
  const head = app.page.locator('[data-editor-head]');
  const save = head.getByRole('button', { name: app.t('Save'), exact: true });
  const name = head.getByRole('heading', { level: 1 });
  for (const tab of ['Details', 'Lyrics & chords']) {
    await app.page.getByRole('tab', { name: app.t(tab), exact: true }).click();
    await app.settle();
    const [s, n] = [(await save.boundingBox())!, (await name.boundingBox())!];
    expect(s.y, `${tab}: Save beside the name`).toBeLessThan(n.y + n.height);
    expect((await head.boundingBox())!.height, `${tab}: one row of head`).toBeLessThan(90);
  }
  await shot(app, 'new-song-head');
});
