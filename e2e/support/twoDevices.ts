import type { Page } from '@playwright/test';
import type { App } from '../fixtures';
import { settle } from './settle';

/** A second device of the band, in the same browser (the demo's live channel is a BroadcastChannel). */
export async function secondDevice(app: App): Promise<{ page: Page; other: App }> {
  const page = await app.page.context().newPage();
  await page.addLocatorHandler(page.getByRole('button', { name: app.t('Dismiss alert'), exact: true }), (b) => b.click());
  await page.addLocatorHandler(page.getByRole('button', { name: app.t('Close tour'), exact: true }), (b) => b.click());
  const other = {
    ...app,
    page,
    settle: () => settle(page),
    tab: async (name: string) => {
      await page.getByRole('button', { name: app.t(name), exact: true }).first().click();
      await settle(page);
    },
    button: (source: string, opts: { exact?: boolean } = {}) => page.getByRole('button', { name: app.t(source), exact: opts.exact ?? false }).filter({ visible: true }),
  } as unknown as App;
  return { page, other };
}

/** The demo user becomes a member in the shared demo database (read by tabs loaded after this). */
export const becomeMember = (app: App) =>
  app.page.evaluate(() => {
    const k = 'bw-demo-db-v7';
    const d = JSON.parse(localStorage.getItem(k) || '{}');
    for (const m of d.band_members || []) if (m.user_id === '10000001-0000-4000-8000-000000000001') m.role = 'member';
    localStorage.setItem(k, JSON.stringify(d));
  });
