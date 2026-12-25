import type { Locator } from '@playwright/test';
import { test, expect, type App } from '../fixtures';
import { escapeRe, eventDetail, isWide, openCreate, openEvent, SEED } from '../support/flows';
import { EVENT_IDS, openEditor, sectionEdit } from '../support/event';
import { ME, openPollDetails } from '../models/poll.steps';

/**
 * Block 4 E2 "Answer and vote" (Dec 20 feedback): a member answers a gig or a rehearsal with one
 * tap, can change their mind, and votes and notes are never lost. One test per case, each saving
 * its after-screen to e2e/.results/shots/<case>-<project>.png.
 */

async function shot(app: App, name: string) {
  await app.settle();
  await app.page.screenshot({ path: `e2e/.results/shots/${name}-${test.info().project.name}.png` });
}

const openInbox = async (app: App) => {
  await app.page.getByRole('button', { name: new RegExp(`^${app.t('Notifications')}`) }).filter({ visible: true }).first().click();
  await app.settle();
};
const inboxItem = (app: App, title: string) => app.page.getByText(title, { exact: true }).filter({ visible: true }).first();

const EV = 'e2e00000-0000-4000-8000-0000000b4e20';
const NOTICE = 'e2e00000-0000-4000-8000-0000000b4e21';
const TITLE = 'Harbor Lights';

/** A gig on Jan 16 for the member, with their answer and a notification about it. */
async function seedGig(app: App, status: string, notice: 'invite' | 'reask') {
  await app.editDb((db, { me }) => {
    const band = db.band_members.find((m) => m.user_id === me)!.band_id as string;
    const admin = db.band_members.find((m) => m.band_id === band && m.role === 'admin')?.user_id ?? me;
    const now = new Date().toISOString();
    db.events.push({
      id: EV, band_id: band, title: TITLE, event_type: 'gig', status: 'confirmed', event_date: '2027-01-16', date: '2027-01-16',
      start_time: '21:00', end_time: null, venue: 'Harbor Lights Bar', venue_name: 'Harbor Lights Bar', venue_city: 'Brooklyn',
      fee: 0, price: 0, currency: 'USD', notes: null, created_by: admin, created_at: now, updated_at: now, payment_status: 'pending',
    });
    db.event_members.push({ id: 'e2e00000-0000-4000-8000-0000000b4e22', created_at: now, event_id: EV, user_id: me, role: null, fee: 150, status, responded_at: status === 'pending' ? null : now });
    db.notifications = db.notifications.filter((n) => n.priority !== 'high');
    db.notifications.push(
      notice === 'invite'
        ? {
            id: NOTICE, user_id: me, band_id: band, type: 'event_invite', title: `Gig invitation: ${TITLE}`, body: 'Are you in?',
            data: { event_id: EV, event_title: TITLE, event_date: '2027-01-16', event_time: '21:00', event_type: 'gig', requires_rsvp: true },
            read: false, priority: 'normal', reference_id: EV, reference_type: 'event', created_at: now,
          }
        : {
            // 258: a gig the member said no to moved; they may want it now.
            id: NOTICE, user_id: me, band_id: band, type: 'event_update', title: `New date: ${TITLE}`,
            body: `${TITLE} moved to Sat, Jan 16 at 9 PM. You said you can't make it: if the new date works for you, tell the band.`,
            data: { kind: 'date_changed_declined', event_id: EV, event_title: TITLE, event_type: 'gig', event_date: '2027-01-16', event_time: '21:00', old_date: '2027-01-15', old_time: '21:00' },
            read: false, priority: 'normal', reference_id: EV, reference_type: 'event', created_at: now,
          },
    );
  });
  await app.page.reload();
  await app.settle();
}

