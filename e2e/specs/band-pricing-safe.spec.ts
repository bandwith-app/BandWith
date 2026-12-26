import type { Locator } from '@playwright/test';
import { test, expect, DB_KEY, type App } from '../fixtures';
import { escapeRe } from '../support/flows';
import { openHub } from '../support/hub';
import { expectHealthy } from '../support/health';

/**
 * The band's price list is safe (urgent 12-20, cases 130 and 131).
 *
 * 130: when the band's prices can't be read (weak signal, no copy on this
 * device) Pricing showed the app's defaults (EUR, 250 a musician, 21 % VAT, no
 * bank account) as the band's, and Save replaced the real list, bank details
 * and signature with them. The same when only the band's name or logo was
 * changed in Edit band details. Now nothing is saved until the real prices are
 * loaded: "Couldn't load your prices." with Try again.
 * 131: "Reset to recommended defaults" also wiped currency, tax, bank account,
 * signer, contacts. Now only rates and services go back to the defaults.
 *
 * The read is made to fail (or answer late) with the demo client's e2e-only
 * hook, bw-e2e-rpc-faults: the save itself still works, as on a weak signal.
 */

type Pricing = Record<string, unknown>;
const PRICES_FAILED = "Couldn't load your prices.";
const RESET_QUESTION = 'Reset rates and services to the recommended defaults? Currency, tax, payment and band details stay as they are.';

const shot = async (app: App, name: string) => {
  const dir = process.env.BW_SHOTS_DIR;
  if (!dir) return;
  await app.page.waitForTimeout(500);
  await app.page.screenshot({ path: `${dir}/${test.info().project.name}-${name}.png` });
};

const pricingOf = async (app: App): Promise<Pricing> => (((await app.readDb()).bands[0] as { pricing_settings: Pricing }).pricing_settings);
const bandOf = async (app: App) => (await app.readDb()).bands[0] as { name: string; logo_url: string | null; pricing_settings: Pricing };

/**
 * The band's private data (bw_band_private) fails or answers `ms` late. No copy of the prices on
 * this device, unless `keepCopy` (the copy the app cached when it last read them).
 */
const setPriceListRead = (app: App, fault: 'fail' | number | null, opts: { keepCopy?: boolean } = {}) =>
  app.page.evaluate(
    ({ f, keepCopy }) => {
      if (f === null) localStorage.removeItem('bw-e2e-rpc-faults');
      else localStorage.setItem('bw-e2e-rpc-faults', JSON.stringify({ bw_band_private: f }));
      if (!keepCopy) for (const k of Object.keys(localStorage)) if (k.startsWith('bandwith_pricing_settings_')) localStorage.removeItem(k);
    },
    { f: fault, keepCopy: !!opts.keepCopy },
  );

/** The Pricing sheet. On wide screens a hub page with its own Save changes stays open under it. */
const sheet = (app: App) =>
  app.page
    .locator('.bw-pane-detail')
    .filter({ has: app.page.getByRole('heading', { name: new RegExp(`^${escapeRe(app.t('Prices & quotes'))}$`, 'i') }) });
const saveChanges = (app: App) =>
  sheet(app).getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Save changes'))}$`, 'i') });
const savedButton = (app: App) => sheet(app).getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Saved'))}$`, 'i') });
const pricesAlert = (app: App) => sheet(app).getByRole('alert').filter({ hasText: app.t(PRICES_FAILED) });

type Fold = { foldBand?: { top: number; bottom: number } } | null;

/**
 * Shows the step's region (its first part leads) and checks the page's health. In Laptop pose
 * the sheet's own scroller rests the region just under the fold (or, when it can't scroll that
 * far, just over it), and only the region is checked against the fold: rows elsewhere in the
 * sheet change height with the language and are not part of the step. Narrowed for this sheet:
 * at its scroll limit a field above the reset question lands on the fold (de/fr/pt/es/it).
 */
