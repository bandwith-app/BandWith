import { expect, type App } from '../fixtures';
import { readFaultsFromStart, setReadFaults } from './b2';

/**
 * The pop-up asks one unanswered invitation or poll. 2.0: never one that Home has listed on a row,
 * even once the person has left Home (walk L6), and one found at the start never lands on another
 * page (walk 2-L3). So it is seen as it still comes: it ARRIVES while the person is on the Calendar,
 * and Home never listed it (here: the Calendar is open before the notices are read, and what the
 * demo's quick dates let Home list is forgotten).
 * `arrive` is the live arrival, as from the server; the suite's own "close the pop-up" is off.
 */
export async function launchedOnCalendar(app: App): Promise<{ arrive: () => Promise<void> }> {
  await app.page.removeLocatorHandler(app.page.getByRole('button', { name: app.t('Dismiss alert'), exact: true }));
  await readFaultsFromStart(app, { notifications: 'empty' });
  await app.page.reload();
  await expect(app.page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await app.tab('Calendar');
  // The demo's dates come at once, so Home has listed its rows by now: a slow phone had not.
  await app.page.evaluate(() => (window as unknown as { __bwForgetHomeAsks: () => void }).__bwForgetHomeAsks());
  return {
    arrive: async () => {
      await setReadFaults(app, {});
      type Row = { read?: boolean; type: string; created_at: string };
      const rows = ((await app.readDb()).notifications as unknown as Row[])
        .filter((n) => !n.read)
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
      const ask = rows.find((n) => n.type === 'event_invite') ?? rows.find((n) => n.type === 'rehearsal_poll' || n.type === 'rehearsal_proposal');
      expect(ask, 'an unanswered invitation or poll to arrive').toBeTruthy();
      await app.page.evaluate((row) => (window as unknown as { __bwDemoArrives: (table: string, row: unknown) => void }).__bwDemoArrives('notifications', row), ask);
      // src/lib/blockedPeople.ts BLOCKS_CHANGED: the inbox is read again, with the row in it.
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
