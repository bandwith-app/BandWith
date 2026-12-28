import { test, expect, type App } from '../fixtures';
import { EVENT_IDS, todoRow, todosOf } from '../support/event';
import { SEED, back } from '../support/flows';
import { brokenWords, cutText, largeText } from '../support/largeText';

/**
 * Home's "Your turn" (owner, Dec 22): the open to-dos given to me, one row per
 * gig or rehearsal, under the answers someone waits for. The row opens the gig
 * on the first one, lit; ticking the last one takes the row away.
 */
const ME = '10000001-0000-4000-8000-000000000001';
const MARTA = '10000002-0000-4000-8000-000000000002';

/** Tech Summit Afterparty, weeks away. */
const TECH = '1000025d-0000-4000-8000-000000000605';
type Row = Record<string, unknown>;
const todo = (n: number, title: string, more: Row = {}): Row => {
  const at = new Date(Date.now() - (60 - n) * 60_000).toISOString();
  return {
    id: `10000ee2-0000-4000-8000-00000000000${n}`, event_id: EVENT_IDS.rooftop, title, description: null, task_type: 'prepare', assigned_to: ME, assignee_ids: [ME],
    required: false, status: 'pending', is_completed: false, due_date: null, created_by: MARTA, created_at: at, updated_at: at, ...more,
  };
};

const shot = async (app: App, name: string) => {
  await app.settle();
  if (process.env.LIVE_SHOTS) await app.page.screenshot({ path: `${process.env.LIVE_SHOTS}/${name}-${test.info().project.name}.png` });
};

/** On the gig's page, the row that is lit. */
const litTodo = (app: App, title: string) => todosOf(app).locator('li[data-spotlight]').filter({ has: app.page.getByRole('checkbox', { name: new RegExp(title) }) });

/** The list on Home (Duo Laptop pose: on the Band desk), with every row out. */
async function yourTurn(app: App) {
  const list = app.page.getByTestId('your-turn').filter({ visible: true }).last();
  await expect(list).toBeVisible();
  const more = list.getByRole('button', { name: new RegExp(`^${app.t('{count} more', { count: '\\d+' })}$`) });
  // The rows come in as their lists are read: "n more" can come after the first ones.
  await expect
    .poll(async () => {
      if (await more.isVisible()) await more.click();
      return list.getByRole('listitem').filter({ hasText: SEED.rehearsalTomorrow }).count();
    })
    .toBeGreaterThan(0);
  return list;
}

test('@smoke several on a gig: one row, the gig on the first of them, and gone with the last', async ({ app }) => {
  await app.editDb((db) => {
    db.rehearsal_tasks.push(todo(1, 'Bring the PA'), todo(2, 'Print the setlists', { required: true }), todo(3, 'Call the venue', { assigned_to: MARTA, assignee_ids: [MARTA] }));
  });
  let list = await yourTurn(app);
  const gig = list.getByRole('listitem').filter({ hasText: SEED.gigToday }).filter({ hasText: app.t('{count} to-dos', { count: 2 }) });
  await expect(gig).toHaveCount(1);
  // The demo's own one, on the rehearsal: said in its words.
  await expect(list.getByRole('listitem').filter({ hasText: 'Bring the new in-ear mixer' })).toContainText(SEED.rehearsalTomorrow);
  await gig.scrollIntoViewIfNeeded();
  await app.check('Your turn with to-dos');
  await shot(app, 'todos-home');

  const open = gig.getByRole('button', { name: `${app.t('Open', { context: 'verb' })}: ${app.t('{count} to-dos', { count: 2 })}, ${SEED.gigToday}, ${app.t('To-do')}`, exact: true });
  const box = (await open.boundingBox())!;
  expect(Math.min(box.width, box.height), 'big enough to tap').toBeGreaterThanOrEqual(44);
  await open.click();
  // Its Required one first, as on the page.
  const first = todoRow(app, 'Print the setlists');
  await expect(litTodo(app, 'Print the setlists')).toHaveCount(1, { timeout: 15_000 });
  await expect(first).toBeInViewport();
  await shot(app, 'todos-gig');
  await first.click();
  await expect(first).toHaveAttribute('aria-checked', 'true');
  await back(app);
  list = await yourTurn(app);
  // One left: its own words.
  const one = list.getByRole('listitem').filter({ hasText: 'Bring the PA' });
  await expect(one).toContainText(SEED.gigToday);
  await one.scrollIntoViewIfNeeded();
  await shot(app, 'todos-home-one');

  await list.getByRole('button', { name: new RegExp(`Bring the PA, ${SEED.gigToday}`) }).click();
  const last = todoRow(app, 'Bring the PA');
  await expect(litTodo(app, 'Bring the PA')).toHaveCount(1, { timeout: 15_000 });
  await last.click();
  await expect(last).toHaveAttribute('aria-checked', 'true');
  await back(app);
  list = await yourTurn(app);
  await expect(list.getByRole('listitem').filter({ hasText: SEED.gigToday }).filter({ hasText: /Bring the PA|to-do/ })).toHaveCount(0);
  await shot(app, 'todos-home-after');
});

