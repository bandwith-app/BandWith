import { test, expect, type App } from '../fixtures';
import { hubRow, openHub, showHalf } from '../support/hub';
import { escapeRe, systemBack } from '../support/flows';
import { pressItself } from '../support/tabs';

/**
 * The Band page inside the one system: what is opened from it closes with one Back to where the person was
 * (same tab), typed words are asked about once, and a sheet or a turn of the device never loses the tab.
 */
const hub = (app: App) => app.page.locator('.bw-pane-hub').filter({ visible: true }).first();
const selected = (app: App, name: 'The band' | 'You & settings') => expect(hub(app).getByRole('tab', { name: app.t(name) })).toHaveAttribute('aria-selected', 'true');
const sideBySide = (app: App) =>
  app.page.evaluate(() => {
    const at = (a: string) => document.querySelector(`[${a}]`)?.getAttribute(a);
    return at('data-bw-two-pane') != null && (at('data-bw-wide') == null || at('data-bw-nav-dock') === 'left');
  });
const dialog = (app: App, name: string) => app.page.getByRole('dialog', { name: app.t(name), exact: true }).filter({ visible: true });
const back = async (app: App) => {
  await systemBack(app);
  await app.settle();
};

for (const half of ['The band', 'You & settings'] as const) {
  test(`@smoke @desktop Switch band and New band from "${half}": each Back closes one, the tab stays`, async ({ app }) => {
    await openHub(app, half === 'The band' ? 'band' : 'you');
    await app.settle();
    await hub(app).getByRole('button', { name: new RegExp(app.t('Switch band')) }).click();
    await expect(dialog(app, 'Your bands')).toBeVisible();
    await back(app);
    await expect(dialog(app, 'Your bands')).toHaveCount(0);
    await selected(app, half);
    await hub(app).getByRole('button', { name: new RegExp(app.t('Switch band')) }).click();
    await dialog(app, 'Your bands').getByRole('button', { name: app.t('New band') }).click();
    await expect(dialog(app, 'New band')).toBeVisible();
    await back(app);
    await expect(dialog(app, 'New band')).toHaveCount(0);
    if (await dialog(app, 'Your bands').count()) await back(app);
    await selected(app, half);
    await expect(hub(app).getByRole('searchbox').first()).toBeVisible();
  });
}

test('@smoke @desktop two columns: Band details typed, the other tab asks once', async ({ app }) => {
  await openHub(app);
  await app.settle();
  test.skip(!(await sideBySide(app)), 'two columns side by side only');
  await hubRow(app, 'Edit band details').click();
  const name = app.page.getByRole('textbox', { name: app.t('Band name') }).filter({ visible: true });
  await name.fill('Velvet Static Trio');
  const you = hub(app).getByRole('tab', { name: app.t('You & settings') });
  await pressItself(you);
  await app.page.getByRole('button', { name: app.t('Keep editing') }).click();
  await selected(app, 'The band');
  await expect(name).toHaveValue('Velvet Static Trio');
  await pressItself(you);
  await app.page.getByRole('button', { name: app.t('Discard') }).click();
  await selected(app, 'You & settings');
  await expect(app.page.getByRole('button', { name: app.t('Discard') })).toHaveCount(0);
  await expect(name).toHaveCount(0);
});

for (const [row, gone] of [['Band files', 'Band files'], ['Prices & quotes', 'Prices & quotes'], ['Edit band details', 'Edit band details']] as const) {
  test(`@smoke @desktop two columns: ${row} open, the other tab takes it away with nothing asked`, async ({ app }) => {
    await openHub(app);
    await app.settle();
    test.skip(!(await sideBySide(app)), 'two columns side by side only');
    await hubRow(app, row).click();
    await app.settle();
    await pressItself(hub(app).getByRole('tab', { name: app.t('You & settings') }));
    await app.settle();
    await selected(app, 'You & settings');
    await expect(app.page.getByRole('heading', { name: app.t(gone), exact: true }).filter({ visible: true })).toHaveCount(0);
    await expect(app.page.getByLabel(app.t('Full name'), { exact: true })).toBeVisible();
    await pressItself(hub(app).getByRole('tab', { name: app.t('The band') }));
    await app.settle();
    await expect(app.page.getByLabel(app.t('Full name'), { exact: true })).toHaveCount(0);
    await expect(app.page.getByTestId('band-start')).toBeVisible();
  });
}

