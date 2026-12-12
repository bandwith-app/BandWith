import { test, expect } from '../fixtures';

/**
 * The quiet band reminder email (migration 230) has a button per step:
 * `/?go=invite|gig|setlist&band=<id>`. Opening one lands signed in on that
 * step in that band: Band members (to invite), the new gig form, the
 * repertoire (to build a setlist). The link leaves the address bar, so a
 * reload opens Home.
 */
const BAND = '10000064-0000-4000-8000-000000000100'; // the demo band (src/lib/demo/seed.ts IDS.band)

test('@smoke Email buttons open their step: invite, add a gig, build a setlist', async ({ app }) => {
  await app.open(`/?go=invite&band=${BAND}`);
  await expect(app.page.getByRole('heading', { name: app.t('Band members') }).filter({ visible: true }).first()).toBeVisible();
  expect(new URL(app.page.url()).search).toBe('');
  await app.check('email: invite');

  await app.open(`/?go=gig&band=${BAND}`);
  await expect(app.page.getByRole('button', { name: app.t('Close gig wizard'), exact: true }).filter({ visible: true }).first()).toBeVisible();
  await app.check('email: new gig');

  await app.open(`/?go=setlist&band=${BAND}`);
  await expect(app.page.getByTestId('rep-song-row').filter({ visible: true }).first()).toBeVisible();
  await app.check('email: repertoire');

  // Used once: a reload is just Home.
  await app.page.reload();
  await app.settle();
  await expect(app.page.getByTestId('rep-song-row').filter({ visible: true })).toHaveCount(0);
});
