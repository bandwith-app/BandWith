import { test, expect, type App } from '../fixtures';
import { openHubPage } from '../support/hub';
import { textZoom } from '../support/textZoom';
import { leaveBand } from '../support/flows';

/**
 * To-dos, Riders & stage and Sub gigs as every other list (owner, Dec 29): on two columns a list and, beside it,
 * the first thing already there; on one column the same rows and the same page over them.
 */
const two = async (app: App) => (await app.page.locator('[data-bw-hub-shell="rail"], [data-bw-hub-shell="book"]').filter({ visible: true }).count()) > 0;
const lit = (app: App) => app.page.locator('[data-hub-row][aria-current="true"]').filter({ visible: true });
const pane = (app: App, id: string) => app.page.getByTestId(id).filter({ visible: true });
const button = (app: App, name: string) => app.page.getByRole('button', { name: app.t(name), exact: true }).filter({ visible: true });

test('@smoke @desktop To-dos: a list and the to-do, with who, due and the one tap that does it', async ({ app }) => {
  await openHubPage(app, 'To-dos');
  const list = app.page.getByTestId('band-todos').filter({ visible: true });
  const rows = list.getByTestId('band-todo');
  const first = (await rows.first().getByRole('checkbox').getAttribute('aria-label'))!;
  const split = await two(app);
  if (split) {
    // Already there, its row the only one lit, and nothing done by showing it.
    await expect(pane(app, 'todo-pane')).toBeVisible();
    await expect(lit(app)).toHaveCount(1);
    await expect(rows.first().getByRole('checkbox')).toHaveAttribute('aria-checked', 'false');
  } else {
    await expect(pane(app, 'todo-pane')).toHaveCount(0);
  }
  await app.check('To-dos');
  const second = rows.nth(1);
  const name = (await second.getByRole('checkbox').getAttribute('aria-label'))!;
  await second.locator('[data-hub-row]').click();
  await app.settle();
  await expect(app.page.getByRole('heading', { name, exact: true }).filter({ visible: true }).first()).toBeVisible();
  for (const word of ['For', 'Who', 'Due']) await expect(pane(app, 'todo-pane').getByText(app.t(word), { exact: true })).toBeVisible();
  await expect(button(app, 'Mark as done')).toHaveCount(1);
  if (split) await expect(lit(app)).toHaveCount(1);
  await app.check('a to-do');
  if (!split) {
    await button(app, 'Back').last().click();
    await expect(pane(app, 'todo-pane')).toHaveCount(0);
    await expect(rows.first().getByRole('checkbox')).toHaveAttribute('aria-label', first);
    await second.locator('[data-hub-row]').click();
    await app.page.keyboard.press('Escape');
    await expect(pane(app, 'todo-pane')).toHaveCount(0);
    await second.locator('[data-hub-row]').click();
  }
  await button(app, 'Mark as done').click();
  await expect(button(app, 'Undo').first()).toBeVisible();
});

test('@smoke @desktop Riders & stage: the next gig is there, the others one tap away', async ({ app }) => {
  await openHubPage(app, 'Riders & stage');
  const hub = app.page.getByTestId('band-riders').filter({ visible: true });
  if (await two(app)) {
    await expect(pane(app, 'rider-pane')).toBeVisible();
    await expect(lit(app)).toHaveCount(1);
    await expect(button(app, 'Prepare the rider')).toHaveCount(1);
    const rows = hub.locator('[data-hub-row]');
    await rows.nth(1).click();
    await expect(rows.nth(1)).toHaveAttribute('aria-current', 'true');
    await expect(lit(app)).toHaveCount(1);
    await app.check('the rider of another gig');
    // The gig's own page is one tap from it.
    await expect(button(app, 'Open gig')).toHaveCount(1);
  } else {
    await expect(pane(app, 'rider-pane')).toHaveCount(0);
    await expect(hub.getByRole('button', { name: app.t('Prepare the rider'), exact: true })).toBeVisible();
    await app.check('Riders & stage');
  }
});