test('@smoke @desktop two columns: a person from Who plays, one Back to The band', async ({ app }) => {
  await openHub(app);
  await app.settle();
  test.skip(!(await sideBySide(app)), 'two columns side by side only');
  await app.page.getByTestId('band-start').getByRole('button', { name: /Marta C\./ }).click();
  await app.settle();
  await back(app);
  await selected(app, 'The band');
  await expect(app.page.getByTestId('band-start')).toBeVisible();
});

// The sheet lives on Members: cancelled, one Back and the person is where they asked, not left on Members.
test('@smoke @desktop two columns: Invite cancelled, one Back returns to The band', async ({ app }) => {
  await openHub(app);
  await app.settle();
  test.skip(!(await sideBySide(app)), 'two columns side by side only');
  await app.page.getByTestId('band-start').getByRole('button', { name: app.t('Invite', { context: 'verb' }) }).click();
  await app.page.getByRole('button', { name: app.t('One person by email') }).filter({ visible: true }).first().click();
  const field = app.page.getByPlaceholder(app.t('Name or email address…')).filter({ visible: true });
  await expect(field.first()).toBeVisible();
  await back(app);
  await expect(field).toHaveCount(0);
  await selected(app, 'The band');
  await expect(app.page.getByTestId('band-start')).toBeVisible();
  await expect(app.page.getByRole('dialog', { name: app.t('Invite the band') }).filter({ visible: true })).toHaveCount(0);
});

// Cancelled, the sheet leaves the person where the button is: not on Members.
test('@smoke @desktop alone in the band: Delete band, Back closes the sheet onto Band details, the next returns to The band', async ({ app }) => {
  await app.editDb((db, { me }) => {
    db.band_members = db.band_members.filter((m) => m.user_id === me);
  });
  await openHub(app);
  await app.settle();
  await hubRow(app, 'Edit band details').click();
  const button = app.page.getByRole('button', { name: app.t('Delete band'), exact: true }).filter({ visible: true }).first();
  await button.click();
  const sheet = app.page.getByRole('dialog', { name: new RegExp(escapeRe(app.t('Delete {band}?', { band: 'Velvet Static' }))) }).filter({ visible: true });
  await expect(sheet).toHaveCount(1);
  await back(app);
  await expect(sheet).toHaveCount(0);
  await expect(app.page.getByRole('textbox', { name: app.t('Band name') }).filter({ visible: true })).toHaveValue('Velvet Static');
  await expect(button).toBeVisible();
  await back(app);
  await selected(app, 'The band');
  await expect(app.page.getByRole('textbox', { name: app.t('Band name') }).filter({ visible: true })).toHaveCount(0);
});

test('@smoke turned with a tab and a page open: both kept, and what was typed', async ({ app }) => {
  await openHub(app, 'you');
  await app.settle();
  const size = app.page.viewportSize()!;
  await hubRow(app, 'Edit profile').click().catch(async () => hubRow(app, 'Leo M.').click());
  const name = app.page.getByLabel(app.t('Full name'), { exact: true }).filter({ visible: true });
  await name.fill('Leo Marino');
  for (const v of [{ width: size.height, height: size.width }, size]) {
    await app.page.setViewportSize(v);
    await app.settle();
    await expect(name).toHaveValue('Leo Marino');
  }
  await back(app);
  await app.page.getByRole('button', { name: app.t('Discard') }).click();
  await app.settle();
  await selected(app, 'You & settings');
});

test('@smoke the Duo as a book: a page picked on the left takes "Your bands" away', async ({ app }) => {
  test.skip(test.info().project.name !== 'duo-book', 'the list stays in reach beside the sheet');
  await openHub(app);
  await app.settle();
  await hub(app).getByRole('button', { name: new RegExp(app.t('Switch band')) }).click();
  const sheet = app.page.getByRole('dialog', { name: app.t('Your bands') });
  await expect(sheet).toBeVisible();
  await app.settle();
  await hubRow(app, 'To-dos').click();
  await expect(sheet).toHaveCount(0);
});
