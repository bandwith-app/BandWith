import { test, expect, DB_KEY } from '../fixtures';
import { openHub } from '../support/hub';

/**
 * Band details › "Remove logo" then Save (12-06): the logo stayed. The save
 * sent no logo at all, which keeps the old one. Removing takes it off the
 * band: the initials show in the band's card at once, and after a fresh
 * start in the Account hub and in the band switcher.
 */
const LOGO =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#0A0A0A"/><circle cx="32" cy="32" r="18" fill="#D5FB46"/></svg>');

test('@smoke Band details: Remove logo then Save brings the initials back everywhere', async ({ app }) => {
  // The band of the demo gets a logo, as if an admin had uploaded one.
  const bandName = await app.page.evaluate(
    ({ k, logo }) => {
      const d = JSON.parse(localStorage.getItem(k) || '{}');
      const band = (d.bands as { name: string; logo_url?: string | null }[])[0];
      band.logo_url = logo;
      localStorage.setItem(k, JSON.stringify(d));
      return band.name;
    },
    { k: DB_KEY, logo: LOGO },
  );
  await app.page.reload();
  await openHub(app);
  const band = app.page.getByRole('region', { name: app.t('Current band') });
  await expect(band.locator('img').first()).toBeVisible();

  await band.getByRole('button', { name: app.t('Edit band details'), exact: true }).click();
  const form = band.locator('form');
  await expect(form.getByRole('button', { name: app.t('Save details') })).toBeVisible();
  // The form has finished opening and has come into view (its height animates, then it scrolls):
  // a tap sent while it still moves can miss its button.
  await expect.poll(() => form.evaluate((f) => f.getAnimations({ subtree: true }).length)).toBe(0);
  await app.settle();
  await form.getByRole('button', { name: app.t('Remove logo'), exact: true }).click();
  await expect(form.getByRole('button', { name: app.t('Remove logo'), exact: true })).toHaveCount(0);
  await form.getByRole('button', { name: app.t('Save details') }).click();
  await expect(form).toBeHidden({ timeout: 15_000 });

  // Saved: no logo on the band, and its card shows the initials.
  await expect
    .poll(() =>
      app.page.evaluate(
        ({ k, name }) => (JSON.parse(localStorage.getItem(k) || '{}').bands as { name: string; logo_url?: string | null }[]).find((b) => b.name === name)?.logo_url ?? null,
        { k: DB_KEY, name: bandName },
      ),
    )
    .toBeNull();
  await expect(band.locator('img')).toHaveCount(0);
  await app.check('Account hub, band logo removed');

  // A fresh start: still the initials, in the hub and in the switcher.
  await app.page.reload();
  const switchBand = app.page.getByRole('button', { name: new RegExp(app.t('Switch band')) }).filter({ visible: true }).first();
  if (await switchBand.count()) {
    await switchBand.click();
    const switcher = app.page.getByRole('dialog', { name: app.t('Your bands') });
    await expect(switcher).toBeVisible();
    await expect(switcher.locator('img')).toHaveCount(0);
    await app.page.keyboard.press('Escape');
    await expect(switcher).toBeHidden();
  }
  await openHub(app);
  await expect(app.page.getByRole('region', { name: app.t('Current band') }).locator('img')).toHaveCount(0);
});