/** The label stays inside its button, and the button inside the screen. */
async function expectFits(button: Locator) {
  const r = await button.evaluate((el) => {
    const label = document.createRange();
    label.selectNodeContents(el);
    const l = label.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    // Its lower edge is its own: nothing floats over it (the Duo's bar in the laptop pose).
    const over = [0.25, 0.5, 0.75].map((x) => document.elementFromPoint(b.left + b.width * x, b.bottom - 4)).find((o) => !o || !el.contains(o));
    return { left: l.left - b.left, right: b.right - l.right, below: window.innerHeight - b.bottom, over: over ? over.outerHTML.slice(0, 120) : null };
  });
  expect(r.left, 'label inside the left edge').toBeGreaterThanOrEqual(0);
  expect(r.right, 'label inside the right edge').toBeGreaterThanOrEqual(0);
  expect(r.below, 'button not cut by the bottom of the screen').toBeGreaterThanOrEqual(0);
  expect(r.over, 'nothing over the button').toBeNull();
}

/** The message on screen (if still there) never lies over this button. */
async function expectToastClear(app: App, button: Locator) {
  const toast = app.page.locator('.bw-toast').first();
  if (!(await toast.isVisible())) return;
  await expect
    .poll(async () => {
      const [a, b] = [await toast.boundingBox(), await button.boundingBox()];
      if (!a || !b) return 'clear'; // its time was up
      const apart = a.y + a.height <= b.y || b.y + b.height <= a.y || a.x + a.width <= b.x || b.x + b.width <= a.x;
      return apart ? 'clear' : 'covered';
    })
    .toBe('clear');
}