async function restOffTheFold(app: App, duo: Fold, where: string, shotName: string, parts: Locator[]) {
  const fold = duo?.foldBand;
  if (!fold) {
    await parts[0].evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await shot(app, shotName);
    await app.check(where);
    return;
  }
  await parts[0].evaluate((el, f) => {
    let scroller = el.parentElement;
    while (scroller && !(/(auto|scroll)/.test(getComputedStyle(scroller).overflowY) && scroller.scrollHeight > scroller.clientHeight)) {
      scroller = scroller.parentElement;
    }
    if (!scroller) return;
    scroller.scrollBy({ top: el.getBoundingClientRect().top - (f.bottom + 16), behavior: 'instant' });
    const r = el.getBoundingClientRect();
    if (r.top < f.bottom) scroller.scrollBy({ top: r.bottom - (f.top - 16), behavior: 'instant' });
  }, fold);
  await shot(app, shotName);
  for (const part of parts) {
    const box = (await part.boundingBox())!;
    expect(box.y >= fold.bottom || box.y + box.height <= fold.top, `${await part.evaluate((el) => el.textContent || el.getAttribute('placeholder'))} off the fold`).toBe(true);
  }
  await expectHealthy(app.page, where, { foldBand: null });
}

async function openPricing(app: App) {
  await openHub(app);
  await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Prices & quotes'))}`, 'i') }).first().click();
  await expect(app.page.getByRole('button', { name: app.t('Close pricing') }).first()).toBeVisible();
}

const BANK = {
  currency: 'USD',
  default_vat_rate: 0,
  bank_account_number: '000123456789',
  bank_routing_number: '110000000',
  stripe_payment_link: 'https://buy.stripe.com/test_velvetstatic',
};

test.describe('Band pricing is never saved over with defaults (130)', () => {
  /** A rate of the band's own: the app's default is 250. */
  const ownRate = (app: App) =>
    app.editDb((d) => {
      (d.bands[0] as { pricing_settings: Pricing }).pricing_settings.base_musician_rate = 333;
    });

  test('@smoke a price list that could not be read shows an error and Try again, and cannot be saved', async ({ app }) => {
    await ownRate(app);
    const before = await pricingOf(app);
    await setPriceListRead(app, 'fail');
    await app.open();
    await openPricing(app);

    await expect(pricesAlert(app)).toBeVisible();
    await expect(sheet(app).getByRole('button', { name: app.t('Try again'), exact: true })).toBeVisible();
    await expect(saveChanges(app)).toBeDisabled();
    // The app's defaults are not shown as the band's.
    await expect(sheet(app).getByLabel(app.t('Default fee per musician'))).toHaveCount(0);
    await shot(app, 'urg130-could-not-load');
    await app.check('Pricing, prices could not be read');
    expect(await pricingOf(app)).toEqual(before);

    // The connection is back: Try again brings the band's own prices, as saved. Nothing changed yet: nothing to save.
    await setPriceListRead(app, null);
    await sheet(app).getByRole('button', { name: app.t('Try again'), exact: true }).click();
    await expect(pricesAlert(app)).toHaveCount(0);
    const fee = sheet(app).getByLabel(app.t('Default fee per musician'));
    await expect(fee).toHaveValue('333');
    await expect(saveChanges(app)).toBeDisabled();
    // A change is saved, and the rest of the list stays the band's.
    await fee.fill('410');
    await expect(saveChanges(app)).toBeEnabled();
    await saveChanges(app).click();
    await expect(savedButton(app)).toBeVisible();
    expect(await pricingOf(app)).toMatchObject({ ...BANK, base_musician_rate: 410 });
  });

  test('no Save while the price list is still loading', async ({ app }) => {
    await ownRate(app);
    const before = await pricingOf(app);
    await setPriceListRead(app, 6000);
    await openPricing(app);
    await expect(sheet(app).getByText(app.t('Loading your price list…'))).toBeVisible();
    await expect(saveChanges(app)).toBeDisabled();
    await shot(app, 'urg130-loading');
    await saveChanges(app).click({ force: true }).catch(() => {});
    expect(await pricingOf(app)).toEqual(before);
    // Loaded: the band's own prices, and Save is back for a change.
    const fee = sheet(app).getByLabel(app.t('Default fee per musician'));
    await expect(fee).toHaveValue('333', { timeout: 15_000 });
    await setPriceListRead(app, null);
    await fee.fill('410');
    await expect(saveChanges(app)).toBeEnabled();
    await saveChanges(app).click();
    await expect(savedButton(app)).toBeVisible();
    expect(await pricingOf(app)).toMatchObject({ ...BANK, base_musician_rate: 410 });
  });
});

