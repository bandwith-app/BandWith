import { test, expect, type App } from '../fixtures';
import { escapeRe } from '../support/flows';
import { goBack, hubRow, openHub, openHubPage } from '../support/hub';

/**
 * The Account hub (Settings) and its pages: Members, Pricing (every tab),
 * Deputy gigs, Contracts & docs. Members see only what is theirs.
 */

const MARTA_BIO = 'Drummer for 12 years, funk and soul. Also plays percussion.';
const PRICING_TABS = ['LINEUP & RATES', 'SETS & ADD-ONS', 'TRAVEL & SOUND', 'RULES & TAX', 'BRANDING & PAYMENT'];
const pricingTab = (app: App, label: string) =>
  app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t(label))}(\\s+\\d+)?$`, 'i') }).first();

test.describe('Account hub as admin', () => {
  test('@smoke the hub lists identity, band, band assets and app settings', async ({ app }) => {
    await openHub(app);
    for (const row of ['Sub gigs', 'Repertoire', 'Gear & inventory', 'Contracts & docs', 'To-do lists']) {
      await expect(hubRow(app, row), row).toBeVisible();
    }
    await expect(app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Members'))} \\(\\d+\\)`) }).first()).toBeVisible();
    await expect(app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('PRICING, FEES & SERVICES'))}`, 'i') }).first()).toBeVisible();
    await app.check('Account hub');
  });

  test('Members: the list opens a member and comes back', async ({ app }) => {
    await openHub(app);
    await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Members'))} \\(\\d+\\)`) }).first().click();
    await app.settle();
    await expect(app.page.getByRole('button', { name: 'Open Marta C.' })).toBeVisible();
    await expect(app.page.getByRole('button', { name: app.t('Invite member') }).first()).toBeVisible();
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

  test('Pricing: every tab opens, healthy, and shows Save changes', async ({ app }) => {
    await openHub(app);
    await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('PRICING, FEES & SERVICES'))}`, 'i') }).first().click();
    await app.settle();
    for (const tab of PRICING_TABS) {
      await test.step(tab, async () => {
        await pricingTab(app, tab).click();
        await expect(pricingTab(app, tab)).toHaveAttribute('aria-pressed', 'true');
        for (const other of PRICING_TABS.filter((o) => o !== tab)) {
          await expect(pricingTab(app, other)).toHaveAttribute('aria-pressed', 'false');
        }
        await expect(app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('SAVE CHANGES'))}$`, 'i') }).first()).toBeVisible();
        await app.check(`Pricing: ${tab}`);
      });
    }
    await app.page.getByRole('button', { name: app.t('Close pricing') }).first().click();
    await app.settle();
    await expect(hubRow(app, 'Gear & inventory')).toBeVisible();
  });

  test('Deputy gigs: the request from another band shows its answers', async ({ app }) => {
    await openHubPage(app, 'Sub gigs');
    await expect(app.button('YES').first()).toBeVisible();
    await expect(app.button("NO, I CAN'T").first()).toBeVisible();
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
    await expect(app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('PRICING, FEES & SERVICES'))}`, 'i') })).toHaveCount(0);
    await expect(app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('BAND SETTINGS'))}$`, 'i') })).toHaveCount(0);
    await expect(app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Contracts & docs'))}`, 'i') })).toHaveCount(0);
    await app.check('Account hub (member)');

    await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Members'))} \\(\\d+\\)`) }).first().click();
    await app.settle();
    await expect(app.page.getByRole('button', { name: 'Open Marta C.' })).toBeVisible();
    await expect(app.page.getByRole('button', { name: app.t('Invite member') })).toHaveCount(0);
    await expect(app.page.getByRole('button', { name: app.t('Add sub') })).toHaveCount(0);
    await app.check('Members (member)');

    // A member reads a bandmate's bio too.
    await app.page.getByRole('button', { name: 'Open Marta C.' }).click();
    await app.settle();
    await expect(app.page.getByText(MARTA_BIO)).toBeVisible();
    await app.check('member detail (member)');
  });
});
