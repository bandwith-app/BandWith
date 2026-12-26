import { test, expect, type App } from '../fixtures';
import { openEvent, eventDetail, eventOption, escapeRe, SEED, systemBack } from '../support/flows';
import { FOCUS, isLaptop, openWithFocusSongs } from '../support/live';
import { openHub } from '../support/hub';
import { EVENT_IDS, editSheet, saveSheet, sheets } from '../support/event';
import type { Locator } from '@playwright/test';

/**
 * Dec 20 feedback, block 5 H2 (lineup spots): before someone leaves a lineup
 * the admin sees which gigs stay uncovered, and a sub's agreed pay stays.
 *   192 removing Jonah lists his gigs; after it, each one offers Find a sub
 *       (the gig opens over Band members), and his answer there is "declined";
 *   193 deleting a booked sub lists the gig and says the sub is told;
 *   194 a new date: "Saved. N people told", and the booked sub with no account
 *       gets the message ready; deleting the gig asks to tell them first;
 *   195 cancelling a booked sub asks first;
 *   196 moving a sub to another spot is one step;
 *   197 a sub who said yes for $300 shows "$300 agreed".
 * The demo band (src/lib/demo/seed.ts): Marta C. drums, Jonah R. bass; subs
 * Noa B. (drums, phone only), Luca T. (bass, on BandWith), Ivo M. (keys, email only).
 */
const IDS = {
  marta: '10000002-0000-4000-8000-000000000002',
  jonah: '10000003-0000-4000-8000-000000000003',
  noa: '100007d1-0000-4000-8000-000000002001',
  ivo: '100007d2-0000-4000-8000-000000002002',
};

/** The "after" screen of a case, on this device (uploaded by CI as e2e-shots-<shard>). */
async function shot(app: App, name: string) {
  await app.settle();
  await app.page.screenshot({ path: `e2e/.results/shots/${name}-${test.info().project.name}.png` });
}

const dialog = (app: App, title: string): Locator =>
  sheets(app).filter({ has: app.page.getByText(app.t(title), { exact: true }) }).filter({ visible: true }).last();

async function openMembers(app: App) {
  await openHub(app);
  await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Members'))} \\(\\d+\\)`) }).filter({ visible: true }).first().click();
  await app.settle();
}

async function openMemberMenu(app: App, name: string) {
  await app.page.getByRole('button', { name: app.t('Actions for {name}', { name }) }).filter({ visible: true }).first().click();
  const menu = app.page.getByRole('menu').filter({ visible: true }).last();
  await expect(menu).toBeVisible();
  await expect.poll(() => menu.evaluate((m) => getComputedStyle(m).opacity)).toBe('1');
}

/** Marta said no to the wedding; Noa (no account, phone only) is asked or booked for her spot. */
async function weddingWithNoa(app: App, over: Record<string, unknown> = {}, extra?: (db: Record<string, any[]>) => void) {
  await app.editDb((db) => {
    for (const m of db.event_members) if (m.event_id === EVENT_IDS.wedding && m.user_id === IDS.marta) m.status = 'declined';
    const now = '2026-11-10T15:00:00.000Z';
    db.deputy_requests = [
      {
        id: '1000ab01-0000-4000-8000-000000000001', band_id: '10000064-0000-4000-8000-000000000100', event_id: EVENT_IDS.wedding,
        deputy_id: IDS.noa, deputy_name: 'Noa B.', replaces_user_id: IDS.marta, role: 'Drums', fee_offered: 300, currency: 'USD',
        token: 'a'.repeat(64), status: 'available', reply_note: null, responded_at: now, answer_snapshot: null, created_at: now, updated_at: now,
        ...over,
      },
    ];
    extra?.(db);
  });
}

/** Noa plays for Marta: her place asks for nobody else, and the request opens from Noa's own row. */
async function openBookedSub(app: App): Promise<Locator> {
  await openEvent(app, SEED.wedding);
  await eventDetail(app).getByRole('button', { name: new RegExp(escapeRe(app.t('Open lineup details'))) }).first().click();
  const lineup = app.page.getByRole('dialog').filter({ visible: true }).last();
  await expect(lineup.getByRole('group', { name: 'Marta C.' }).getByRole('button', { name: app.t('Find a sub', { context: 'button' }) })).toHaveCount(0);
  await lineup.getByRole('button', { name: /^Noa B\./ }).click();
  const sheet = dialog(app, 'Find a sub');
  await expect(sheet).toBeVisible();
  await app.settle();
  return sheet;
}