// Review of 130: the copy of the prices this device cached counted as the band's own when the
// read failed, and Save wrote all of it back. Save now reads the band's prices again and
// applies only what was changed here.
test.describe('A copy of the prices on this device is never saved back whole (130)', () => {
  const NEW_ACCOUNT = '000999888777';
  const fee = (app: App) => sheet(app).getByLabel(app.t('Default fee per musician'));

  /** This device has the band's prices cached; another device then changes the bank account; this device can't read it. */
  const staleCopy = async (app: App) => {
    await setPriceListRead(app, 'fail', { keepCopy: true });
    await app.editDb((d) => {
      (d.bands[0] as { pricing_settings: Pricing }).pricing_settings.bank_account_number = NEW_ACCOUNT;
    });
    await openPricing(app);
    await expect(fee(app)).toBeVisible();
    await fee(app).fill('400');
  };

  test('another device changed the bank account: one rate edited here keeps the new account', async ({ app }) => {
    await staleCopy(app);
    // The connection is back by the time of Save.
    await setPriceListRead(app, null, { keepCopy: true });
    await saveChanges(app).click();
    await expect(savedButton(app)).toBeVisible();
    expect(await pricingOf(app)).toMatchObject({ ...BANK, bank_account_number: NEW_ACCOUNT, base_musician_rate: 400 });
  });

  test('@smoke the read at Save fails: nothing is written and the edit stays', async ({ app }) => {
    await staleCopy(app);
    const before = await pricingOf(app);
    await saveChanges(app).click();
    await expect(pricesAlert(app)).toBeVisible();
    await shot(app, 'urg130-save-could-not-read');
    await app.check('Pricing, Save could not read the prices');
    expect(await pricingOf(app)).toEqual(before);
    await expect(fee(app)).toHaveValue('400');

    await setPriceListRead(app, null, { keepCopy: true });
    await sheet(app).getByRole('button', { name: app.t('Try again'), exact: true }).click();
    await expect(savedButton(app)).toBeVisible();
    await expect(pricesAlert(app)).toHaveCount(0);
    expect(await pricingOf(app)).toMatchObject({ bank_account_number: NEW_ACCOUNT, base_musician_rate: 400 });
  });
});

test.describe('Edit band details leaves the price list alone when it cannot be read (130)', () => {
  const editBand = async (app: App) => {
    await openHub(app);
    const band = app.page.getByRole('region', { name: app.t('Current band') });
    await band.getByRole('button', { name: app.t('Edit band details'), exact: true }).click();
    const form = app.page.getByRole('form', { name: app.t('Edit band details') });
    await expect(form.getByRole('button', { name: app.t('Save changes') })).toBeVisible();
    await expect.poll(() => form.evaluate((f) => f.getAnimations({ subtree: true }).length)).toBe(0);
    await app.settle();
    return form;
  };

  test('a name change saves the name and writes nothing into the price list', async ({ app }) => {
    const before = await pricingOf(app);
    await setPriceListRead(app, 'fail');
    await app.open();
    const form = await editBand(app);
    await form.locator('#hub-band-name').fill('Velvet Static NYC');
    await form.getByRole('button', { name: app.t('Save changes') }).click();
    await expect(form).toBeHidden({ timeout: 15_000 });
    await expect.poll(async () => (await bandOf(app)).name).toBe('Velvet Static NYC');
    expect(await pricingOf(app)).toEqual(before);
  });

  test('@smoke a logo change waits for the prices: Couldn\'t load your prices, then Try again saves only the logo', async ({ app }) => {
    const LOGO =
      'data:image/svg+xml;utf8,' +
      encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#0A0A0A"/></svg>');
    await app.page.evaluate(
      ({ k, logo }) => {
        const d = JSON.parse(localStorage.getItem(k) || '{}');
        d.bands[0].logo_url = logo;
        localStorage.setItem(k, JSON.stringify(d));
      },
      { k: DB_KEY, logo: LOGO },
    );
    const before = await pricingOf(app);
    await setPriceListRead(app, 'fail');
    await app.open();
    const form = await editBand(app);
    await form.getByRole('button', { name: app.t('Remove logo'), exact: true }).click();
    await form.getByRole('button', { name: app.t('Save changes') }).click();

    await expect(form.getByRole('alert').filter({ hasText: app.t(PRICES_FAILED) })).toBeVisible();
    await expect(form.getByRole('button', { name: app.t('Try again'), exact: true })).toBeVisible();
    await shot(app, 'urg130-hub-could-not-load');
    await app.check('Edit band details, prices could not be read');
    // Nothing written: the logo is still on the band, the prices are untouched.
    expect((await bandOf(app)).logo_url).toBe(LOGO);
    expect(await pricingOf(app)).toEqual(before);

    await setPriceListRead(app, null);
    await form.getByRole('button', { name: app.t('Try again'), exact: true }).click();
    await expect(form).toBeHidden({ timeout: 15_000 });
    await expect.poll(async () => (await bandOf(app)).logo_url ?? null).toBeNull();
    const after = await pricingOf(app);
    expect(after).toMatchObject({ ...BANK, band_logo_url: '' });
  });
});

