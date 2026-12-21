import { test, expect, type App } from '../fixtures';
import { escapeRe, eventOption, openEventHere, SEED } from '../support/flows';
import { openHub, hubRow } from '../support/hub';

/**
 * Block 8, "Notice screens" (feedback 12-20): what the notices say is true.
 *
 * - 229: Inbox "Clear all" keeps what waits for my answer (gig invitations,
 *   polls): the question says so, and after it "3 cleared. 2 still need your
 *   answer." above the rows that stayed.
 * - 230: on the web (no push there) Settings › Notifications and the hub row
 *   say "Email on", with "Push works in the phone app." and no Push switch.
 * - 247: the live pack's Remind shows only when it can work: "Remind from
 *   <day>" more than 7 days before the gig, "Reminded at <time>" after one.
 * - 288: a member's no and the admins' notice go together: when the notice
 *   fails the member reads "Your answer is saved. Marta wasn't told yet." with
 *   Try again, never the green "You dropped out of this event.".
 *
 * Each test leaves a screenshot of the screen it checks (CI artifacts).
 */

const shot = (app: App, name: string) => app.page.screenshot({ path: test.info().outputPath(`${name}.png`) });

const bell = (app: App) =>
  app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Notifications'))}(,|$)`) }).filter({ visible: true }).first();

/** Opens a gig as its notification would (any distance in the calendar). */
async function openGig(app: App, eventId: string) {
  await app.page.evaluate((id) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'event', eventId: id } })), eventId);
  await app.settle();
}

/** A calendar date `days` from the browser's today, as the seed writes it. */
const dayFromToday = (app: App, days: number) =>
  app.page.evaluate((n) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, days);

test.describe('229: Clear all keeps what waits for my answer', () => {
  test.use({ role: 'admin' });

  test('@smoke the invitation and the poll stay, and the inbox says so', async ({ app }) => {
    await app.editDb((db, { me }) => {
      const wedding = db.events.find((e) => e.title === SEED.wedding)!;
      const poll = (db.rehearsal_polls as Array<{ id: string }>)[0];
      const at = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
      const row = (id: string, type: string, title: string, data: Record<string, unknown>, min: number) => ({
        id, user_id: me, band_id: wedding.band_id, type, title, body: '', data, read: false, priority: 'normal',
        reference_id: null, reference_type: null, created_at: at(min), archived: false, read_at: null,
      });
      db.notifications = [
        ...db.notifications.filter((n) => n.user_id !== me),
        row('e2e22900-0000-4000-8000-000000000001', 'event_update', 'Load-in moved to 5 PM', { event_id: wedding.id }, 1),
        row('e2e22900-0000-4000-8000-000000000002', 'event_update', 'Setlist updated', { event_id: wedding.id }, 3),
        row('e2e22900-0000-4000-8000-000000000003', 'event_update', 'Parking in the back courtyard', { event_id: wedding.id }, 5),
        row('e2e22900-0000-4000-8000-000000000004', 'event_invite', `Gig invitation: ${SEED.wedding}`, { event_id: wedding.id, event_title: SEED.wedding, event_type: 'gig', requires_rsvp: true }, 30),
        row('e2e22900-0000-4000-8000-000000000005', 'rehearsal_poll', 'Vote on rehearsal dates', { poll_id: poll.id }, 40),
      ];
    });

    await bell(app).click();
    await expect(app.page.getByRole('button', { name: app.t('Close notifications'), exact: true }).first()).toBeVisible();
    await app.settle();
    await app.page.getByRole('button', { name: app.t('Clear all notifications'), exact: true }).filter({ visible: true }).first().click();
    const ask = app.page.getByRole('alertdialog').filter({ visible: true }).last();
    await expect(ask).toContainText(
      app.t("This removes {count} notifications from your list. Gig invitations and polls that still need your answer stay. You can't undo this.", { count: 3 }),
    );
    await app.settle();
    await shot(app, '229-confirm');
    await ask.getByRole('button', { name: app.t('Clear all'), exact: true }).click();
    await expect(ask).toBeHidden();

    const summary = `${app.t('{count} cleared.', { count: 3 })} ${app.t('{count} still need your answer.', { count: 2 })}`;
    await expect(app.page.getByText(summary, { exact: true }).filter({ visible: true }).first()).toBeVisible();
    await expect(app.page.getByText(`Gig invitation: ${SEED.wedding}`).filter({ visible: true }).first()).toBeVisible();
    await expect(app.page.getByText('Vote on rehearsal dates').filter({ visible: true }).first()).toBeVisible();
    await expect(app.page.getByText('Load-in moved to 5 PM')).toHaveCount(0);
    await app.settle();
    await shot(app, '229-after-clear');

    // Saved: only the two that wait are left.
    await expect
      .poll(async () => (await app.readDb()).notifications.filter((n) => n.user_id === '10000001-0000-4000-8000-000000000001').map((n) => n.type).sort())
      .toEqual(['event_invite', 'rehearsal_poll']);
  });
});

