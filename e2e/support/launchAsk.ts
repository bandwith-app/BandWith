import { expect, type App } from '../fixtures';
import { readFaultsFromStart, setReadFaults } from './b2';

/**
 * The pop-up at launch asks one unanswered invitation or poll. 2.0: never one that is already on a
 * row of Home, its answers in sight. So it is seen where the row can't be: here, with the Calendar
 * open before the notices are read (a slow phone).
 * `arrive` reads them, as on the app's own refresh; the suite's own "close the pop-up" is off.
 */
export async function launchedOnCalendar(app: App): Promise<{ arrive: () => Promise<void> }> {
  await app.page.removeLocatorHandler(app.page.getByRole('button', { name: app.t('Dismiss alert'), exact: true }));
  await readFaultsFromStart(app, { notifications: 'empty' });
  await app.page.reload();
  await expect(app.page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await app.tab('Calendar');
  return {
    arrive: async () => {
      await setReadFaults(app, {});
      // src/lib/blockedPeople.ts BLOCKS_CHANGED: the inbox is read again.
      await app.page.evaluate(() => window.dispatchEvent(new CustomEvent('bw:blocks-changed')));
    },
  };
}

/** The invitation's pop-up, up and waiting. */
export async function waitingInvite(app: App) {
  const { arrive } = await launchedOnCalendar(app);
  await arrive();
  const popup = app.page.getByRole('alertdialog').filter({ has: app.page.getByRole('button', { name: app.t('Dismiss alert'), exact: true }) });
  await expect(popup).toBeVisible({ timeout: 20_000 });
  return popup;
}
