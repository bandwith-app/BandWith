import { test, expect, type App } from '../fixtures';
import { openEvent, openCreate, eventDetail, sheetTitled, escapeRe, SEED } from '../support/flows';
import { EVENT_IDS, openEditor, saveSheet, sectionEdit } from '../support/event';
import { openHubPage } from '../support/hub';

/**
 * Tasks and to-do lists (12-20, piece H1):
 * 235 every task can be given to one or more members ("Who does it?"); the
 *     gig's Tasks list says who; the person sees it and ticks it done.
 * 236 New rehearsal: a task typed but not "Add"-ed is saved with it.
 * 238 Settings > To-do lists: a task is corrected where it is and moved.
 * 239 a to-do list's "Required" stays on the gig, at the top until done.
 * 240 a default list says so, explains itself, admins get "Edit a copy".
 * Demo band (New York): Leo M. (me), Marta C., Jonah R., Lena P., Sam O.
 */
const ME = '10000001-0000-4000-8000-000000000001';
const MARTA = '10000002-0000-4000-8000-000000000002';
const JONAH = '10000003-0000-4000-8000-000000000003';
const T_PA = '10000ee1-0000-4000-8000-000000000001';
const T_SOUNDCHECK = '10000ee1-0000-4000-8000-000000000002';
const T_TRUCK = '10000ee1-0000-4000-8000-000000000003';

/** The after screen on this device, for the review of the case. */
async function shot(app: App, name: string) {
  await app.settle();
  await app.page.screenshot({ path: `e2e/.results/shots/${name}-${test.info().project.name}.png` });
}

type Row = Record<string, unknown>;
const task = (id: string, title: string, extra: Row = {}, minutesAgo = 60): Row => {
  const at = new Date(Date.now() - minutesAgo * 60_000).toISOString();
  return {
    id, event_id: EVENT_IDS.rooftop, title, description: null, task_type: 'prepare', assigned_to: null, assignee_ids: [], required: false,
    status: 'pending', is_completed: false, due_date: null, created_by: ME, created_at: at, updated_at: at, ...extra,
  };
};
const rooftopTasks = async (app: App) => (await app.readDb()).rehearsal_tasks.filter((r) => r.event_id === EVENT_IDS.rooftop);
const taskRow = (app: App, title: string) => eventDetail(app).getByRole('checkbox', { name: new RegExp(title) });

test('235: a task is given to Jonah, a new one to Marta and me; the Tasks list says who @smoke', async ({ app }) => {
  await app.editDb((db) => {
    db.rehearsal_tasks.push(task(T_PA, 'Bring the PA'));
  });
  await openEvent(app, SEED.gigToday);
  const sheet = await openEditor(app, sectionEdit(app, 'TASKS'), 'Tasks');
  await sheet.getByRole('button', { name: /^Who does Bring the PA\?/ }).click();
  await sheet.getByRole('group', { name: app.t('Who does {task}?', { task: 'Bring the PA' }) }).getByRole('button', { name: 'Jonah R.', exact: true }).click();
  await sheet.getByLabel(app.t('New task'), { exact: true }).fill('Print setlists');
  await sheet.getByRole('button', { name: /^Who does the new task\?/ }).click();
  const forNew = sheet.getByRole('group', { name: app.t('Who does the new task?') });
  await forNew.getByRole('button', { name: 'Marta C.', exact: true }).click();
  await forNew.getByRole('button', { name: 'Leo M.', exact: true }).click();
  await app.check('tasks sheet: who does it');
  await shot(app, '235-sheet');
  await saveSheet(app, sheet);

  const rows = await rooftopTasks(app);
  expect(rows.find((r) => r.title === 'Bring the PA')).toMatchObject({ assignee_ids: [JONAH], assigned_to: JONAH });
  expect(rows.find((r) => r.title === 'Print setlists')).toMatchObject({ assignee_ids: [MARTA, ME], assigned_to: MARTA });
  await expect(taskRow(app, 'Bring the PA')).toContainText('Jonah R.');
  await expect(taskRow(app, 'Print setlists')).toContainText(`Marta C., ${app.t('You')}`);
  await taskRow(app, 'Print setlists').scrollIntoViewIfNeeded();
  await shot(app, '235-tasks');
});

test('235: a member given a task sees it on the gig and ticks it done @smoke', async ({ app }) => {
  await app.editDb((db) => {
    db.rehearsal_tasks.push(task(T_PA, 'Bring the PA', { assignee_ids: [ME], assigned_to: ME }));
  });
  await app.setRole('member');
  await openEvent(app, SEED.gigToday);
  const row = taskRow(app, 'Bring the PA');
  await row.scrollIntoViewIfNeeded();
  await expect(row).toContainText(app.t('You'));
  await row.click();
  await expect(row).toHaveAttribute('aria-checked', 'true');
  await expect.poll(async () => (await rooftopTasks(app)).find((r) => r.id === T_PA)?.is_completed).toBe(true);
  await shot(app, '235-member');
});

test('236: New rehearsal saves the task typed but not added @smoke', async ({ app }) => {
  await openCreate(app, 'New rehearsal');
  const next = app.button('Next', { exact: true }).last();
  const phoneSteps = await next.isVisible();
  if (phoneSteps) {
    await next.click();
    await app.settle();
  }
  await app.button('Not booked yet', { exact: true }).first().click();
  if (phoneSteps) {
    await app.button('Next', { exact: true }).last().click();
    await app.settle();
    await app.button('Next', { exact: true }).last().click();
    await app.settle();
    await app.page.getByRole('button', { name: new RegExp(`^${app.t('Prep tasks')}`) }).first().click();
  }
  const field = app.page.getByLabel(app.t('New task'), { exact: true }).filter({ visible: true }).first();
  await field.fill('Bring the new mics');
  await field.scrollIntoViewIfNeeded();
  await shot(app, '236-typed');
  await app.button(phoneSteps ? 'Create rehearsal' : 'Schedule rehearsal', { exact: true }).last().click();
  await expect
    .poll(async () => (await app.readDb()).rehearsal_tasks.filter((r) => r.title === 'Bring the new mics').length)
    .toBe(1);
  await shot(app, '236-created');
});