test.describe('member', () => {
  test.use({ role: 'member' });

  test('77: ACCEPT keeps the gig open, with the answer @smoke', async ({ app }) => {
    await app.editDb((db, { me }) => {
      const ev = db.events.find((e) => e.title === SEED.wedding)!;
      for (const m of db.event_members) if (m.event_id === ev.id && m.user_id === me) { m.status = 'pending'; m.responded_at = null; }
      db.notifications = db.notifications.filter((n) => n.type !== 'event_invite');
    });
    await app.page.reload();
    await app.settle();
    await openEvent(app, SEED.wedding);
    await app.page.getByRole('button', { name: app.t('ACCEPT'), exact: true }).click();
    await expect(app.page.getByText(app.t("You're in")).first()).toBeVisible();
    await expect(eventDetail(app)).toBeVisible();
    await expect(eventDetail(app).getByTestId('ed-gig-answered')).toContainText(app.t('Going'));
    await app.page.waitForTimeout(3000);
    await expect(eventDetail(app), 'still open once saved').toBeVisible();
    await shot(app, '77');
  });

  test('77: a yes given with no signal reads as sending on the gig page @smoke', async ({ app }) => {
    await app.editDb((db, { me }) => {
      const ev = db.events.find((e) => e.title === SEED.wedding)!;
      for (const m of db.event_members) if (m.event_id === ev.id && m.user_id === me) { m.status = 'pending'; m.responded_at = null; }
      db.notifications = db.notifications.filter((n) => n.type !== 'event_invite');
    });
    await app.page.reload();
    await app.settle();
    await openEvent(app, SEED.wedding);
    const accept = app.page.getByRole('button', { name: app.t('ACCEPT'), exact: true });
    await expect(accept).toBeVisible();
    await app.page.context().setOffline(true);
    await accept.click();
    const line = eventDetail(app).getByTestId('ed-gig-answered');
    await expect(line).toContainText(app.t('{answer} · sends when you’re online', { answer: app.t('Going') }));
    // Not the green pill of a saved answer.
    await expect(line.locator('.bg-success')).toHaveCount(0);
    await shot(app, '77-offline');
    // The admin moves the gig meanwhile: back online the yes is refused, and the page asks again.
    await app.page.evaluate((title) => {
      const db = (globalThis as unknown as { __bwDemoDb: () => { events: Record<string, unknown>[] } }).__bwDemoDb();
      const ev = db.events.find((e) => e.title === title)!;
      ev.event_date = '2027-03-06';
      ev.date = '2027-03-06';
    }, SEED.wedding);
    await app.page.context().setOffline(false);
    await expect(accept).toBeVisible({ timeout: 20_000 });
    await expect(line).toHaveCount(0);
    await shot(app, '77-offline-refused');
  });

  test('77: a yes refused while its chat is in front: Back asks again @smoke', async ({ app }) => {
    await app.editDb((db, { me }) => {
      const ev = db.events.find((e) => e.title === SEED.wedding)!;
      for (const m of db.event_members) if (m.event_id === ev.id && m.user_id === me) { m.status = 'pending'; m.responded_at = null; }
      db.notifications = db.notifications.filter((n) => n.type !== 'event_invite');
    });
    await app.page.reload();
    await app.settle();
    await openEvent(app, SEED.wedding);
    const accept = app.page.getByRole('button', { name: app.t('ACCEPT'), exact: true });
    await expect(accept).toBeVisible();
    await app.page.context().setOffline(true);
    await accept.click();
    await expect(eventDetail(app).getByTestId('ed-gig-answered')).toBeVisible();
    await eventDetail(app).getByRole('button', { name: app.t('EVENT CHAT') }).filter({ visible: true }).first().click();
    await app.settle();
    await app.page.evaluate((title) => {
      const db = (globalThis as unknown as { __bwDemoDb: () => { events: Record<string, unknown>[] } }).__bwDemoDb();
      const ev = db.events.find((e) => e.title === title)!;
      ev.event_date = '2027-03-06';
      ev.date = '2027-03-06';
    }, SEED.wedding);
    await app.page.context().setOffline(false);
    await expect(app.page.getByText(app.t('{title} moved to a new date, so your answer wasn’t sent. Answer again for the new date.', { title: SEED.wedding })).first()).toBeVisible({ timeout: 20_000 });
    if (!(await accept.isVisible())) await app.page.getByRole('button', { name: app.t('Back'), exact: true }).filter({ visible: true }).last().click();
    await expect(accept, 'asked again, not a green "Going"').toBeVisible();
    await expect(eventDetail(app).getByTestId('ed-gig-answered')).toHaveCount(0);
    await shot(app, '77-chat-refused');
  });

  test('90: Home names the band of a possible gig @smoke', async ({ app }) => {
    await app.tab('Home');
    const hold = app.page.locator('[data-turn="hold"]').filter({ visible: true }).first();
    await expect(hold).toContainText(`${app.t('Possible gig')} · Velvet Static`);
    await hold.scrollIntoViewIfNeeded();
    await shot(app, '90');
  });

  test('103: a night moved while answering is not confirmed: the new day shows, and asks again @smoke', async ({ app }) => {
    const NIGHTS = ['2027-02-12', '2027-02-13', '2027-02-19'];
    const SID = 'e2e00000-0000-4000-8000-0000000a0103';
    const night = (n: number) => `e2e00000-0000-4000-8000-0000000b01${String(n).padStart(2, '0')}`;
    await app.editDb((db, { me }) => {
      const band = db.band_members.find((m) => m.user_id === me)!.band_id as string;
      const admin = db.band_members.find((m) => m.band_id === band && m.role === 'admin')?.user_id ?? me;
      const now = new Date().toISOString();
      // No pop-up over the page: unread invites and polls open one on start.
      db.notifications = db.notifications.filter((n) => n.priority !== 'high' && !['event_invite', 'rehearsal_poll', 'rehearsal_proposal'].includes(String(n.type)));
      db.gig_series = db.gig_series ?? [];
      db.gig_series_members = db.gig_series_members ?? [];
      db.gig_series.push({
        id: SID, band_id: band, title: 'Lantern Residency', venue_name: 'Blue Lantern', venue_address: '88 Bleecker St', venue_city: 'New York',
        weekdays: [5, 6], start_time: '21:00', end_time: '23:30', start_date: NIGHTS[0], end_date: NIGHTS[2],
        night_fee: 300, currency: 'USD', notes: null, status: 'active', created_by: admin, created_at: now, updated_at: now,
      });
      db.gig_series_members.push({ series_id: SID, user_id: me, role: null, fee: 150, created_at: now });
      NIGHTS.forEach((d, n) => {
        db.events.push({
          id: night(n), band_id: band, title: 'Lantern Residency', event_type: 'gig', status: 'confirmed', event_date: d, date: d,
          start_time: '21:00', end_time: '23:30', venue: 'Blue Lantern', venue_name: 'Blue Lantern', venue_address: '88 Bleecker St',
          venue_city: 'New York', fee: 300, price: 0, currency: 'USD', notes: null, series_id: SID, created_by: admin,
          created_at: now, updated_at: now, payment_status: 'pending',
        });
        db.event_members.push({ id: `e2e00000-0000-4000-8000-0000000c01${String(n).padStart(2, '0')}`, created_at: now, event_id: night(n), user_id: me, role: null, fee: 150, status: 'pending', responded_at: null });
      });
    });
    await app.page.reload();
    await app.settle();
    // The Calendar shows one card for a residency: a night opens from Search, as on every pose.
    await app.tab('Calendar');
    await app.page.getByRole('button', { name: app.t('Search events'), exact: true }).filter({ visible: true }).first().click();
    await app.page.getByPlaceholder(app.t('Search title, venue, city, client…')).filter({ visible: true }).first().fill('Lantern Residency');
    await app.settle();
    await app.page.getByRole('dialog', { name: app.t('Search events') }).last().getByRole('button', { name: /Lantern Residency/i }).first().click();
    await expect(eventDetail(app)).toBeVisible();
    const inAll = app.page.getByRole('button', { name: app.t("I'm in for all nights"), exact: true }).filter({ visible: true }).first();
    await expect(inAll).toBeVisible();
    // Another admin moves the first night while the member looks at it: the
    // demo's own data, changed in place (editDb reloads, which closes the page).
    await app.page.evaluate((id) => {
      const db = (globalThis as unknown as { __bwDemoDb: () => { events: Record<string, unknown>[] } }).__bwDemoDb();
      const ev = db.events.find((e) => e.id === id)!;
      ev.event_date = '2027-02-14';
      ev.date = '2027-02-14';
    }, night(0));
    await inAll.click();
    const notice = app.page.getByTestId('residency-moved').filter({ visible: true }).first();
    await expect(notice).toContainText(app.t('The date changed. Check it and answer again.'));
    await expect(notice).toContainText(app.t('Was {date}', { date: 'Fri, Feb 12' }));
    // Nothing was confirmed: the answer is still pending on every night.
    const db = await app.readDb();
    expect(db.event_members.filter((m) => String(m.event_id).startsWith('e2e00000-0000-4000-8000-0000000b01') && m.status === 'pending')).toHaveLength(3);
    await expect(inAll).toBeVisible();
    await expectFits(inAll);
    await expectFits(app.page.getByRole('button', { name: app.t("Some nights I can't"), exact: true }).filter({ visible: true }).first());
    await shot(app, '103');
  });

  test('84: Vote now opens the vote @smoke', async ({ app }) => {
    await app.tab('Calendar');
    await app.page.getByRole('button', { name: app.t('Vote now'), exact: true }).filter({ visible: true }).first().click();
    await expect(app.page.getByRole('dialog').filter({ hasText: app.t('Select the dates that work for you') }).last()).toBeVisible();
    await shot(app, '84');
  });

  test('274: None of these dates not saved: the votes stay, said with Try again @smoke', async ({ app }) => {
    // The vote is given in the sheet first (a vote seeded before hides "Vote now" on the Laptop desk).
    await app.tab('Calendar');
    await app.page.getByRole('button', { name: app.t('Vote now'), exact: true }).filter({ visible: true }).first().click();
    const dialog = app.page.getByRole('dialog').filter({ hasText: app.t('Select the dates that work for you') }).last();
    await expect(dialog).toBeVisible();
    // Laptop pose: the sheet is under the split; the pads and "None work" are on its Deck.
    const deck = app.page.getByRole('region', { name: app.t('Your vote'), exact: true });
    const sheet = (await deck.count()) > 0 ? deck.last() : dialog;
    await sheet.getByRole('button', { pressed: false, name: /\d{1,2}(?::\d{2})? ?[AP]M|\d{1,2}:\d{2}/ }).first().click();
    const myVotes = async () => {
      const db = await app.readDb();
      const poll = db.rehearsal_polls.find((p) => p.title === SEED.poll)!;
      return db.rehearsal_poll_votes.filter((v) => v.poll_id === poll.id && v.user_id === ME).length;
    };
    await expect.poll(myVotes).toBe(1);
    await app.page.evaluate(() => { (window as unknown as { __bwDemoWrites?: Record<string, string> }).__bwDemoWrites = { rehearsal_poll_unavailable: 'fail' }; });
    await sheet.getByRole('button', { name: app.t('None of these dates'), exact: true }).click();
    await expect(sheet.getByTestId('poll-write-failed').first()).toContainText(app.t('Not sent. Your votes are still here.'));
    await expect(sheet.getByTestId('poll-write-failed').first()).toBeInViewport({ ratio: 0.9 });
    // The vote given before is still there.
    expect(await myVotes()).toBe(1);
    // Not saved, so nothing on screen says it was.
    expect(await app.page.getByText(app.t('Marked unavailable for all dates.')).count()).toBe(0);
    await shot(app, '274');
    await app.page.evaluate(() => { (window as unknown as { __bwDemoWrites?: Record<string, string> }).__bwDemoWrites = {}; });
  });

  test('115: Going in the inbox answers in one tap; the invite stays open @smoke', async ({ app }) => {
    await seedGig(app, 'pending', 'invite');
    await openInbox(app);
    await inboxItem(app, `Gig invitation: ${TITLE}`).click();
    await app.page.getByRole('button', { name: app.t('Going'), exact: true }).filter({ visible: true }).first().click();
    await expect(app.page.getByText(app.t("You're going")).first()).toBeVisible();
    await expect(app.page.getByRole('button', { name: app.t('Add a note'), exact: true }).filter({ visible: true }).first()).toBeVisible();
    const change = app.page.getByRole('button', { name: app.t('Change your answer'), exact: true }).filter({ visible: true }).first();
    await expect(change).toBeVisible();
    await expectToastClear(app, change);
    await expect.poll(async () => (await app.readDb()).event_members.find((m) => m.event_id === EV)?.status).toBe('confirmed');
    await shot(app, '115');
  });

  test('115: the gig moved again since the invite: one tap opens the sheet with the new date @smoke', async ({ app }) => {
    await seedGig(app, 'pending', 'invite');
    // The notice still says Sat, Jan 16; the gig is on Sat, Jan 23 now.
    await app.editDb((db) => {
      const ev = db.events.find((e) => e.id === EV)!;
      ev.event_date = '2027-01-23';
      ev.date = '2027-01-23';
    });
    await app.page.reload();
    await app.settle();
    await openInbox(app);
    await inboxItem(app, `Gig invitation: ${TITLE}`).click();
    await app.page.getByRole('button', { name: app.t('Going'), exact: true }).filter({ visible: true }).first().click();
    const sheet = app.page.getByRole('dialog', { name: new RegExp(escapeRe(app.t('RSVP: {title}', { title: TITLE }))) });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByText('Sat, Jan 23').first()).toBeVisible();
    await expect(sheet.getByText('Sat, Jan 16')).toHaveCount(0);
    // Nothing answered: the member has not seen the new date until now.
    expect((await app.readDb()).event_members.find((m) => m.event_id === EV)?.status).toBe('pending');
    await shot(app, '115-moved-again');
  });

  test('76: a new date after a no is answered from its notice @smoke', async ({ app }) => {
    await seedGig(app, 'declined', 'reask');
    await openInbox(app);
    await inboxItem(app, `New date: ${TITLE}`).click();
    const box = app.page.getByTestId('reask-answer').filter({ visible: true }).first();
    await expect(box).toContainText(app.t('Was {date}', { date: 'Fri, Jan 15' }));
    await expect(box.getByRole('button', { name: app.t('Still can’t'), exact: true })).toBeVisible();
    await shot(app, '76');
    await box.getByRole('button', { name: app.t('I can play'), exact: true }).click();
    await expect.poll(async () => (await app.readDb()).event_members.find((m) => m.event_id === EV)?.status).toBe('confirmed');
    await expect(app.page.getByText(app.t("You're going")).first()).toBeVisible();
    await shot(app, '76-after');
  });

  test('298 + 116: an answer and its note kept offline show as sending, and go together @smoke', async ({ app }) => {
    await seedGig(app, 'pending', 'invite');
    await openInbox(app);
    await inboxItem(app, `Gig invitation: ${TITLE}`).click();
    await app.page.context().setOffline(true);
    await app.page.getByRole('button', { name: app.t("Can't make it"), exact: true }).filter({ visible: true }).first().click();
    const sheet = app.page.getByRole('dialog', { name: new RegExp(escapeRe(app.t('RSVP: {title}', { title: TITLE }))) });
    await expect(sheet).toBeVisible();
    // 116: the note is open offline, and goes with the answer.
    await sheet.getByLabel(app.t('Note for the band (optional)')).fill('Out of town that weekend');
    await expect(sheet.getByTestId('rsvp-note-offline')).toHaveText(app.t('You’re offline: your answer and your note are saved on this device and sent together when you’re back online.'));
    await sheet.getByTestId('rsvp-note-offline').scrollIntoViewIfNeeded();
    await shot(app, '116');
    await sheet.getByRole('button', { name: app.t('Send RSVP'), exact: true }).click();
    await expect(sheet).toBeHidden();
    // 298: the inbox stays on the invitation (answered over it), saying it waits; its list shows
    // it as sending, not as still to answer.
    await expect(app.page.getByTestId('inbox-answer-waiting').filter({ visible: true }).first()).toBeVisible();
    const back = app.page.getByRole('button', { name: app.t('Back to notification list'), exact: true }).filter({ visible: true });
    if ((await back.count()) > 0) await back.first().click();
    await expect(app.page.getByText(app.t('Sending'), { exact: true }).filter({ visible: true }).first()).toBeVisible();
    await expect(app.page.getByTestId('inbox-answer-sending').filter({ visible: true }).first()).toHaveText(app.t('Your answer: {answer}', { answer: app.t("Can't make it") }));
    await inboxItem(app, `Gig invitation: ${TITLE}`).click();
    await expect(app.page.getByTestId('inbox-answer-waiting').filter({ visible: true }).first()).toContainText(app.t('{answer} · sends when you’re online', { answer: app.t("Can't make it") }));
    await expectToastClear(app, app.page.getByRole('button', { name: app.t('Change your answer'), exact: true }).filter({ visible: true }).first());
    await shot(app, '298');
    // Back online: the answer and the note are saved together.
    await app.page.context().setOffline(false);
    await expect
      .poll(async () => {
        const row = (await app.readDb()).event_members.find((m) => m.event_id === EV);
        return `${row?.status}|${row?.notes ?? ''}`;
      }, { timeout: 20_000 })
      .toBe('declined|Out of town that weekend');
  });
});