/** Wedding → lineup details → Find a sub next to that musician. */
async function findSubFor(app: App, name: string): Promise<Locator> {
  await openEvent(app, SEED.wedding);
  await eventDetail(app).getByRole('button', { name: new RegExp(escapeRe(app.t('Open lineup details'))) }).first().click();
  const lineup = app.page.getByRole('dialog').filter({ visible: true }).last();
  await expect(lineup).toBeVisible();
  const row = lineup.locator('div').filter({ hasText: name }).filter({ has: app.page.getByRole('button', { name: app.t('Find a sub', { context: 'button' }) }) }).last();
  await row.getByRole('button', { name: app.t('Find a sub', { context: 'button' }) }).click();
  const sheet = dialog(app, 'Find a sub');
  await expect(sheet).toBeVisible();
  await app.settle();
  return sheet;
}

test('192: removing Jonah lists his gigs, then Find a sub opens each one over Band members @smoke', async ({ app }) => {
  await openMembers(app);
  await openMemberMenu(app, 'Jonah R.');
  await app.page.getByRole('menuitem', { name: new RegExp(`^${escapeRe(app.t('Remove'))}`) }).filter({ visible: true }).first().click();
  const sheet = dialog(app, 'Remove from band?');
  const gigs = sheet.getByRole('list', { name: app.t('Gigs that lose {name}', { name: 'Jonah R.' }) });
  await expect(gigs).toContainText(SEED.wedding);
  await expect(gigs).toContainText(app.t('Needs {part}', { part: 'bass' }));
  await app.check('remove Jonah: the gigs that lose him');
  await shot(app, '192');

  await sheet.getByRole('button', { name: app.t('Remove'), exact: true }).click();
  const after = app.page.getByRole('list', { name: app.t('Gigs that need a sub') }).filter({ visible: true });
  await expect(after).toContainText(SEED.wedding);
  // His answer on the gigs to come is "declined" (292 on the server, the demo as it).
  const db = await app.readDb();
  const rows = db.event_members.filter((m) => m.user_id === IDS.jonah && m.event_id === EVENT_IDS.wedding);
  expect(rows.map((r) => r.status)).toEqual(['declined']);
  await after.locator('li').filter({ hasText: SEED.wedding }).getByRole('button', { name: app.t('Find a sub', { context: 'button' }) }).click();
  await expect(eventDetail(app)).toBeVisible();
  await expect(eventDetail(app)).toContainText(SEED.wedding);
  await app.check('the gig opened from Band members');
});

test('193: deleting a booked sub lists the gig and says Noa is told @smoke', async ({ app }) => {
  await weddingWithNoa(app);
  await openMembers(app);
  await app.page.getByRole('button', { name: /Noa B\./ }).filter({ visible: true }).first().click();
  await app.page.getByRole('button', { name: app.t('Delete sub'), exact: true }).filter({ visible: true }).last().click();
  const sheet = dialog(app, 'Delete sub?');
  const gigs = sheet.getByRole('list', { name: app.t('Gigs {name} is booked or asked for', { name: 'Noa B.' }) });
  await expect(gigs).toContainText(SEED.wedding);
  await expect(gigs).toContainText(app.t('Booked'));
  await expect(sheet).toContainText(app.t('{name} has no account: after deleting, send them the message below. The spots open again.', { name: 'Noa B.' }));
  await app.check('delete a booked sub: the gig and who tells them');
  await shot(app, '193');
  await sheet.getByRole('button', { name: app.t('Delete and tell {name}', { name: 'Noa B.' }) }).click();
  await expect(app.page.getByRole('group', { name: app.t('Message {name}', { name: 'Noa B.' }) }).filter({ visible: true })).toBeVisible();
  const db = await app.readDb();
  expect(db.deputy_requests.map((r) => r.status)).toEqual(['cancelled']);
});