test('238: a to-do list task is corrected where it is and moved @smoke', async ({ app }) => {
  await openHubPage(app, 'To-do lists');
  await app.page.getByRole('button', { name: app.t('Actions for {name}', { name: 'Corporate event prep' }) }).click();
  await app.page.getByRole('menuitem', { name: app.t('Edit') }).click();
  await app.settle();
  const first = app.page.getByRole('textbox', { name: app.t('Task {number}', { number: 1 }), exact: true });
  await expect(first).toHaveValue('Collect invoice details');
  await first.fill('Collect the invoice details');
  const grip = app.page.getByRole('button', { name: app.t('Reorder {title}', { title: 'Confirm dress code' }) });
  await grip.focus();
  await app.page.keyboard.press('ArrowUp');
  await app.page.keyboard.press('ArrowUp');
  await app.check('to-do list editor: corrected and moved');
  await shot(app, '238-editor');
  await app.page.getByRole('button', { name: new RegExp(app.t('Save changes')) }).click();
  await app.settle();
  const saved = (await app.readDb()).task_templates.find((r) => r.name === 'Corporate event prep');
  expect((saved?.tasks as { title: string }[]).map((x) => x.title)).toEqual([
    'Confirm dress code',
    'Collect the invoice details',
    'AV check with the venue',
  ]);
});

test('239: Required stays on the gig, at the top until done @smoke', async ({ app }) => {
  await app.editDb((db) => {
    db.rehearsal_tasks.push(task(T_SOUNDCHECK, 'Soundcheck', { assignee_ids: [MARTA], assigned_to: MARTA }, 120));
    db.rehearsal_tasks.push(task(T_TRUCK, 'Pack the truck', { assignee_ids: [JONAH], assigned_to: JONAH, required: true }, 60));
  });
  await openEvent(app, SEED.gigToday);
  const truck = taskRow(app, 'Pack the truck');
  await truck.scrollIntoViewIfNeeded();
  await expect(truck).toContainText(`${app.t('Required')} · Jonah R.`);
  await expect(taskRow(app, 'Soundcheck')).toContainText('Marta C.');
  const [a, b] = [await truck.boundingBox(), await taskRow(app, 'Soundcheck').boundingBox()];
  expect(a!.y).toBeLessThan(b!.y);
  await shot(app, '239-tasks');
});

test('239: “Use this list” on the wedding keeps Required @smoke', async ({ app }) => {
  await openHubPage(app, 'To-do lists');
  await app.page.getByRole('heading', { name: 'Before every rehearsal', exact: true }).click();
  await sheetTitled(app, 'Before every rehearsal').getByRole('button', { name: app.t('Use this list') }).click();
  const use = app.page.getByRole('dialog').filter({ hasText: app.t('Start new, with these tasks') }).last();
  await use.getByRole('button', { name: new RegExp(escapeRe(app.t('An existing gig, rehearsal or quote'))) }).click();
  const addTo = app.page.getByRole('dialog').filter({ hasText: app.t('Add to…') }).last();
  await addTo.getByRole('button', { name: new RegExp(escapeRe(SEED.wedding)) }).first().click();
  await expect
    .poll(async () => (await app.readDb()).rehearsal_tasks.filter((r) => r.event_id === EVENT_IDS.wedding && r.required === true).map((r) => r.title).sort())
    .toEqual(['Book the room', 'Share charts']);
  const plain = (await app.readDb()).rehearsal_tasks.find((r) => r.event_id === EVENT_IDS.wedding && r.title === 'Update click tracks');
  expect(plain?.required).toBe(false);
  await shot(app, '239-use-list');
});

test('240: a default list says so and admins can Edit a copy @smoke', async ({ app }) => {
  await openHubPage(app, 'To-do lists');
  await expect(app.page.getByText(app.t('Default list'), { exact: true }).first()).toBeVisible();
  await app.page.getByRole('heading', { name: 'Wedding day checklist', exact: true }).click();
  const sheet = sheetTitled(app, 'Wedding day checklist');
  await expect(sheet.getByText(app.t('Admins add lists to gigs. Default lists can’t be deleted.'))).toBeVisible();
  await app.check('default list: explained');
  await shot(app, '240-admin');
  await sheet.getByRole('button', { name: app.t('Edit a copy'), exact: true }).click();
  await expect(app.page.getByRole('textbox', { name: app.t('List name') })).toHaveValue(app.t('{name} (Copy)', { name: 'Wedding day checklist' }));
  await shot(app, '240-copy');
});

test('240: a member reads why there is nothing to press @smoke', async ({ app }) => {
  await app.setRole('member');
  await openHubPage(app, 'To-do lists');
  await app.page.getByRole('heading', { name: 'Wedding day checklist', exact: true }).click();
  const sheet = sheetTitled(app, 'Wedding day checklist');
  await expect(sheet.getByText(app.t('Admins add lists to gigs. Default lists can’t be deleted.'))).toBeVisible();
  await expect(sheet.getByRole('button', { name: app.t('Edit a copy') })).toHaveCount(0);
  await shot(app, '240-member');
});
