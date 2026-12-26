import { test, expect, type App } from '../fixtures';
import { SEED, openMonth } from '../support/flows';

/** Two whole days walked on the phone (Dec 25): what Home did not say, and what Back did not find again. */
const turn = (app: App) => app.page.getByTestId('your-turn').filter({ visible: true }).last();

test.describe('admin', () => {
  test.use({ role: 'admin' });

  test('@smoke a client’s question and the songs to review are on Home; the quote opens on the question', async ({ app }) => {
    const more = turn(app).getByRole('button', { name: new RegExp(`^${app.t('{count} more', { count: '\\d+' })}$`) });
    await expect(turn(app).locator('[data-turn="question"]')).toContainText('Year-end gala');
    if (await more.isVisible()) await more.click();
    await expect(turn(app).locator('[data-turn="suggestions"]')).toContainText(app.t('{count} to review', { count: 3 }));
    await app.check('Home, a client asked something');
    await turn(app).getByRole('button', { name: new RegExp(`^${app.t('Reply')}: `) }).click();
    await expect(app.page.getByText(/Could you add a DJ set/).filter({ visible: true }).last()).toBeVisible();
  });

  test('Back from a gig opened from a day finds that day open', async ({ app }) => {
    await app.tab('Calendar');
    await openMonth(app);
    await app.page.getByRole('button', { name: /November 21/ }).filter({ visible: true }).first().click();
    const day = app.page.getByTestId('day-picker').filter({ visible: true }).first();
    await day.getByRole('button', { name: new RegExp(SEED.wedding) }).click();
    await app.settle();
    await app.page.getByRole('button', { name: app.t('Back'), exact: true }).filter({ visible: true }).last().click();
    await expect(day.getByRole('button', { name: new RegExp(SEED.wedding) })).toBeVisible();
  });

  test('@laptop the Band desk reaches the quotes, the money and the tools', async ({ app }) => {
    const desk = app.page.getByRole('region', { name: app.t('Band desk') });
    for (const name of [app.t('Active quotes'), app.t('Booked {year}', { year: 2026 })]) {
      await expect(desk.getByRole('button', { name: new RegExp(`^${name}: `) })).toBeVisible();
    }
    await expect(desk.getByTestId('band-tools')).toBeVisible();
    await app.check('Band desk, all of Home');
    await desk.getByRole('button', { name: new RegExp(`^${app.t('Active quotes')}: `) }).click();
    await expect(app.page.getByRole('heading', { name: app.t('Quotes') }).filter({ visible: true }).first()).toBeVisible();
  });
});

test.describe('member', () => {
  test.use({ role: 'member' });

  test('my own gig outside the band is in Coming up, as in the calendar', async ({ app }) => {
    await expect(app.page.getByRole('button', { name: /Vocal lesson/ }).filter({ visible: true }).first()).toBeVisible();
  });
});