test('194: a new date with a booked sub with no account: the message is ready @smoke', async ({ app }) => {
  await weddingWithNoa(app);
  await openEvent(app, SEED.wedding);
  await eventOption(app, 'Edit title, date & times');
  const sheet = editSheet(app, 'Title, date & times');
  await expect(sheet).toBeVisible();
  await app.settle();
  await sheet.locator('#ovw-date').click();
  await app.settle();
  await app.page.getByRole('button', { name: app.t('Tomorrow'), exact: true }).filter({ visible: true }).last().click();
  await app.page.getByRole('button', { name: new RegExp(`^${app.t('Select {date}', { date: '' }).trim()}`) }).filter({ visible: true }).last().click();
  await app.settle();
  await saveSheet(app, sheet);
  const tell = app.page.getByRole('dialog', { name: app.t('Tell {name}', { name: 'Noa B.' }) });
  await expect(tell).toContainText(app.t('{name} has no account. Send them the change.', { name: 'Noa B.' }));
  await expect(tell.getByRole('button', { name: 'WhatsApp' })).toBeVisible();
  // As drawn: the toast says who was told, not only "Event updated!".
  await expect(app.page.getByText(/^Saved\. \d+ (people|person) told$/).filter({ visible: true }).first()).toBeVisible();
  await app.check('gig moved: the message for Noa');
  // The save toast sits over the sheet for a few seconds: the screen without it.
  await expect(app.page.getByText(/^Saved\. \d+ (people|person) told$/)).toHaveCount(0, { timeout: 15_000 });
  await shot(app, '194');
});

test('298: a new date with Ivo booked, who we email: no message to send, the toast says it @smoke', async ({ app }) => {
  await weddingWithNoa(app, { deputy_id: IDS.ivo, deputy_name: 'Ivo M.' });
  await openEvent(app, SEED.wedding);
  await eventOption(app, 'Edit title, date & times');
  const sheet = editSheet(app, 'Title, date & times');
  await expect(sheet).toBeVisible();
  await app.settle();
  await sheet.locator('#ovw-date').click();
  await app.settle();
  await app.page.getByRole('button', { name: app.t('Tomorrow'), exact: true }).filter({ visible: true }).last().click();
  await app.page.getByRole('button', { name: new RegExp(`^${app.t('Select {date}', { date: '' }).trim()}`) }).filter({ visible: true }).last().click();
  await app.settle();
  await saveSheet(app, sheet);
  await expect(app.page.getByText(app.t('We’re emailing {name} about the change.', { name: 'Ivo M.' })).filter({ visible: true }).first()).toBeVisible();
  await expect(app.page.getByRole('dialog', { name: app.t('Tell {name}', { name: 'Ivo M.' }) })).toHaveCount(0);
  await app.check('gig moved: Ivo is emailed');
  await shot(app, '298-emailed');
});

test('194: deleting a gig with Noa booked asks to tell Noa first @smoke', async ({ app }) => {
  await weddingWithNoa(app);
  await openEvent(app, SEED.wedding);
  await eventOption(app, 'Delete this gig');
  const tell = app.page.getByRole('dialog', { name: app.t('Tell {name}', { name: 'Noa B.' }) });
  await expect(tell).toContainText(app.t('{name} has no account. Tell them the gig is off.', { name: 'Noa B.' }));
  await expect(tell.getByRole('button', { name: 'WhatsApp' })).toBeVisible();
  await app.check('delete a gig with a booked sub: tell them first');
  await shot(app, '194-delete');
  await tell.getByRole('button', { name: app.t('Confirm delete') }).click();
  await expect.poll(async () => (await app.readDb()).events.some((e) => e.id === EVENT_IDS.wedding)).toBe(false);
});

test('195: cancelling a booked sub asks first, and Keep keeps them @smoke', async ({ app }) => {
  await weddingWithNoa(app);
  const sheet = await openBookedSub(app);
  await sheet.getByRole('button', { name: app.t('Cancel request') }).click();
  const ask = app.page.getByRole('dialog', { name: app.t('Cancel {name}’s booking?', { name: 'Noa B.' }) });
  await expect(ask).toBeVisible();
  await expect(ask).toContainText(app.t('{name} has no account: tell them yourself.', { name: 'Noa B.' }));
  await app.check('cancel a booked sub: asked first');
  await shot(app, '195');
  await ask.getByRole('button', { name: app.t('Keep {name}', { name: 'Noa B.' }) }).click();
  const db = await app.readDb();
  expect(db.deputy_requests.map((r) => r.status)).toEqual(['available']);
});