test('@smoke @desktop Sub gigs: the request waiting is answerable at once, the others open the same page', async ({ app }) => {
  await openHubPage(app, 'Sub gigs');
  // No tap to answer, on any screen.
  await expect(button(app, "I'm in").first()).toBeVisible();
  await expect(app.page.locator('[data-deputy-answers]').filter({ visible: true })).toHaveCount(1);
  const split = await two(app);
  if (split) {
    await expect(pane(app, 'deputy-pane')).toBeVisible();
    await expect(lit(app)).toHaveCount(1);
  } else await expect(pane(app, 'deputy-pane')).toHaveCount(0);
  await app.check('Sub gigs');
  const rows = app.page.locator('[data-hub-row]').filter({ visible: true });
  const count = await rows.count();
  if (count < 2) return;
  const row = rows.last();
  await row.click();
  await app.settle();
  await expect(pane(app, 'deputy-pane')).toBeVisible();
  if (split) await expect(lit(app)).toHaveCount(1);
  await app.check('a sub request');
  if (!split) {
    await button(app, 'Back').last().click();
    await expect(pane(app, 'deputy-pane')).toHaveCount(0);
    await expect(row).toBeVisible();
  }
});

test('@smoke @desktop Sub gigs: a message half typed is asked about before another request takes its place', async ({ app }) => {
  await openHubPage(app, 'Sub gigs');
  const split = await two(app);
  const rows = app.page.locator('[data-hub-row]').filter({ visible: true });
  test.skip(!split || (await rows.count()) < 2, 'two columns: the page changes in place');
  const field = pane(app, 'deputy-pane').getByRole('textbox');
  await field.fill('I can bring my own amp');
  const other = app.page.locator('[data-hub-row]:not([aria-current])').filter({ visible: true }).first();
  await other.click();
  await button(app, 'Keep editing').click();
  await expect(field).toHaveValue('I can bring my own amp');
});

test('@smoke @desktop Sub gigs: a rehearsal poll waiting is said on its row, until the dates are sent', async ({ app }) => {
  await openHubPage(app, 'Sub gigs');
  const row = app.page.locator('[data-hub-row]').filter({ hasText: 'Nutley Wedding' }).filter({ visible: true });
  await expect(row).toContainText(app.t('When can you rehearse?'));
  await expect(row).toContainText(app.t('Something changed'));
  await app.check('a poll waiting on its row');
  await row.click();
  await app.settle();
  const poll = pane(app, 'deputy-pane').getByRole('group', { name: app.t('When can you rehearse?') });
  await poll.scrollIntoViewIfNeeded();
  await poll.getByRole('button').first().click();
  await poll.getByRole('button', { name: app.t('Send my dates') }).click();
  await expect(poll).toContainText(app.t('Sent'));
  // The page stays as it is, to say so.
  if (!(await two(app))) await button(app, 'Back').last().click();
  await expect(row).not.toContainText(app.t('When can you rehearse?'));
  await expect(row).toContainText(app.t('Something changed'));
});

test('@smoke To-dos at 320 px with the largest text: the words keep the row’s padding when the box stands over them', async ({ app }, info) => {
  test.skip(!['phone-portrait', 'android'].includes(info.project.name), 'the narrowest phone');
  await app.page.setViewportSize({ width: 320, height: 640 });
  await textZoom(app.page, 2);
  await app.page.reload();
  await openHubPage(app, 'To-dos');
  const row = app.page.getByTestId('band-todo').filter({ visible: true }).first();
  await expect(row).toHaveAttribute('data-wrap-row', /.*/);
  const inset = await row.evaluate((li) => {
    const words = li.querySelector('[data-hub-row] span span')!;
    return words.getBoundingClientRect().left - li.getBoundingClientRect().left;
  });
  expect(inset).toBeGreaterThanOrEqual(12);
  expect((await row.getByRole('checkbox').boundingBox())!.height).toBeGreaterThanOrEqual(44);
});

