import { test, expect, type App } from '../fixtures';
import { openEvent, openCreate, back, eventDetail, sheetTitled, escapeRe, SEED } from '../support/flows';
import { addTodo, EVENT_IDS, todoRow, todosOf } from '../support/event';
import { openHubPage } from '../support/hub';
import { focusedField, showKeyboard } from '../support/keyboard';
import { cutText, largeText } from '../support/largeText';

/**
 * To-dos and to-do lists (12-20, piece H1; the easy version of 1.0.37):
 * written in the gig's page, saved at once, who and when in chips.
 * 235 a to-do is given to one or more members; its row says who; the person
 *     sees it on Home and on the gig, and ticks it done.
 * 236 New rehearsal: a to-do typed but not added is saved with it.
 * 238 Settings > To-do lists: a list opens to be changed or used.
 * 239 a list's "Required" stays on the gig, at the top until done.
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
const taskRow = todoRow;
const whoAndWhen = (app: App, title: string) => todosOf(app).getByRole('group', { name: app.t('Who and when: {title}', { title }) });

test('235: a to-do in one line, who and when in two taps; the next one straight on @smoke', async ({ app }) => {
  await openEvent(app, SEED.wedding);
  await addTodo(app, 'Bring the PA');
  const field = todosOf(app).getByRole('textbox', { name: app.t('Add a to-do') });
  await expect(field).toBeFocused();
  // The field for the next one is in view, with nothing over it, also once who and when are picked.
  const inView = () => field.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return document.elementFromPoint(r.left + r.width / 2, r.bottom - 4) === el;
  });
  await expect.poll(inView).toBe(true);
  const first = whoAndWhen(app, 'Bring the PA');
  await first.getByRole('button', { name: 'Jonah R.', exact: true }).click();
  await first.getByRole('button', { name: app.t('The day before'), exact: true }).click();
  await expect(field).toBeFocused();
  // A phone on its side has room for the names or the field, not both: a tap there moves nothing.
  if ((app.page.viewportSize()?.height ?? 0) > 500) await expect.poll(inView).toBe(true);
  await app.check('to-dos: who and when');
  await shot(app, '235-who-when');
  await addTodo(app, 'Print setlists');
  const second = whoAndWhen(app, 'Print setlists');
  // Added with the field behind the page's head, or its bar (the page can move as rows come in): it comes back in view.
  for (const [title, edge] of [['Pack cables', 'start'], ['Charge batteries', 'end']] as const) {
    await field.evaluate((el, block) => {
      el.scrollIntoView({ block });
      el.closest('.bw-ed-scroll')?.scrollBy(0, block === 'start' ? -20 : 20);
    }, edge);
    await field.fill(title);
    await field.press('Enter');
    await expect(taskRow(app, title)).toBeVisible();
    await expect.poll(inView).toBe(true);
  }
  await todosOf(app).getByRole('button', { name: app.t('Who and when: {title}', { title: 'Print setlists' }) }).click();
  await second.getByRole('button', { name: 'Marta C.', exact: true }).click();
  await second.getByRole('button', { name: app.t('You'), exact: true }).click();
  await expect(taskRow(app, 'Bring the PA')).toContainText('Jonah R.');
  await expect(taskRow(app, 'Print setlists')).toContainText(`Marta C., ${app.t('You')}`);

  const rows = async () => (await app.readDb()).rehearsal_tasks.filter((r) => r.event_id === EVENT_IDS.wedding);
  await expect.poll(async () => (await rows()).find((r) => r.title === 'Print setlists')?.assignee_ids).toEqual([MARTA, ME]);
  const pa = (await rows()).find((r) => r.title === 'Bring the PA');
  const gig = (await app.readDb()).events.find((e) => e.id === EVENT_IDS.wedding);
  expect(pa).toMatchObject({ assignee_ids: [JONAH], assigned_to: JONAH, required: false });
  const dayBefore = new Date(`${String(gig?.event_date).slice(0, 10)}T12:00:00Z`);
  dayBefore.setUTCDate(dayBefore.getUTCDate() - 1);
  expect(pa?.due_date).toBe(dayBefore.toISOString().slice(0, 10));
});

test('235: a member given a to-do finds it on Home, opens the lit row and ticks it @smoke', async ({ app }) => {
  await app.editDb((db) => {
    db.rehearsal_tasks.push(task(T_PA, 'Bring the PA', { assignee_ids: [MARTA, ME], assigned_to: MARTA }));
  });
  await app.setRole('member');
  // In laptop posture Home is also behind the Band desk, hidden: by role only the one in front counts.
  const turn = app.page.getByRole('region', { name: new RegExp(`^${escapeRe(app.t('Your turn'))}`) }).first();
  const open = turn.getByRole('button', { name: new RegExp(`^${app.t('Open', { context: 'verb' })}: .*Bring the PA`) });
  const more = turn.getByRole('button', { name: new RegExp(app.t('{count} more', { count: 9 }).replace('9', '\\d+')) });
  await expect(turn).toBeVisible();
  // The rows come in as their lists are read: "n more" can come after the first ones.
  await expect.poll(async () => {
    if (!(await open.isVisible()) && (await more.isVisible())) await more.click();
    return open.isVisible();
  }).toBe(true);
  await open.scrollIntoViewIfNeeded();
  await shot(app, '235-home');
  await open.click();
  const row = taskRow(app, 'Bring the PA');
  await expect(row).toBeInViewport();
  await expect(row).toContainText(app.t('You'));
  // Nothing to change for a member: no field, no arrows.
  await expect(todosOf(app).getByRole('textbox')).toHaveCount(0);
  await expect(todosOf(app).getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Who and when: {title}', { title: '' }))}`) })).toHaveCount(0);
  await row.click();
  await expect(row).toHaveAttribute('aria-checked', 'true');
  await expect.poll(async () => (await rooftopTasks(app)).find((r) => r.id === T_PA)?.is_completed).toBe(true);
  await shot(app, '235-member');
  await back(app);
  await expect(turn.getByRole('button', { name: /Bring the PA/ })).toHaveCount(0);
});

test('to-dos with the keyboard alone: add, who, close, tick, remove, undo', async ({ app }) => {
  await openEvent(app, SEED.gigToday);
  const page = app.page;
  await addTodo(app, 'Bring the PA');
  const arrow = todosOf(app).getByRole('button', { name: app.t('Who and when: {title}', { title: 'Bring the PA' }) });
  await arrow.focus();
  await page.keyboard.press('Enter');
  const panel = whoAndWhen(app, 'Bring the PA');
  await panel.getByRole('button', { name: 'Jonah R.', exact: true }).focus();
  await page.keyboard.press('Space');
  await expect(taskRow(app, 'Bring the PA')).toContainText('Jonah R.');
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(arrow).toBeFocused();
  await taskRow(app, 'Bring the PA').focus();
  await page.keyboard.press('Space');
  await expect(taskRow(app, 'Bring the PA')).toHaveAttribute('aria-checked', 'true');
  await arrow.focus();
  await page.keyboard.press('Enter');
  await panel.getByRole('button', { name: app.t('Remove {title}', { title: 'Bring the PA' }) }).focus();
  await page.keyboard.press('Enter');
  await expect(taskRow(app, 'Bring the PA')).toHaveCount(0);
  await page.getByRole('button', { name: app.t('Undo') }).filter({ visible: true }).last().focus();
  await page.keyboard.press('Enter');
  await expect(taskRow(app, 'Bring the PA')).toBeVisible();
});

test('to-dos with no signal wait on the page and are sent after; a refused one stays, with Try again @smoke', async ({ app }) => {
  await openEvent(app, SEED.gigToday);
  await app.page.evaluate(() => {
    (window as unknown as { __bwDemoWrites?: Record<string, string> }).__bwDemoWrites = { rehearsal_tasks: 'fail' };
  });
  await addTodo(app, 'Bring the PA');
  const again = todosOf(app).getByRole('button', { name: app.t('Try again: {title}', { title: 'Bring the PA' }) });
  await expect(again).toBeVisible();
  await app.check('to-dos: not saved');
  await shot(app, 'todos-refused');
  await app.page.evaluate(() => {
    (window as unknown as { __bwDemoWrites?: Record<string, string> }).__bwDemoWrites = undefined;
  });
  await again.click();
  await expect(again).toHaveCount(0);
  await expect.poll(async () => (await rooftopTasks(app)).filter((r) => r.title === 'Bring the PA').length).toBe(1);
});

test('to-dos offline: added, given and ticked with no error, the field in view; sent when back online @smoke', async ({ app }) => {
  await app.editDb((db) => {
    db.rehearsal_tasks.push(task(T_PA, 'Bring the PA'));
  });
  await openEvent(app, SEED.gigToday);
  await expect(taskRow(app, 'Bring the PA')).toBeVisible();
  await app.page.context().setOffline(true);
  await addTodo(app, 'Rent the van');
  await expect(taskRow(app, 'Rent the van')).toContainText(app.t('Waiting for connection'));
  await expect(eventDetail(app).getByText(new RegExp(escapeRe(app.t('Could not load the to-dos.').replace(/\.$/, ''))))).toHaveCount(0);
  const field = todosOf(app).getByRole('textbox', { name: app.t('Add a to-do') });
  await expect(field).toBeFocused();
  await expect.poll(() => field.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return document.elementFromPoint(r.left + r.width / 2, r.bottom - 4) === el;
  })).toBe(true);
  await shot(app, 'todos-offline');
  await taskRow(app, 'Bring the PA').click();
  await expect(taskRow(app, 'Bring the PA')).toHaveAttribute('aria-checked', 'true');
  // Not even for a moment, while the list is read again.
  const error = app.t('Could not load the to-dos.').replace(/\.$/, '');
  await app.page.evaluate((words) => {
    const w = window as unknown as { errorSeen?: boolean };
    new MutationObserver(() => { if (document.body.textContent?.includes(words)) w.errorSeen = true; }).observe(document.body, { childList: true, subtree: true });
  }, error);
  await app.page.context().setOffline(false);
  await expect.poll(async () => (await rooftopTasks(app)).map((r) => [r.title, r.is_completed]).sort()).toEqual([['Bring the PA', true], ['Rent the van', false]]);
  await expect(taskRow(app, 'Rent the van')).not.toContainText(app.t('Waiting for connection'));
  expect(await app.page.evaluate(() => (window as unknown as { errorSeen?: boolean }).errorSeen ?? false)).toBe(false);
});

test('to-dos: with the phone\'s text at 200% every word is whole @smoke', async ({ app }) => {
  const long = 'Bühnenanschlussverlängerungskabel und Ersatzsicherungen mitbringen';
  await app.editDb((db) => {
    db.rehearsal_tasks.push(task(T_PA, long, { assignee_ids: [ME, MARTA, JONAH], assigned_to: ME, required: true }));
  });
  await openEvent(app, SEED.gigToday);
  await largeText(app);
  expect.soft(await cutText(todosOf(app)), 'the list').toEqual([]);
  await todosOf(app).getByRole('button', { name: app.t('Who and when: {title}', { title: long }) }).click();
  await app.settle();
  expect.soft(await cutText(todosOf(app)), 'a row open').toEqual([]);
  await todosOf(app).evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await shot(app, 'todos-large-text');
  await addTodo(app, 'Rent the van');
  await app.settle();
  expect.soft(await cutText(todosOf(app)), 'one just added').toEqual([]);
  await shot(app, 'todos-large-text-added');
  await app.check('to-dos at 200%');
});

test('to-dos: nothing written yet, with the phone\'s text at 200% every word is whole @smoke', async ({ app }) => {
  await openEvent(app, SEED.gigToday);
  await largeText(app);
  expect(await cutText(todosOf(app))).toEqual([]);
  await todosOf(app).evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await shot(app, 'todos-large-text-empty');
});

test('to-do lists: with the phone\'s text at 200% every word is whole @smoke', async ({ app }) => {
  await openHubPage(app, 'To-do lists');
  await largeText(app);
  expect.soft(await cutText(app.page.locator('.bw-pane-hub').filter({ visible: true }).last()), 'the lists').toEqual([]);
  await shot(app, 'todo-lists-large-text');
  await app.page.getByRole('heading', { name: 'Corporate event prep', exact: true }).click();
  await app.settle();
  expect.soft(await cutText(app.page.locator('[data-todos]').filter({ visible: true }).last()), 'one list').toEqual([]);
  await shot(app, 'todo-list-large-text');
  await app.button('Use on a gig', { exact: true }).filter({ visible: true }).last().click();
  await app.settle();
  expect.soft(await cutText(sheetTitled(app, app.t('Add to…'))), 'where it is used').toEqual([]);
  await shot(app, 'todo-list-use-large-text');
});

test('writing a to-do with the on-screen keyboard: Open Live steps aside, and comes back @smoke', async ({ app }) => {
  // The Duo has Open Live among the page's own buttons: there the bar of a gig with something missing.
  await openEvent(app, test.info().project.name.startsWith('duo') ? SEED.wedding : SEED.gigToday);
  const bar = eventDetail(app).getByTestId('ed-primary-bar');
  await expect(bar).toBeVisible();
  const field = todosOf(app).getByRole('textbox', { name: app.t('Add a to-do') });
  // A keyboard of its own: the field has the focus, nothing covers the page.
  await field.click();
  await expect(bar).toBeVisible();
  // On an iPad its strip of keys still says "keyboard" (Android tells only of one on screen): the bar stays, and what is typed next is above it.
  if (test.info().project.name !== 'android') {
    const strip = await showKeyboard(app, field, { height: 55 });
    await expect(bar).toBeVisible();
    for (const title of ['Tune the piano', 'Pack the cables']) {
      await field.fill(title);
      await field.press('Enter');
      await expect(taskRow(app, title)).toBeVisible();
      await expect.poll(async () => (await focusedField(app))?.shows).toBe(true);
    }
    await strip.hide();
  }
  // A phone on its side has a lower keyboard.
  const keys = await showKeyboard(app, field, { height: (app.page.viewportSize()?.height ?? 0) > 500 ? 300 : 190 });
  await expect(bar).toBeHidden();
  expect((await focusedField(app))?.shows).toBe(true);
  await shot(app, 'todos-typing');
  // One after the other: still there to type in, right above the keys.
  for (const title of ['Bring the PA', 'Rent the van']) {
    await field.fill(title);
    await field.press('Enter');
    await expect(taskRow(app, title)).toBeVisible();
    await expect.poll(async () => (await focusedField(app))?.shows).toBe(true);
  }
  await shot(app, 'todos-typing-added');
  const before = await todosOf(app).evaluate((el) => el.getBoundingClientRect().top);
  await keys.hide();
  await expect(bar).toBeVisible();
  const after = await todosOf(app).evaluate((el) => el.getBoundingClientRect().top);
  // A phone on its side scrolls the whole page while typing (index.css) and goes back to where it was: the to-dos are there.
  if ((app.page.viewportSize()?.height ?? 0) > 500) expect(Math.abs(after - before)).toBeLessThan(2);
  else expect(after).toBeLessThan(app.page.viewportSize()!.height - 100);
});

test('236: New rehearsal saves the to-do typed but not added @smoke', async ({ app }) => {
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
    await app.page.getByRole('button', { name: new RegExp(`^${app.t('Prep to-dos')}`) }).first().click();
  }
  const field = app.page.getByRole('textbox', { name: app.t('Add a to-do') }).filter({ visible: true }).first();
  await field.fill('Bring the new mics');
  await field.scrollIntoViewIfNeeded();
  await shot(app, '236-typed');
  await app.button(phoneSteps ? 'Create rehearsal' : 'Schedule rehearsal', { exact: true }).last().click();
  await expect
    .poll(async () => (await app.readDb()).rehearsal_tasks.filter((r) => r.title === 'Bring the new mics').length)
    .toBe(1);
  await shot(app, '236-created');
});

test('238: a list opens to be changed: words, order, who does it each time @smoke', async ({ app }) => {
  await openHubPage(app, 'To-do lists');
  await app.page.getByRole('heading', { name: 'Corporate event prep', exact: true }).click();
  await app.settle();
  await expect(app.page.getByRole('textbox', { name: app.t('List name') })).toHaveValue('Corporate event prep');
  await expect(app.page.getByRole('button', { name: app.t('Use on a gig'), exact: true }).filter({ visible: true })).toBeVisible();
  const arrow = (title: string) => app.page.getByRole('button', { name: app.t('Who and when: {title}', { title }) });
  await arrow('Collect invoice details').click();
  const words = app.page.getByRole('textbox', { name: app.t('To-do'), exact: true });
  await expect(words).toHaveValue('Collect invoice details');
  await words.fill('Collect the invoice details');
  await app.page.getByRole('group', { name: app.t('Who'), exact: true }).getByRole('button', { name: 'Marta C.', exact: true }).click();
  await arrow('Collect the invoice details').click();
  const grip = app.page.getByRole('button', { name: app.t('Reorder {title}', { title: 'Confirm dress code' }) });
  await grip.focus();
  await app.page.keyboard.press('ArrowUp');
  await app.page.keyboard.press('ArrowUp');
  await app.check('to-do list: changed and moved');
  await shot(app, '238-editor');
  await app.page.getByRole('button', { name: app.t('Save changes'), exact: true }).click();
  await app.settle();
  const saved = (await app.readDb()).task_templates.find((r) => r.name === 'Corporate event prep');
  expect((saved?.tasks as { title: string }[]).map((x) => x.title)).toEqual(['Confirm dress code', 'Collect the invoice details', 'AV check with the venue']);
  expect((saved?.tasks as { who?: string[] }[])[1].who).toEqual([MARTA]);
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

test('239: a list goes on a gig from its page: Required and who come along, Undo takes them out @smoke', async ({ app }) => {
  await openHubPage(app, 'To-do lists');
  await app.page.getByRole('heading', { name: 'Before every rehearsal', exact: true }).click();
  await sheetTitled(app, 'Before every rehearsal').getByRole('button', { name: app.t('Use on a gig'), exact: true }).click();
  const addTo = app.page.getByRole('dialog').filter({ hasText: app.t('Add to…') }).last();
  await app.check('a list: add to…');
  await shot(app, '239-add-to');
  await addTo.getByRole('button', { name: new RegExp(escapeRe(SEED.wedding)) }).first().click();
  const there = async () => (await app.readDb()).rehearsal_tasks.filter((r) => r.event_id === EVENT_IDS.wedding);
  await expect.poll(async () => (await there()).filter((r) => r.required === true).map((r) => r.title).sort()).toEqual(['Book the room', 'Share charts']);
  expect((await there()).find((r) => r.title === 'Update click tracks')?.required).toBe(false);
  await shot(app, '239-use-list');
  await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Undo'))}$`, 'i') }).filter({ visible: true }).last().click();
  await expect.poll(async () => (await there()).filter((r) => r.title === 'Book the room').length).toBe(0);
});

test('239: a gig’s to-dos become a list, and a list fills an empty gig @smoke', async ({ app }) => {
  await openEvent(app, SEED.gigToday);
  await todosOf(app).getByRole('button', { name: /Festival day/ }).click();
  await expect(taskRow(app, 'Confirm backline')).toBeVisible();
  await expect.poll(async () => (await rooftopTasks(app)).length).toBe(3);
  // A phone on its side: the pinned header, the bottom button and the "added" notice (with its Undo) leave a
  // narrow strip. Once the notice has gone, in the middle of it (merge queue, 12-23: the click hit the notice).
  await expect(app.page.locator('.bw-toast').filter({ visible: true })).toHaveCount(0, { timeout: 20_000 });
  const saveAsList = todosOf(app).getByRole('button', { name: app.t('Save as a list'), exact: true });
  await saveAsList.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await saveAsList.click();
  await expect.poll(async () => (await app.readDb()).task_templates.length).toBe(5);
  const list = (await app.readDb()).task_templates.find((r) => !['Wedding day checklist', 'Corporate event prep', 'Before every rehearsal', 'Festival day'].includes(String(r.name)));
  expect((list?.tasks as { title: string }[]).map((x) => x.title).sort()).toEqual(['Collect artist passes', 'Confirm backline', 'Send stage plot']);
});

test('240: a default list says so and admins can Edit a copy @smoke', async ({ app }) => {
  await openHubPage(app, 'To-do lists');
  await expect(app.page.getByText(new RegExp(`^${escapeRe(app.t('Default list'))} · `)).first()).toBeVisible();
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
