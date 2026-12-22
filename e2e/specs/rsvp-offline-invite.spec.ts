import { test, expect, type App } from '../fixtures';
import { escapeRe } from '../support/flows';

/**
 * Codex rev3 of #703: invitations answered with no signal.
 * #1 (H11): a residency's invitation is one answer for all its nights (250): with no signal it
 *   is not kept as one night's answer; the sheet says it needs a connection.
 * #11: a no given offline hides the event from the calendar; the invitation opened again, still
 *   offline, is answered for the event as this phone has it (not refused for want of a date).
 */
const EV = 'e2e00000-0000-4000-8000-0000000d0711';
const EV2 = 'e2e00000-0000-4000-8000-0000000d0712';
const TITLE = 'Harbor Lights';

async function seed(app: App, residency: boolean) {
  await app.editDb((db, { me }) => {
    const band = db.band_members.find((m) => m.user_id === me)!.band_id as string;
    const admin = db.band_members.find((m) => m.band_id === band && m.role === 'admin')?.user_id ?? me;
    const now = new Date().toISOString();
    for (const [id, day] of [[EV, '2027-01-16'], ...(residency ? [[EV2, '2027-01-23']] : [])] as const) {
      db.events.push({
        id, band_id: band, title: TITLE, event_type: 'gig', status: 'confirmed', event_date: day, date: day,
        start_time: '21:00', end_time: null, venue: 'Harbor Lights Bar', venue_name: 'Harbor Lights Bar', venue_city: 'Brooklyn',
        fee: 0, price: 0, currency: 'USD', notes: null, created_by: admin, created_at: now, updated_at: now, payment_status: 'pending',
        ...(residency ? { series_id: 'e2e00000-0000-4000-8000-0000000a0711' } : {}),
      });
      db.event_members.push({ id: `${id.slice(0, -4)}e${id.slice(-3)}`, created_at: now, event_id: id, user_id: me, role: null, fee: 150, status: 'pending', responded_at: null });
    }
    db.notifications = db.notifications.filter((n) => n.priority !== 'high');
    db.notifications.push({
      id: 'e2e00000-0000-4000-8000-0000000f0711', user_id: me, band_id: band, type: 'event_invite', title: `Gig invitation: ${TITLE}`,
      body: 'Are you in?',
      data: {
        event_id: EV, event_title: TITLE, event_date: '2027-01-16', event_time: '21:00', event_type: 'gig', requires_rsvp: true,
        ...(residency ? { residency: true, series_id: 'e2e00000-0000-4000-8000-0000000a0711', event_ids: [EV, EV2] } : {}),
      },
      read: false, priority: 'high', reference_id: EV, reference_type: 'event', created_at: now,
    });
  });
}

const sheetOf = (app: App) => app.page.getByRole('dialog', { name: new RegExp(escapeRe(app.t('RSVP: {title}', { title: TITLE }))) });

async function openFromAlert(app: App) {
  await app.page.removeLocatorHandler(app.page.getByRole('button', { name: app.t('Dismiss alert'), exact: true }));
  await app.page.reload();
  const urgent = app.page.getByRole('alertdialog').filter({ has: app.page.getByRole('button', { name: app.t('Answer'), exact: true }) });
  await expect(urgent).toBeVisible({ timeout: 20_000 });
  await urgent.getByRole('button', { name: app.t('Answer'), exact: true }).click();
  await expect(sheetOf(app)).toBeVisible();
  await app.settle();
}

/** The invite answers kept on the phone (the offline queue in IndexedDB, as src/lib/offline/storage.ts keeps it). */
const queued = (app: App) =>
  app.page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((res, rej) => {
      const r = indexedDB.open('bandwith_offline_db', 1);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const store = db.transaction('keyval', 'readonly').objectStore('keyval');
    const keys = await new Promise<IDBValidKey[]>((res) => { const r = store.getAllKeys(); r.onsuccess = () => res(r.result); });
    const out: string[] = [];
    for (const k of keys.filter((x) => String(x).startsWith('bw:offline_queue:'))) {
      const v = await new Promise<any>((res) => { const r = db.transaction('keyval', 'readonly').objectStore('keyval').get(k); r.onsuccess = () => res(r.result); });
      for (const m of (v || []) as { type: string; payload: { eventId?: string; status?: string } }[]) {
        if (m.type === 'rsvp') out.push(`${m.payload.eventId}:${m.payload.status}`);
      }
    }
    db.close();
    return out;
  });

test.describe('member, no signal', () => {
  test.use({ role: 'member' });

  test('#1 a residency invitation is not kept as one night\'s answer', async ({ app }) => {
    await seed(app, true);
    await openFromAlert(app);
    await app.page.context().setOffline(true);
    const sheet = sheetOf(app);
    await sheet.getByRole('radio', { name: app.t('GOING'), exact: true }).click();
    // #701 (263): offline, the sheet says why and Send waits for signal; nothing is kept.
    await expect(sheet.getByTestId('rsvp-offline-refusal')).toHaveText(
      app.t("No signal. Answer this residency when you're back online: it covers all its nights at once."),
    );
    await expect(sheet.getByRole('button', { name: app.t('Send RSVP'), exact: true })).toBeDisabled();
    expect(await queued(app)).toEqual([]);
    await app.page.context().setOffline(false);
  });

  test('#11 a no given offline, then Going from the same invitation, still offline: kept', async ({ app }) => {
    await seed(app, false);
    await openFromAlert(app);
    await app.page.context().setOffline(true);
    let sheet = sheetOf(app);
    await sheet.getByRole('radio', { name: app.t("CAN'T MAKE IT"), exact: true }).click();
    await sheet.getByRole('button', { name: app.t('Send RSVP'), exact: true }).click();
    await expect(sheet).toBeHidden();
    await expect.poll(() => queued(app)).toEqual([`${EV}:declined`]);
    // The invitation again, from the inbox.
    await app.page.getByRole('button', { name: new RegExp(`^${app.t('Notifications')}`) }).filter({ visible: true }).first().click();
    await app.page.getByText(`Gig invitation: ${TITLE}`).filter({ visible: true }).first().click();
    // Case 298: the no waits on this phone and the invite says so; Change your answer opens the sheet.
    await expect(app.page.getByTestId('inbox-answer-waiting').filter({ visible: true }).first()).toBeVisible();
    await app.page.getByRole('button', { name: app.t('Change your answer'), exact: true }).filter({ visible: true }).first().click();
    sheet = sheetOf(app);
    await expect(sheet).toBeVisible();
    await app.settle();
    // As the phone has the event: Sat, Jan 16 at 9 PM; not refused for want of a date.
    await expect(sheet.getByText(app.t('No connection. Try again when you are online.'))).toHaveCount(0);
    const going = sheet.getByRole('radio', { name: app.t('GOING'), exact: true });
    if ((await going.getAttribute('aria-checked')) !== 'true') await going.click();
    await sheet.getByRole('button', { name: app.t('Send RSVP'), exact: true }).click();
    await expect(sheet.getByText(app.t('No connection. Try again when you are online.'))).toHaveCount(0);
    await expect(sheet).toBeHidden();
    await expect.poll(() => queued(app)).toEqual([`${EV}:confirmed`]);
    await app.page.context().setOffline(false);
  });
});