test.describe('230: on the web, notifications say only what works here', () => {
  test.use({ role: 'admin' });

  test('@smoke the hub row and Settings › Notifications read "Email on", push is in the phone app', async ({ app }) => {
    await openHub(app);
    const row = hubRow(app, 'Notifications');
    await expect(row).toContainText(app.t('Email on'));
    await expect(row).not.toContainText(app.t('Push and email on'));
    await row.click();
    await app.settle();
    const status = app.page.getByRole('status').filter({ hasText: app.t('Email on') }).filter({ visible: true }).first();
    await expect(status).toBeVisible();
    await expect(app.page.getByText(app.t('Push works in the phone app.'), { exact: true }).filter({ visible: true }).first()).toBeVisible();
    await expect(app.page.getByRole('switch', { name: app.t('Push notifications'), exact: true })).toHaveCount(0);
    await expect(app.page.getByRole('switch', { name: app.t('Email notifications'), exact: true }).filter({ visible: true }).first()).toBeVisible();
    await app.settle();
    await shot(app, '230-settings-notifications');
  });
});

test.describe('247: Remind appears only when it can work', () => {
  test.use({ role: 'admin' });

  /** The gig with Leo and one more ready, on `days` from today. */
  async function gigIn(app: App, days: number) {
    const date = await dayFromToday(app, days);
    let id = '';
    await app.editDb((db) => {
      const ev = db.events.find((e) => e.title === SEED.gigToday)!;
      id = String(ev.id);
      ev.event_date = date;
      const users = (db.event_members as Array<{ event_id: string; user_id: string; status: string }>)
        .filter((m) => m.event_id === ev.id && m.status !== 'declined')
        .map((m) => m.user_id)
        .slice(0, 2);
      (db as Record<string, unknown[]>).live_pack_status = users.map((u, i) => ({
        event_id: ev.id, user_id: u, device_id: `device-${i}`, version: 'v1', downloaded_at: new Date().toISOString(),
      }));
    });
    return { id, date };
  }

  async function openReadiness(app: App, eventId: string) {
    await openGig(app, eventId);
    const ready = app.t('Offline: {n} of {m} members ready', { n: '§', m: '¤' });
    const [pre, mid] = ready.split('§');
    const row = app.page
      .getByRole('button', { name: new RegExp(`^${escapeRe(pre)}2${escapeRe(mid.split('¤')[0])}\\d+`) })
      .filter({ visible: true })
      .first();
    await row.scrollIntoViewIfNeeded();
    await row.click();
    return row;
  }

  test('@smoke 27 days before: "Remind from <day>", no button that can only fail', async ({ app }) => {
    const { id, date } = await gigIn(app, 27);
    await openReadiness(app, id);
    const from = await app.page.evaluate((d) => {
      const day = new Date(`${d}T12:00:00`);
      day.setDate(day.getDate() - 7);
      return day.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    }, date);
    const early = app.page.getByText(app.t('Remind from {date}', { date: from }), { exact: true }).filter({ visible: true }).first();
    await early.scrollIntoViewIfNeeded();
    await expect(early).toBeVisible();
    await expect(app.page.getByRole('button', { name: app.t('Remind {name}', { name: 'Lena P.' }), exact: true })).toHaveCount(0);
    await expect(app.page.getByText(app.t('Try again'), { exact: true })).toHaveCount(0);
    await app.settle();
    await shot(app, '247-remind-from');
  });

  test('3 days before: Remind, then "Reminded at <time>", still so when the gig is opened again', async ({ app }) => {
    const { id } = await gigIn(app, 3);
    await openReadiness(app, id);
    const remind = app.page.getByRole('button', { name: app.t('Remind {name}', { name: 'Lena P.' }), exact: true }).filter({ visible: true }).first();
    await remind.scrollIntoViewIfNeeded();
    await remind.click();
    const done = app.page.getByText(new RegExp(`^${escapeRe(app.t('Reminded at {time}', { time: '§' })).replace('§', '\\d{1,2}(:\\d{2})? [AP]M')}$`)).filter({ visible: true }).first();
    await expect(done).toBeVisible();
    await app.settle();
    await shot(app, '247-reminded');

    await app.page.reload();
    await app.settle();
    await openReadiness(app, id);
    await expect(done).toBeVisible();
    await expect(app.page.getByRole('button', { name: app.t('Remind {name}', { name: 'Lena P.' }), exact: true })).toHaveCount(0);
  });
});