test.describe('admin', () => {
  test('80: Edit lineup shows who can’t make it, with Find a sub @smoke', async ({ app }) => {
    await app.editDb((db) => {
      const marta = db.profiles.find((p) => p.full_name === 'Marta C.')!.id;
      for (const m of db.event_members) if (m.event_id === EVENT_IDS.wedding && m.user_id === marta) m.status = 'declined';
    });
    await app.page.reload();
    await app.settle();
    await openEvent(app, SEED.wedding);
    const sheet = await openEditor(app, sectionEdit(app, 'LINEUP'), 'Lineup');
    const row = sheet.locator('[data-answer]').filter({ has: app.page.getByRole('checkbox', { name: 'Marta C.', exact: true }) }).first();
    await expect(row).toContainText(app.t("Can't make it"));
    await expect(sheet.locator('[data-answer="confirmed"]').first()).toContainText(app.t('Going'));
    await shot(app, '80');
    const dialogs = await app.page.getByRole('dialog').count();
    await row.getByRole('button', { name: app.t('Find a sub', { context: 'button' }), exact: true }).click();
    await expect(app.page.getByRole('dialog')).toHaveCount(dialogs + 1);
    await shot(app, '80-find-a-sub');
  });

  test('217: a poll of a band where I am a member offers no Lock in @smoke', async ({ app }) => {
    const OTHER = 'e2e00000-0000-4000-8000-0000000b4e40';
    await app.editDb((db, { me }) => {
      db.bands.push({ id: OTHER, name: 'Hudson Horns', created_by: me, created_at: '2026-01-10T12:00:00.000Z' });
      db.band_members.push({ id: 'e2e00000-0000-4000-8000-0000000b4e41', band_id: OTHER, user_id: me, role: 'member', is_active: true });
      const poll = db.rehearsal_polls.find((p) => p.title === SEED.poll)!;
      poll.band_id = OTHER;
      // Those who voted play in the other band too (its admin is the poll's author), so the counts read true.
      const voters = new Set(db.rehearsal_poll_votes.filter((v) => v.poll_id === poll.id && v.user_id !== me).map((v) => String(v.user_id)));
      voters.add(String(poll.created_by));
      [...voters].filter((u) => u !== me).forEach((u, i) =>
        db.band_members.push({ id: `e2e00000-0000-4000-8000-0000000b4e5${i}`, band_id: OTHER, user_id: u, role: u === poll.created_by ? 'admin' : 'member', is_active: true }),
      );
      for (const n of db.notifications) if (n.type === 'rehearsal_poll') n.band_id = OTHER;
      db.notifications = db.notifications.filter((n) => n.priority !== 'high' || n.type === 'rehearsal_poll');
    });
    await app.page.reload();
    await app.settle();
    await openInbox(app);
    await inboxItem(app, 'Vote on rehearsal dates').click();
    const sheet = app.page.getByRole('dialog').filter({ hasText: app.t('Select the dates that work for you') }).last();
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Lock in'))}$`) })).toHaveCount(0);
    await expect(sheet.getByRole('button', { name: app.t('Delete poll'), exact: true })).toHaveCount(0);
    await shot(app, '217');
  });

  test('273: Delete poll not done: dates and votes stay @smoke', async ({ app }) => {
    const before = await app.readDb();
    const poll = before.rehearsal_polls.find((p) => p.title === SEED.poll)!;
    const votes = before.rehearsal_poll_votes.filter((v) => v.poll_id === poll.id).length;
    const options = before.rehearsal_poll_options.filter((o) => o.poll_id === poll.id).length;
    await app.page.evaluate(() => { (window as unknown as { __bwDemoWrites?: Record<string, string> }).__bwDemoWrites = { rehearsal_polls: 'fail' }; });
    await app.tab('Calendar');
    await openPollDetails(app, SEED.poll);
    await app.page.getByRole('button', { name: app.t('Delete poll'), exact: true }).first().click();
    await expect(app.page.getByText(app.t('Delete rehearsal poll?'))).toBeVisible();
    await app.page.getByRole('button', { name: app.t('Delete poll'), exact: true }).last().click();
    await expect(app.page.getByText(app.t('Not deleted. Votes are safe.')).first()).toBeVisible();
    const after = await app.readDb();
    expect(after.rehearsal_polls.find((p) => p.id === poll.id)).toBeTruthy();
    expect(after.rehearsal_poll_votes.filter((v) => v.poll_id === poll.id)).toHaveLength(votes);
    expect(after.rehearsal_poll_options.filter((o) => o.poll_id === poll.id)).toHaveLength(options);
    await shot(app, '273');
    // Try again, now that it works: the poll goes.
    await app.page.evaluate(() => { (window as unknown as { __bwDemoWrites?: Record<string, string> }).__bwDemoWrites = {}; });
    await app.page.getByRole('button', { name: app.t('Try again'), exact: true }).filter({ visible: true }).first().click();
    await expect.poll(async () => (await app.readDb()).rehearsal_polls.some((p) => p.id === poll.id)).toBe(false);
    await app.page.evaluate(() => { (window as unknown as { __bwDemoWrites?: Record<string, string> }).__bwDemoWrites = {}; });
  });

  test('310: the rehearsal preview offers the answers the band has (no Maybe) @smoke', async ({ app }) => {
    test.skip(!(await isWide(app)), 'the live preview is on tablets and computers');
    await openCreate(app, 'New rehearsal');
    const answers = app.page.getByTestId('rehearsal-preview-answers').filter({ visible: true }).first();
    await expect(answers).toBeVisible();
    await expect(answers).toContainText(app.t('Going'));
    await expect(answers).toContainText(app.t("Can't make it"));
    await expect(answers).not.toContainText(app.t('Maybe'));
    await answers.scrollIntoViewIfNeeded();
    await shot(app, '310');
  });
});
