import { test, expect, type App } from '../fixtures';
import { escapeRe } from '../support/flows';
import { goBack, halfOf, hubRow, openHub, openHubPage, showHalf } from '../support/hub';

/**
 * The Account hub (Settings) and its pages: Members, Pricing (every tab),
 * Deputy gigs, Contracts & docs. Members see only what is theirs.
 */

const MARTA_BIO = 'Drummer for 12 years, funk and soul. Also plays percussion.';
// One page of parts since 2.0: each opens in place, and its name is followed by what it holds now.
const PRICING_PARTS = { rates: 'Lineup & rates', services: 'Sets & add-ons', production: 'Travel & sound', commercial: 'Rules & tax', branding: 'Branding & payment' };

test.describe('Account hub as admin', () => {
  test('@smoke the hub lists identity, band, band assets and app settings', async ({ app }) => {
    await openHub(app);
    for (const row of ['Repertoire', 'Gear & inventory', 'Contracts & docs', 'To-do lists', 'Sub gigs']) {
      await showHalf(app, halfOf(row));
      await expect(hubRow(app, row), row).toBeVisible();
    }
    await showHalf(app, 'band');
    await expect(app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Members'))} \\(\\d+\\)`) }).first()).toBeVisible();
    await expect(app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Prices & quotes'))}`, 'i') }).first()).toBeVisible();
    await app.check('Account hub');
  });

  test('Members: the list opens a member and comes back', async ({ app }) => {
    await openHub(app);
    await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Members'))} \\(\\d+\\)`) }).first().click();
    await app.settle();
    await expect(app.page.getByRole('button', { name: 'Open Marta C.' })).toBeVisible();
    await expect(app.page.getByRole('button', { name: app.t('Invite the band') }).first()).toBeVisible();
    await app.check('Members');
    // Each member row shows the Dot Icon of their instrument.
    for (const [who, key] of [['Marta C.', 'drums'], ['Jonah R.', 'bass'], ['Lena P.', 'keys'], ['Sam O.', 'guitar']]) {
      await expect(app.page.getByRole('button', { name: `Open ${who}` }).locator(`svg[data-instrument="${key}"]`), who).toBeVisible();
    }
    // Who covers what: one instrument icon per row.
    const coverage = app.page.getByRole('list', { name: app.t('Who covers what') });
    await coverage.scrollIntoViewIfNeeded();
    for (const key of ['drums', 'bass', 'keys']) {
      await expect(coverage.locator(`svg[data-instrument="${key}"]`).first(), key).toBeVisible();
    }
    await app.page.getByRole('button', { name: 'Open Marta C.' }).click();
    await app.settle();
    // On screen: Home's right side, hidden under Settings, names her in its lineup too.
    await expect(app.page.getByText('Marta C.').filter({ visible: true }).first()).toBeVisible();
    await expect(app.page.locator('[role="dialog"] svg[data-instrument="drums"]').first()).toBeVisible();
    // Her bio, as she wrote it in her profile.
    await expect(app.page.getByText(MARTA_BIO)).toBeVisible();
    await app.check('member detail');
  });

  test('Pricing: every part opens, healthy, and shows Save changes', async ({ app }) => {
    await openHub(app);
    await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Prices & quotes'))}`, 'i') }).first().click();
    await app.settle();
    for (const [id, name] of Object.entries(PRICING_PARTS)) {
      await test.step(name, async () => {
        const part = app.page.getByTestId(`pricing-${id}`).filter({ visible: true });
        const head = part.getByRole('button', { name: new RegExp(`^${escapeRe(app.t(name))}`, 'i') }).first();
        // The first one is open already.
        if ((await head.getAttribute('aria-expanded')) !== 'true') await head.click();
        await expect(head).toHaveAttribute('aria-expanded', 'true');
        await expect(part.locator('input:visible, button:visible').nth(1)).toBeVisible();
        await expect(app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('SAVE CHANGES'))}$`, 'i') }).filter({ visible: true }).first()).toBeVisible();
        await app.check(`Pricing: ${name}`);
        await head.click();
        await expect(head).toHaveAttribute('aria-expanded', 'false');
      });
    }
    await app.page.getByRole('button', { name: app.t('Close pricing') }).first().click();
    await app.settle();
    await expect(hubRow(app, 'Gear & inventory')).toBeVisible();
  });

  test('Deputy gigs: the request from another band shows its answers', async ({ app }) => {
    await openHubPage(app, 'Sub gigs');
    await expect(app.button("I'm in", { exact: true }).first()).toBeVisible();
    await expect(app.button("I can't", { exact: true }).first()).toBeVisible();
    await app.check('Sub gigs');
    await goBack(app).catch(async () => {
      await app.page.getByRole('button', { name: app.t('Back'), exact: true }).last().click();
    });
    await expect(hubRow(app, 'Sub gigs')).toBeVisible();
  });

  test('Contracts & docs: filters and a document, never "Seen"', async ({ app }) => {
    await openHubPage(app, 'Contracts & docs');
    const docs = /Wedding performance agreement/i;
    await expect(app.page.getByRole('button', { name: docs }).first()).toBeVisible();
    // A chip on phones, the hub's tab on a tablet (U1.5 c).
    const filter = (name: string) => {
      const re = new RegExp(`^${escapeRe(app.t(name))}`, 'i');
      return app.page.getByRole('button', { name: re }).or(app.page.getByRole('tab', { name: re })).first();
    };
    await filter('RIDERS').click();
    await expect(app.page.getByRole('button', { name: /^STAGE & TECH RIDER/i }).first()).toBeVisible();
    await expect(app.page.getByRole('button', { name: /^WEDDING PERFORMANCE AGREEMENT/i })).toHaveCount(0);
    await filter('ALL').click();
    expect(await app.page.locator('body').innerText()).not.toMatch(/\bseen\b/i);
    await app.check('Contracts & docs');

    await app.page.getByRole('button', { name: /^WEDDING PERFORMANCE AGREEMENT/i }).first().click();
    await app.settle();
    expect(await app.page.locator('body').innerText()).not.toMatch(/\bseen\b/i);
    await app.check('a contract');
  });
});

test.describe('Account hub as member', () => {
  test.use({ role: 'member' });

  test('@smoke a member sees no band settings, pricing or contracts, and no invite', async ({ app }) => {
    await openHub(app);
    await expect(hubRow(app, 'Gear & inventory')).toBeVisible();
    await expect(app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Prices & quotes'))}`, 'i') })).toHaveCount(0);
    await expect(app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('BAND SETTINGS'))}$`, 'i') })).toHaveCount(0);
    await expect(app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Contracts & docs'))}`, 'i') })).toHaveCount(0);
    await app.check('Account hub (member)');

    await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Members'))} \\(\\d+\\)`) }).first().click();
    await app.settle();
    await expect(app.page.getByRole('button', { name: 'Open Marta C.' })).toBeVisible();
    await expect(app.page.getByRole('button', { name: app.t('Invite the band') })).toHaveCount(0);
    await expect(app.page.getByRole('button', { name: app.t('Add sub') })).toHaveCount(0);
    await app.check('Members (member)');

    // A member reads a bandmate's bio too.
    await app.page.getByRole('button', { name: 'Open Marta C.' }).click();
    await app.settle();
    await expect(app.page.getByText(MARTA_BIO)).toBeVisible();
    await app.check('member detail (member)');
  });
});