test.describe('288: a member drops out, and the admins are told, or the member knows', () => {
  test.use({ role: 'member' });

  test("@smoke the notice fails: \"Marta wasn't told yet\" with Try again, then the green message once she is", async ({ app }) => {
    await app.editDb((db, { me }) => {
      const ev = db.events.find((e) => e.title === SEED.wedding)!;
      // Leo said yes to the wedding: Options › Drop out is the way out.
      for (const m of db.event_members) if (m.event_id === ev.id && m.user_id === me) m.status = 'confirmed';
      // Marta runs the band with Leo out of the admin role: she is the one to tell.
      const marta = db.profiles.find((p) => String(p.full_name).startsWith('Marta'))!;
      for (const m of db.band_members) if (m.user_id === marta.id) m.role = 'admin';
      db.notifications = db.notifications.filter((n) => n.type !== 'event_invite');
    });
    const marta = (await app.readDb()).profiles.find((p) => String(p.full_name).startsWith('Marta'))!.id as string;
    const notices = async () => (await app.readDb()).notifications.filter((n) => n.user_id === marta && n.type === 'member_dropped_out').length;

    await app.tab('Calendar');
    await openEventHere(app, SEED.wedding);
    // The admins' notice can't be saved (no signal for it, a refusal…).
    await app.page.evaluate(() => {
      (window as unknown as { __bwDemoWrites?: Record<string, string> }).__bwDemoWrites = { notifications: 'fail' };
    });
    await eventOption(app, 'Drop out of this gig');
    await app.page.getByRole('dialog', { name: app.t('Drop out?') }).getByRole('button', { name: app.t('Confirm drop'), exact: true }).click();

    const notTold = app.page.getByText(app.t("Your answer is saved. {name} wasn't told yet.", { name: 'Marta' }), { exact: true }).filter({ visible: true }).first();
    await expect(notTold).toBeVisible();
    await expect(app.page.getByText(app.t('You dropped out of this event.'))).toHaveCount(0);
    // The answer itself is saved; Marta has nothing yet.
    const db = await app.readDb();
    const wedding = db.events.find((e) => e.title === SEED.wedding)!;
    expect(db.event_members.find((m) => m.event_id === wedding.id && m.user_id === '10000001-0000-4000-8000-000000000001')?.status).toBe('declined');
    expect(await notices()).toBe(0);
    await app.settle();
    await shot(app, '288-not-told');

    await app.page.evaluate(() => {
      (window as unknown as { __bwDemoWrites?: Record<string, string> }).__bwDemoWrites = {};
    });
    await app.page.getByRole('button', { name: app.t('Try again'), exact: true }).filter({ visible: true }).first().click();
    await expect(app.page.getByText(app.t('You dropped out of this event.'), { exact: true }).filter({ visible: true }).first()).toBeVisible();
    await expect.poll(notices).toBe(1);
    await app.settle();
    await shot(app, '288-told');
  });
});
