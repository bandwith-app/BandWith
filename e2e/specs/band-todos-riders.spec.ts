import { test, expect, type App } from '../fixtures';
import { hubRow, openHub } from '../support/hub';

/**
 * Two pages of the Band page that are new in 2.0: the to-dos of every gig and rehearsal together,
 * and the riders, gig by gig, from the lineup the app already knows.
 */
async function openRow(app: App, row: 'To-dos' | 'Riders & stage') {
  await openHub(app);
  await hubRow(app, row).click();
  await app.settle();
}
const todos = (app: App) => app.page.getByTestId('band-todos').filter({ visible: true });
const riders = (app: App) => app.page.getByTestId('band-riders').filter({ visible: true });

test('@smoke To-dos: one tap does it, one tap takes it back', async ({ app }) => {
  await openRow(app, 'To-dos');
  const boxes = todos(app).getByTestId('band-todo');
  const name = (await boxes.first().getByRole('checkbox').getAttribute('aria-label'))!;
  const box = todos(app).getByRole('checkbox', { name, exact: true });
  await app.check('To-dos');
  await box.click();
  // Done, it leaves the list for "Done", folded.
  await expect(box).toHaveCount(0);
  await app.page.getByRole('button', { name: app.t('Undo'), exact: true }).filter({ visible: true }).first().click();
  await expect(box).toBeVisible();
  await expect(box).toHaveAttribute('aria-checked', 'false');
});

test('@smoke Riders & stage: the next gig without a rider starts by making one', async ({ app }) => {
  await openRow(app, 'Riders & stage');
  await app.check('Riders & stage');
  // On the page of the next gig, or on two columns the page beside the list.
  await app.page.getByRole('button', { name: app.t('Prepare the rider'), exact: true }).filter({ visible: true }).click();
  await expect(app.page.getByRole('button', { name: app.t('CREATE RIDER'), exact: true }).filter({ visible: true }).first()).toBeVisible();
  await app.check('the rider of the next gig');
});

test.describe('member', () => {
  test.use({ role: 'member' });

  test('@smoke the riders are to read: no button to prepare one, and who does it', async ({ app }) => {
    await openRow(app, 'Riders & stage');
    await expect(app.page.getByRole('button', { name: app.t('Prepare the rider'), exact: true }).filter({ visible: true })).toHaveCount(0);
    await expect(riders(app).getByText(app.t('Admins prepare and send the riders: {ask}.', { ask: '§' }).split('§')[0], { exact: false })).toBeVisible();
    await app.check('Riders & stage (member)');
  });
});