test('@smoke 131 Reset to recommended defaults resets rates and services only', async ({ app, duo }) => {
  await app.editDb((d) => {
    Object.assign((d.bands[0] as { pricing_settings: Pricing }).pricing_settings, {
      base_musician_rate: 333,
      signer_name: 'Leo M.',
      signature_url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      tax_vat_id: '12-3456789',
      contact_phone: '+1 917 555 0101',
      contact_email: 'booking@velvetstatic.example',
      band_origin_address: '48 Ingraham St, Brooklyn, NY',
      default_payment_terms: '30% deposit, balance on the day',
    });
  });
  await openPricing(app);
  await sheet(app).getByRole('button', { name: app.t('Reset to recommended defaults') }).click();
  const question = sheet(app).getByText(app.t(RESET_QUESTION));
  await expect(question).toBeVisible();
  const confirm = sheet(app).getByRole('button', { name: app.t('Confirm reset') });
  await restOffTheFold(app, duo, 'Pricing, reset question', 'urg131-question', [question, confirm]);
  await confirm.click();
  await saveChanges(app).click();
  await expect(savedButton(app)).toBeVisible();

  const after = await pricingOf(app);
  // Rates and services: back to the defaults.
  expect(after.base_musician_rate).toBe(250);
  // Everything else: as it was.
  expect(after).toMatchObject({
    ...BANK,
    country: 'US',
    bank_account_holder: 'Velvet Static LLC',
    signer_name: 'Leo M.',
    tax_vat_id: '12-3456789',
    contact_phone: '+1 917 555 0101',
    contact_email: 'booking@velvetstatic.example',
    band_origin_address: '48 Ingraham St, Brooklyn, NY',
    default_payment_terms: '30% deposit, balance on the day',
  });
  expect(String(after.signature_url)).toMatch(/^data:image\/png/);
  await app.page.getByRole('button', { name: app.t('Close pricing') }).filter({ visible: true }).first().click();
  await expect(sheet(app)).toHaveCount(0);
});

// Review 5 of 130: a saved price list with no starting point of its own shows the band's home
// base only as a hint (it may have been cleared on purpose), and Save never writes it back.
test('@smoke a saved price list with no home base shows the band\'s as a hint and never writes it', async ({ app, duo }) => {
  await app.editDb((d) => {
    Object.assign((d.bands[0] as { pricing_settings: Pricing }).pricing_settings, { band_origin_address: '', base_musician_rate: 333 });
  });
  await openPricing(app);
  await sheet(app).getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Travel & sound'))}`, 'i') }).click();
  const field = sheet(app).getByPlaceholder(app.t('City or rehearsal studio'));
  const hint = sheet(app).getByText(app.t("Band's home base: {address}", { address: '48 Ingraham St, Brooklyn, NY' }));
  await expect(hint).toBeVisible();
  await expect(field).toHaveValue('');
  // The tab as it opens, with the page-wide fold check (no other test covers this tab in Laptop pose).
  await app.check('Pricing: Travel & sound');
  // The home base card (the hint's parent) holds both and leads.
  const region = hint.locator('xpath=..');
  await restOffTheFold(app, duo, 'Pricing, home base hint', 'urg130-home-base-hint', [region, field, hint]);
  // The hint is no change: nothing to save. Another change on the same tab is saved without it.
  await expect(saveChanges(app)).toBeDisabled();
  const radius = sheet(app).getByLabel(app.t('Free local radius in miles')).or(sheet(app).getByLabel(app.t('Free local radius in km')));
  await radius.fill('25');
  await saveChanges(app).click();
  await expect(savedButton(app)).toBeVisible();
  // 25 miles or 25 km, as this device counts.
  expect([40.2, 25]).toContain((await pricingOf(app)).free_travel_radius_km);
  expect((await pricingOf(app)).band_origin_address || '').toBe('');
  await expect(field).toHaveValue('');
  await expect(hint).toBeVisible();
  await app.page.getByRole('button', { name: app.t('Close pricing') }).filter({ visible: true }).first().click();
  await expect(sheet(app)).toHaveCount(0);
});