/** Turned, or the Duo folded: the other layout, the same screen. */
const turn = async (app: App) => {
  const { width, height } = app.page.viewportSize()!;
  await app.page.setViewportSize({ width: height, height: width });
  await app.settle();
};

test('@smoke Turned to the other layout, the open to-do, the open request and a half typed message are still there', async ({ app }, info) => {
  test.skip(info.project.name !== 'ipad-landscape', 'two columns to one and back');
  await openHubPage(app, 'Sub gigs');
  await pane(app, 'deputy-pane').getByRole('textbox').click();
  await pane(app, 'deputy-pane').getByRole('textbox').fill('I can bring my own amp');
  // Upright it is the card on top, with no page of its own over it.
  const top = app.page.getByRole('article', { name: /Jazz Brunch/ }).filter({ visible: true });
  for (let i = 0; i < 2; i++) {
    await turn(app);
    await expect(top).toHaveCount(1);
    await expect(top.getByRole('textbox')).toHaveValue('I can bring my own amp');
  }
  // Another request: its page stays open through the turns. (Nothing typed, or it asks first.)
  await pane(app, 'deputy-pane').getByRole('textbox').fill('');
  await app.page.locator('[data-hub-row]').filter({ hasText: app.t('New rehearsal') }).filter({ visible: true }).click();
  await expect(pane(app, 'deputy-pane')).toContainText(app.t('For {gig}', { gig: 'Nutley Wedding' }));
  for (let i = 0; i < 2; i++) {
    await turn(app);
    await expect(pane(app, 'deputy-pane')).toContainText(app.t('For {gig}', { gig: 'Nutley Wedding' }));
  }
  await app.page.goto('/');
  await app.settle();
  await openHubPage(app, 'To-dos');
  const second = app.page.getByTestId('band-todo').filter({ visible: true }).nth(1);
  const name = (await second.getByRole('checkbox').getAttribute('aria-label'))!;
  await second.locator('[data-hub-row]').click();
  for (let i = 0; i < 2; i++) {
    await turn(app);
    await expect(pane(app, 'todo-pane').getByRole('heading', { name, exact: true })).toBeVisible();
  }
});

test('@smoke A sub with no band: the browser’s Back closes the request’s page, not the app', async ({ app }, info) => {
  test.skip(!['phone-portrait', 'android'].includes(info.project.name), 'one column');
  await leaveBand(app, true);
  const row = app.page.locator('[data-hub-row]').filter({ visible: true }).first();
  await row.click();
  await expect(pane(app, 'deputy-pane')).toBeVisible();
  await app.page.goBack();
  await expect(pane(app, 'deputy-pane')).toHaveCount(0);
  await expect(row).toBeVisible();
});

test('@smoke @desktop Sub gigs: after “I’m in” the same request stays where it was, booked', async ({ app }) => {
  await openHubPage(app, 'Sub gigs');
  const card = app.page.getByRole('article', { name: /Jazz Brunch/ }).filter({ visible: true });
  await expect(card).toBeVisible();
  await button(app, "I'm in").first().click();
  await expect(card).toContainText(app.t("You're booked"));
  await app.settle();
  await expect(card).toBeVisible();
  await expect(app.page.getByRole('article', { name: /The Late Shift/ }).filter({ visible: true })).toHaveCount(1);
  await expect(button(app, "I'm in")).toHaveCount(0);
  await app.check('a sub request just answered');
});

test('@smoke @desktop To-dos on two columns: the one just done stays beside the list', async ({ app }) => {
  await openHubPage(app, 'To-dos');
  test.skip(!(await two(app)), 'two columns');
  const todo = pane(app, 'todo-pane');
  const name = (await todo.getByRole('heading').first().textContent())!;
  await button(app, 'Mark as done').click();
  await expect(button(app, 'Open again')).toBeVisible();
  await app.settle();
  await expect(todo.getByRole('heading').first()).toHaveText(name);
});
