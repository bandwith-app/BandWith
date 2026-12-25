import { test, expect, type App } from '../fixtures';
import { escapeRe, eventDetail, eventOption, SEED } from '../support/flows';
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

/**
 * Opens a gig as its notification would (any distance in the calendar). The
 * app hears the notification once it has drawn its tabs: right after a reload
 * on a slow machine nobody listened yet, and the gig never opened (247).
 */
async function openGig(app: App, eventId: string) {
  await expect(app.page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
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
      // Leo hasn't answered the wedding yet: its invitation waits for him.
      for (const m of db.event_members) if (m.event_id === wedding.id && m.user_id === me) { m.status = 'pending'; m.responded_at = null; }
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
    // Everything the inbox shows but the two that wait (the three updates, and what else the demo adds).
    const [pre, post] = app.t("This removes {count} notifications from your list. Gig invitations and polls that still need your answer stay. You can't undo this.", { count: '§' }).split('§');
    await expect(ask).toContainText(new RegExp(`${escapeRe(pre)}\\d+${escapeRe(post)}`));
    const gone = Number(new RegExp(`${escapeRe(pre)}(\\d+)`).exec((await ask.textContent()) || '')?.[1]);
    expect(gone).toBeGreaterThanOrEqual(3);
    await app.settle();
    await shot(app, '229-confirm');
    await ask.getByRole('button', { name: app.t('Clear all'), exact: true }).click();
    await expect(ask).toBeHidden();

    const summary = `${app.t('{count} cleared.', { count: gone })} ${app.t('{count} still need your answer.', { count: 2 })}`;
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

    // As its notification opens it (any device and posture; the calendar's card may sit under the Duo's fold).
    const weddingId = String((await app.readDb()).events.find((e) => e.title === SEED.wedding)!.id);
    await openGig(app, weddingId);
    await expect(eventDetail(app)).toBeVisible();
    // The admins' notice can't be saved (no signal for it, a refusal…).
    await app.page.evaluate(() => {
      (window as unknown as { __bwDemoWrites?: Record<string, string> }).__bwDemoWrites = { notifications: 'fail' };
    });
    await eventOption(app, 'Drop out of this gig');
    await app.page.getByRole('dialog', { name: app.t('Drop out?') }).getByRole('button', { name: app.t('Confirm drop'), exact: true }).click();

    // App 2.0: sent once the ten seconds of Undo are over.
    const notTold = app.page.getByText(app.t("Your answer is saved. {name} wasn't told yet.", { name: 'Marta' }), { exact: true }).filter({ visible: true }).first();
    await expect(notTold).toBeVisible({ timeout: 20_000 });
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

  // The invitation's answer sheet (from the alert or the inbox) goes the same way (#288).
  const EV = 'e2e28800-0000-4000-8000-0000000d0001';
  const TITLE = 'Harbor Lights';

  /** A new gig invitation for Leo (a member), Marta the admin to tell. */
  async function invite(app: App) {
    const day = await dayFromToday(app, 30);
    await app.editDb((db, { me }) => {
      const band = db.band_members.find((m) => m.user_id === me)!.band_id as string;
      const marta = db.profiles.find((p) => String(p.full_name).startsWith('Marta'))!;
      for (const m of db.band_members) if (m.user_id === marta.id) m.role = 'admin';
      const now = new Date().toISOString();
      db.events.push({
        id: EV, band_id: band, title: TITLE, event_type: 'gig', status: 'confirmed', event_date: day, date: day,
        start_time: '21:00', end_time: null, venue: 'Harbor Lights Bar', venue_name: 'Harbor Lights Bar', venue_city: 'Brooklyn',
        fee: 0, price: 0, currency: 'USD', notes: null, created_by: marta.id, created_at: now, updated_at: now, payment_status: 'pending',
      });
      db.event_members.push({ id: 'e2e28800-0000-4000-8000-0000000e0001', created_at: now, event_id: EV, user_id: me, role: null, fee: 150, status: 'pending', responded_at: null });
      db.notifications = db.notifications.filter((n) => n.priority !== 'high' && n.type !== 'event_invite');
      db.notifications.push({
        id: 'e2e28800-0000-4000-8000-0000000f0001', user_id: me, band_id: band, type: 'event_invite', title: `Gig invitation: ${TITLE}`,
        body: 'Are you in?',
        data: { event_id: EV, event_title: TITLE, event_date: day, event_time: '21:00', event_type: 'gig', requires_rsvp: true },
        read: false, priority: 'high', reference_id: EV, reference_type: 'event', created_at: now,
      });
    });
  }

  const sheetOf = (app: App) => app.page.getByRole('dialog', { name: new RegExp(escapeRe(app.t('RSVP: {title}', { title: TITLE }))) });

  async function openSheet(app: App) {
    await app.page.removeLocatorHandler(app.page.getByRole('button', { name: app.t('Dismiss alert'), exact: true }));
    await app.page.reload();
    const urgent = app.page.getByRole('alertdialog').filter({ has: app.page.getByRole('button', { name: app.t('Answer'), exact: true }) });
    await expect(urgent).toBeVisible({ timeout: 20_000 });
    await urgent.getByRole('button', { name: app.t('Answer'), exact: true }).click();
    await expect(sheetOf(app)).toBeVisible();
    await app.settle();
  }

  /** From the inbox: the invitation, its Going one tap away (case 115). */
  async function openInviteInInbox(app: App) {
    await app.page.reload();
    await app.settle();
    await bell(app).click();
    await app.page.getByText(`Gig invitation: ${TITLE}`).filter({ visible: true }).first().click();
    await expect(app.page.getByRole('button', { name: app.t('Going'), exact: true }).filter({ visible: true }).first()).toBeVisible();
    await app.settle();
  }

  const writesFail = (app: App, fail: boolean) =>
    app.page.evaluate((on) => {
      (window as unknown as { __bwDemoWrites?: Record<string, string> }).__bwDemoWrites = on ? { notifications: 'fail' } : {};
    }, fail);

  async function martaNotices(app: App, type: string) {
    const db = await app.readDb();
    const marta = db.profiles.find((p) => String(p.full_name).startsWith('Marta'))!.id;
    return db.notifications.filter((n) => n.user_id === marta && n.type === type && (n.data as { event_id?: string })?.event_id === EV).length;
  }

  test("the answer sheet's Can't make it: not told, then told once on Try again", async ({ app }) => {
    await invite(app);
    await openSheet(app);
    await writesFail(app, true);
    const sheet = sheetOf(app);
    await sheet.getByRole('radio', { name: app.t("CAN'T MAKE IT"), exact: true }).click();
    await sheet.getByRole('button', { name: app.t('Send RSVP'), exact: true }).click();
    await expect(sheet).toBeHidden();

    await expect(app.page.getByText(app.t("Your answer is saved. {name} wasn't told yet.", { name: 'Marta' }), { exact: true }).filter({ visible: true }).first()).toBeVisible();
    const db = await app.readDb();
    expect(db.event_members.find((m) => m.event_id === EV && m.user_id === '10000001-0000-4000-8000-000000000001')?.status).toBe('declined');
    expect(await martaNotices(app, 'member_dropped_out')).toBe(0);
    await app.settle();
    await shot(app, '288-sheet-not-told');

    await writesFail(app, false);
    await app.page.getByRole('button', { name: app.t('Try again'), exact: true }).filter({ visible: true }).first().click();
    // A no to an invite never accepted: the calm line, not "dropped out" (B-13).
    await expect(app.page.getByText(app.t('Done. The band’s admins were told.'), { exact: true }).filter({ visible: true }).first()).toBeVisible();
    await expect.poll(() => martaNotices(app, 'member_dropped_out')).toBe(1);
  });

  // Case 115: Going in the inbox is one tap, and that answer says it too when the admins weren't told.
  test('from the inbox, one tap on Going: not told, then "You\'re going" once Marta is @smoke', async ({ app }) => {
    await invite(app);
    await openInviteInInbox(app);
    await writesFail(app, true);
    await app.page.getByRole('button', { name: app.t('Going'), exact: true }).filter({ visible: true }).first().click();
    await expect(sheetOf(app)).toHaveCount(0);

    await expect(app.page.getByText(app.t("Your answer is saved. {name} wasn't told yet.", { name: 'Marta' }), { exact: true }).filter({ visible: true }).first()).toBeVisible();
    await expect(app.page.getByText(app.t("You're going"), { exact: true })).toHaveCount(0);
    expect(await martaNotices(app, 'event_confirmed')).toBe(0);
    expect((await app.readDb()).event_members.find((m) => m.event_id === EV)?.status).toBe('confirmed');
    await app.settle();
    await shot(app, '288-inbox-not-told');

    await writesFail(app, false);
    await app.page.getByRole('button', { name: app.t('Try again'), exact: true }).filter({ visible: true }).first().click();
    await expect(app.page.getByText(app.t("You're going"), { exact: true }).filter({ visible: true }).first()).toBeVisible();
    await expect.poll(() => martaNotices(app, 'event_confirmed')).toBe(1);
  });
});