test('@smoke across gigs: a row each, a late one says so, and one due after the gig says when', async ({ app }) => {
  await app.editDb((db) => {
    const songs = db.events.find((e) => e.title === SEED.rehearsalNext)!;
    db.rehearsal_tasks.push(
      todo(1, 'Send the invoice', { due_date: '2026-11-18' }),
      todo(2, 'Print the charts', { event_id: songs.id, due_date: '2026-11-14' }),
      todo(3, 'Bring the PA', { event_id: EVENT_IDS.wedding }),
      todo(4, 'Send the stage plot', { event_id: EVENT_IDS.wedding }),
    );
  });
  const list = await yourTurn(app);
  const row = (text: string) => list.getByRole('listitem').filter({ hasText: text });
  await expect(row('Send the invoice')).toContainText(app.t('Due {date}', { date: 'Nov 18' }));
  // Today's gig's first, then the late one, then tomorrow's, ahead of those of dates still to come (docs/lifecycles/home-order.md).
  await expect(list.locator('[data-turn="todo"]').nth(0)).toContainText('Send the invoice');
  await expect(list.locator('[data-turn="todo"]').nth(1)).toContainText('Print the charts');
  await expect(list.locator('[data-turn="todo"]').nth(2)).toContainText('Bring the new in-ear mixer');
  await expect(row('Print the charts')).toContainText(app.t('Was due {date}', { date: 'Nov 14' }));
  await expect(row(app.t('{count} to-dos', { count: 2 }))).toContainText(SEED.wedding);
  await row('Print the charts').scrollIntoViewIfNeeded();
  for (const one of await list.locator('[data-turn="todo"]').all()) expect(await brokenWords(one), 'words or dates on two lines').toEqual([]);
  await app.check('Your turn with to-dos on several gigs');
  await shot(app, 'todos-home-several');
});

test('@smoke at 200% text: the words whole, the button in reach', async ({ app }) => {
  await app.editDb((db) => {
    db.rehearsal_tasks.push(todo(1, 'Bring the PA'), todo(2, 'Print the setlists'));
  });
  await yourTurn(app);
  await largeText(app);
  const row = (await yourTurn(app)).getByRole('listitem').filter({ hasText: app.t('{count} to-dos', { count: 2 }) });
  const open = row.getByRole('button').last();
  await open.scrollIntoViewIfNeeded();
  await expect(open).toBeInViewport();
  const todos = (await yourTurn(app)).locator('[data-turn="todo"]');
  expect(await todos.count()).toBeGreaterThan(1);
  for (const one of await todos.all()) {
    expect(await cutText(one), 'words cut short').toEqual([]);
    expect(await brokenWords(one), 'words on two lines').toEqual([]);
  }
  await app.check('Your turn with to-dos at 200%');
  await shot(app, 'todos-home-large');
});

test('@smoke a gig that is over: only what was for after it, and it opens there', async ({ app }) => {
  await app.editDb((db) => {
    const gig = db.events.find((e) => e.id === EVENT_IDS.rooftop)!;
    const over = '10000ee1-0000-4000-8000-0000000000f1';
    db.events.push({ ...gig, id: over, title: 'Sunday Brunch', event_date: '2026-11-08', status: 'confirmed' });
    db.rehearsal_tasks.push(todo(1, 'Send the invoice', { event_id: over, due_date: '2026-11-10' }), todo(2, 'Print the menu cards', { event_id: over, due_date: '2026-11-07' }));
  });
  const list = await yourTurn(app);
  const row = list.getByRole('listitem').filter({ hasText: 'Send the invoice' });
  await expect(row).toContainText('Sunday Brunch');
  await expect(row).toContainText(app.t('Was due {date}', { date: 'Nov 10' }));
  await expect(list.getByText(/Print the menu cards/)).toHaveCount(0);
  await row.scrollIntoViewIfNeeded();
  await shot(app, 'todos-home-over');
  await row.getByRole('button').last().click();
  await expect(litTodo(app, 'Send the invoice')).toHaveCount(1, { timeout: 15_000 });
  await expect(todoRow(app, 'Send the invoice')).toBeInViewport();
});