test('196: a sub asked for Marta moves to Jonah’s spot in one step @smoke', async ({ app }) => {
  await weddingWithNoa(app, { status: 'pending', fee_offered: 200, responded_at: null }, (db) => {
    for (const m of db.event_members) if (m.event_id === EVENT_IDS.wedding && m.user_id === IDS.jonah) m.status = 'declined';
  });
  const sheet = await findSubFor(app, 'Jonah R.');
  // It can't be moved: the first spot stays theirs, and Try again does it.
  const faults = (v: string | null) => app.page.evaluate((f) => {
    if (f === null) localStorage.removeItem('bw-e2e-rpc-faults');
    else localStorage.setItem('bw-e2e-rpc-faults', JSON.stringify({ bw_deputy_request_move: f }));
  }, v);
  await faults('fail');
  await sheet.getByRole('button', { name: app.t('Ask for this spot instead') }).click();
  const notMoved = sheet.getByRole('alert').filter({ hasText: app.t('Not moved. {name} keeps the first spot.', { name: 'Noa B.' }) });
  await expect(notMoved).toBeVisible();
  expect((await app.readDb()).deputy_requests.map((r) => r.replaces_user_id)).toEqual([IDS.marta]);
  await notMoved.scrollIntoViewIfNeeded();
  await shot(app, '196-not-moved');
  await faults(null);
  await notMoved.getByRole('button', { name: app.t('Try again') }).click();
  await expect(notMoved).toHaveCount(0);
  await expect(sheet.getByRole('button', { name: app.t('Ask for this spot instead') })).toHaveCount(0);
  const db = await app.readDb();
  const live = db.deputy_requests.filter((r) => r.status !== 'cancelled');
  expect(live.map((r) => r.replaces_user_id)).toEqual([IDS.jonah]);
  await app.check('the sub asked for Jonah’s spot now');
  await shot(app, '196');
});

test('197: a sub who said yes for $300 shows the agreed fee @smoke', async ({ app }) => {
  await weddingWithNoa(app);
  const sheet = await openBookedSub(app);
  await expect(sheet).toContainText(app.t('Accepted'));
  await expect(sheet).toContainText(app.t('{fee} agreed', { fee: '$300' }));
  await expect(sheet).toContainText(app.t('Send recap'));
  await app.check('Find a sub: the agreed fee');
  await shot(app, '197');
});

// Security review of #736, M2: our email never went. A tap on the push opens the
// notice itself, with the message ready.
const NOTICE = '1000ab09-0000-4000-8000-000000000009';
async function noaNotEmailed(app: App) {
  const id = NOTICE;
  await app.editDb((db) => {
    db.notifications = [
      {
        id, user_id: db.band_members.find((m) => m.role === 'admin')?.user_id, band_id: '10000064-0000-4000-8000-000000000100', type: 'system',
        title: 'We couldn’t email Noa B.', body: 'Hudson Valley Wedding: send them a message.', read: false, priority: 'high', created_at: '2026-11-16T14:00:00.000Z',
        data: {
          kind: 'sub_not_emailed', server: true, email_kind: 'cancelled', event_id: EVENT_IDS.wedding, band_id: '10000064-0000-4000-8000-000000000100', band_name: 'Velvet Static',
          deputy_id: IDS.noa, deputy_name: 'Noa B.', email: null, phone: '+10000000002', event_title: 'Hudson Valley Wedding', event_date: '2026-11-21', venue: 'Glenwood Manor', role: 'Drums',
        },
      },
      ...(db.notifications ?? []),
    ];
  });
}
const tapPush = (app: App) =>
  app.page.evaluate((noticeId) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'notice', noticeId } })), NOTICE);

test('"We couldn’t email Noa": the push opens the notice with the message ready @smoke', async ({ app }) => {
  await noaNotEmailed(app);
  await tapPush(app);
  const message = app.page.getByRole('group', { name: app.t('Message {name}', { name: 'Noa B.' }) });
  await expect(message).toBeVisible();
  await expect(message.getByRole('button', { name: 'WhatsApp' })).toBeVisible();
  await app.check('the notice opened from its push');
  await shot(app, 'sub-not-emailed');
});

// Fourth check of #736, L-b: with no signal the notice can't be read; the Inbox opens with its list, never empty.
test('"We couldn’t email Noa": the notice can’t be read, the Inbox opens and lists it @smoke', async ({ app }) => {
  await noaNotEmailed(app);
  await app.page.evaluate(() => {
    (window as unknown as { __bwDemoReads?: Record<string, string> }).__bwDemoReads = { notifications: 'fail' };
  });
  await tapPush(app);
  await expect(app.page.getByText('We couldn’t email Noa B.').filter({ visible: true }).first()).toBeVisible();
  await expect(app.page.getByText(app.t('No notifications yet'))).toHaveCount(0);
  await shot(app, 'sub-not-emailed-offline');
});

