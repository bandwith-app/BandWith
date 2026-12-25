import { test, expect, type App } from '../fixtures';
import { isWide, openCreate, openRow } from '../support/flows';

/**
 * Dec 20 feedback, writing a quote (block 7):
 * 121 a new quote starts with no date, and the band is told only once one is picked;
 * 157 Save draft is on every step of the phone wizard;
 * 153 the venue's Country is the band's (the demo band plays in New York);
 * 149 More details holds the company, indoor or outdoor, requests, meals, notes;
 * 124 what was typed survives a reload of the app until saved or discarded.
 */

const wizard = (app: App) => app.page.locator('[data-wizard-type=quote]').filter({ visible: true }).last();
test.describe('quote wizard, block 7', () => {
  test('no date until picked; Save draft always there; country and details; kept across a reload', async ({ app }) => {
    test.skip(await isWide(app), 'the phone page (tablets compose on one screen)');
    await openCreate(app, 'New quote');
    await expect(wizard(app)).toBeVisible();
    await expect(wizard(app).getByRole('button', { name: app.t('Save draft'), exact: true })).toBeVisible();
    await expect(app.page.getByTestId('quote-date-needed').filter({ visible: true })).toHaveCount(1);

    await wizard(app).getByPlaceholder(app.t('Client full name')).fill('Maya Chen');
    await openRow(app, 'Kind of event and details');
    await expect(wizard(app).getByLabel(app.t('Country'))).toHaveValue('US');
    await app.check('121-157 new quote, no date, its details open');

    // 124: the app reloads; the quote opens again as it was left.
    await app.page.reload();
    await app.settle();
    await openCreate(app, 'New quote');
    await expect(app.page.getByTestId('quote-date-needed').filter({ visible: true })).toHaveCount(1);
    await expect(wizard(app).getByPlaceholder(app.t('Client full name'))).toHaveValue('Maya Chen');
    await app.check('124 quote reopened after a reload');
  });
});