test.describe('a member', () => {
  test.use({ role: 'member' });
  test('@smoke with no signal: the row is there, and ticking the last one takes it away', async ({ app }) => {
    await app.editDb((db) => {
      db.rehearsal_tasks.push(todo(1, 'Print the setlists'), todo(2, 'Bring the PA'));
    });
    const two = (list: Awaited<ReturnType<typeof yourTurn>>) => list.getByRole('listitem').filter({ hasText: app.t('{count} to-dos', { count: 2 }) });
    const mine = (list: Awaited<ReturnType<typeof yourTurn>>) => list.getByRole('listitem').filter({ hasText: 'Bring the PA' });
    await expect(two(await yourTurn(app))).toHaveCount(1);
    await app.page.context().setOffline(true);
    // Never opened with a signal: the list can't be read, theirs are there, lit.
    await two(await yourTurn(app)).getByRole('button').last().click();
    await expect(litTodo(app, 'Print the setlists')).toHaveCount(1, { timeout: 15_000 });
    await todoRow(app, 'Print the setlists').click();
    await expect(todoRow(app, 'Print the setlists')).toHaveAttribute('aria-checked', 'true');
    await back(app);
    const row = mine(await yourTurn(app));
    await row.scrollIntoViewIfNeeded();
    await shot(app, 'todos-home-offline');
    // One tick waits already: the other is still there.
    await row.getByRole('button').last().click();
    await expect(litTodo(app, 'Bring the PA')).toHaveCount(1, { timeout: 15_000 });
    await shot(app, 'todos-gig-offline');
    await todoRow(app, 'Bring the PA').click();
    await expect(todoRow(app, 'Bring the PA')).toHaveAttribute('aria-checked', 'true');
    await back(app);
    await expect(mine(await yourTurn(app))).toHaveCount(0);
    await app.page.context().setOffline(false);
    await expect.poll(async () => (await app.readDb()).rehearsal_tasks.find((x) => x.title === 'Bring the PA')?.is_completed, { timeout: 30_000 }).toBe(true);
    await expect(mine(await yourTurn(app))).toHaveCount(0);
  });

  test('@smoke not in the gig\'s lineup: the row and the notification open it all the same, to tick it', async ({ app }) => {
    await app.editDb((db) => {
      db.rehearsal_tasks.push(todo(1, 'Bring the PA', { event_id: EVENT_IDS.wedding }));
      db.event_members = db.event_members.filter((m) => !(m.event_id === EVENT_IDS.wedding && m.user_id === ME));
    });
    const row = (await yourTurn(app)).getByRole('listitem').filter({ hasText: 'Bring the PA' });
    await expect(row).toHaveCount(1);
    await row.getByRole('button').last().click();
    await expect(litTodo(app, 'Bring the PA')).toHaveCount(1, { timeout: 15_000 });
    await shot(app, 'todos-gig-outside-lineup');
    await app.check('A gig I am not in the lineup of, with a to-do for me');
    await back(app);
    await app.tab('Calendar');
    await app.page.evaluate((eventId) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'event', eventId, focus: { kind: 'todo' } } })), EVENT_IDS.wedding);
    await expect(todoRow(app, 'Bring the PA')).toBeVisible({ timeout: 15_000 });
    await todoRow(app, 'Bring the PA').click();
    await expect(todoRow(app, 'Bring the PA')).toHaveAttribute('aria-checked', 'true');
  });

  test('@smoke an answer still to give stays above the to-dos', async ({ app }) => {
    await app.editDb((db) => {
      // One to-do on a date weeks away, one on today's (what is for today goes first).
      db.rehearsal_tasks.push(todo(1, 'Bring the PA', { event_id: TECH }), todo(2, 'Charge the batteries'));
      for (const m of db.event_members) if (m.event_id === EVENT_IDS.wedding && m.user_id === ME) Object.assign(m, { status: 'pending', responded_at: null });
    });
    const list = await yourTurn(app);
    // As drawn: some of it in capitals.
    const rows = (await list.getByRole('listitem').allInnerTexts()).map((r) => r.toLowerCase());
    const answer = rows.findIndex((r) => r.includes(SEED.wedding.toLowerCase()));
    const mine = rows.findIndex((r) => r.includes('bring the pa'));
    const today = rows.findIndex((r) => r.includes('charge the batteries'));
    expect(answer, rows.join(' | ')).toBeGreaterThanOrEqual(0);
    expect(mine, rows.join(' | ')).toBeGreaterThan(answer);
    expect(today, rows.join(' | ')).toBeGreaterThanOrEqual(0);
    expect(today, rows.join(' | ')).toBeLessThan(answer);
    await shot(app, 'todos-member');
  });
});

test.describe('in German', () => {
  test.use({ lang: 'de' });
  test('@smoke long words keep the row whole', async ({ app }) => {
    await app.editDb((db) => {
      db.rehearsal_tasks.push(todo(1, 'Mehrfachsteckdosen und Verlängerungskabel mitbringen', { due_date: '2026-11-16' }));
    });
    const list = await yourTurn(app);
    const row = list.getByRole('listitem').filter({ hasText: 'Mehrfachsteckdosen' });
    await row.scrollIntoViewIfNeeded();
    await expect(row.getByRole('button').last()).toBeInViewport();
    await app.check('Your turn with to-dos, German');
    await shot(app, 'todos-home-de');
  });
});