// Fifth check of #736: the app was left on the Inbox, or on something opened from it.
async function openInbox(app: App) {
  await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Notifications'))}, \\d`) }).filter({ visible: true }).first().click();
  await app.settle();
}
const noaMessage = (app: App) => app.page.getByRole('group', { name: app.t('Message {name}', { name: 'Noa B.' }) }).filter({ visible: true });
/** The notice's own page is in front, with nothing drawn over it, and the Inbox it replaced has faded out. */
async function noaInFront(app: App) {
  const page = app.page.getByRole('dialog', { name: 'We couldn’t email Noa B.', exact: true });
  await page.getByRole('button', { name: 'WhatsApp' }).click({ trial: true });
  await expect(app.page.getByRole('dialog', { name: app.t('Notifications'), exact: true })).toHaveCount(0);
  await expect(noaMessage(app)).toHaveCount(1);
}

test('"We couldn’t email Noa": the push opens the notice over the open Inbox @smoke', async ({ app }) => {
  await noaNotEmailed(app);
  await openInbox(app);
  await tapPush(app);
  await noaInFront(app);
  await shot(app, 'sub-not-emailed-over-inbox');
});

test('"We couldn’t email Noa": the push opens the notice over a page opened from the Inbox @smoke', async ({ app }) => {
  await noaNotEmailed(app);
  await openInbox(app);
  await app.page.getByText(/Lyrics correction/i).filter({ visible: true }).first().click();
  await expect(app.page.getByRole('dialog', { name: app.t('Suggestions'), exact: true })).toBeVisible();
  await tapPush(app);
  await noaInFront(app);
  await shot(app, 'sub-not-emailed-over-page');
});

test.describe('from To practice', () => {
  test.use({ role: 'admin', autoOpen: false });

  test('"We couldn’t email Noa": the push opens the notice over To practice; Back shows the Inbox, never empty @smoke', async ({ app }) => {
    // A song to practise, so Home has "To practice · See all".
    await openWithFocusSongs(app, undefined, [{ id: '20000000-0000-4000-8000-000000000a01', song: FOCUS[0], preset: 'ending', daysBefore: 7 }]);
    test.skip(isLaptop(), 'Laptop pose: Home is the Band desk, with no See all');
    await noaNotEmailed(app);
    await app.page.getByTestId('to-practise-see-all').filter({ visible: true }).first().click();
    const practice = app.page.getByRole('dialog', { name: app.t('To practice'), exact: true });
    await expect(practice).toBeVisible();
    await tapPush(app);
    await noaInFront(app);
    await expect(practice).toBeHidden();
    await shot(app, 'sub-not-emailed-over-practice');
    await systemBack(app);
    await app.settle();
    await expect(app.page.getByText('We couldn’t email Noa B.').filter({ visible: true }).first()).toBeVisible();
    await expect(app.page.getByText(app.t('No notifications yet')).filter({ visible: true })).toHaveCount(0);
  });
});

test('"We couldn’t email Noa": no signal on a gig opened from the Inbox, the Inbox comes to the front @smoke', async ({ app }) => {
  await noaNotEmailed(app);
  await app.editDb((db) => {
    const rows = db.notifications ?? [];
    rows.unshift({
      ...rows[0], id: '1000ab09-0000-4000-8000-000000000010', type: 'event_update', title: 'Hudson Valley Wedding: new load-in', body: 'Load-in is now at 2 PM.',
      data: { event_id: EVENT_IDS.wedding }, reference_id: EVENT_IDS.wedding, reference_type: 'event', created_at: new Date().toISOString(),
    });
  });
  await openInbox(app);
  await app.page.getByText('Hudson Valley Wedding: new load-in').filter({ visible: true }).first().click();
  await expect(eventDetail(app)).toContainText('Hudson Valley Wedding');
  await app.page.evaluate(() => {
    (window as unknown as { __bwDemoReads?: Record<string, string> }).__bwDemoReads = { notifications: 'fail' };
  });
  await tapPush(app);
  await app.page.getByText('We couldn’t email Noa B.').filter({ visible: true }).first().click({ trial: true });
});

// Review of #736 (b45-H2-GATE.md, 7): "Stop these emails" opens a page that
// changes nothing by itself; one button stops, and it can be turned back on.
test('"Stop these emails": nothing until the button, and it can be turned back on @smoke', async ({ app }) => {
  await app.page.goto('/deputy.html?stop=demo&l=en');
  const stop = app.page.getByRole('button', { name: 'Stop these emails' });
  await expect(app.page.getByRole('heading', { name: 'Emails to this address about gigs as a sub' })).toBeVisible();
  await expect(stop).toBeVisible();
  await shot(app, 'sub-email-stop');
  await stop.click();
  await expect(app.page.getByText('They are off.')).toBeVisible();
  await shot(app, 'sub-email-stopped');
  await app.page.getByRole('button', { name: 'Turn back on' }).click();
  await expect(stop).toBeVisible();
});
