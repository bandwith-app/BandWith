import { test, expect, type App } from '../fixtures';
import { eventDetail, openEvent, openEventOptions, escapeRe, SEED, openMonth } from '../support/flows';

/**
 * Dec 20 feedback, block 4 E3: cancelling and residencies. On every device
 * profile (phone, tablet, Duo postures, desktop), each test saves its "after"
 * screen in e2e/.results/shots/<case>-<profile>.png.
 * #74  Remove from archive says what goes and that nobody is told.
 * #75  Cancel gig keeps the gig (Undo, Put the gig back); Delete removes everything.
 * #99  A cancelled residency night comes back (Undo, Put it back).
 * #100 A residency of another band than the one selected lists its own people.
 * #101 End early starts with no date and counts nights and people.
 * #102 Edit all nights: 150,50 is $150.50, shown old → new before confirming.
 * #114 A date deleted whose quote could not go says so: Try again / Open the quote.
 * #118 Edit quote saved while another admin added someone: they stay, also when
 *      the lineup could not be read as the form opened (online and offline).
 */
const SAM = '10000005-0000-4000-8000-000000000005';
const JAZZ = '1000025c-0000-4000-8000-000000000604';
const TECH = '1000025d-0000-4000-8000-000000000605';
const WEDDING = '1000025a-0000-4000-8000-000000000602';
const MONTAUK = '1000025f-0000-4000-8000-000000000607';
const SID = 'e2e00000-0000-4000-8000-0000000a0290';
const BAND2 = '20000064-0000-4000-8000-000000000290';

async function shot(app: App, name: string) {
  await app.settle();
  await app.page.screenshot({ path: `e2e/.results/shots/${name}-${test.info().project.name}.png` });
}

/** The next `n` Fridays from tomorrow (demo today: Mon 16 Nov 2026), as YYYY-MM-DD. */
function nextFridays(n: number): string[] {
  const out: string[] = [];
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  while (out.length < n) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() === 5) out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  }
  return out;
}

/**
 * A residency at the Arlo Lounge, every Friday for 6 weeks. `otherBand`: it
 * belongs to Night Owls (Nina K. on keys, Theo G. on drums, Leo admin), while
 * the app keeps Velvet Static selected.
 */
async function seedResidency(app: App, otherBand = false) {
  const dates = nextFridays(6);
  await app.editDb((db, { me }) => {
    let band = db.band_members.find((m) => m.user_id === me && m.role === 'admin')!.band_id as string;
    if (otherBand) {
      const now = '2026-10-01T10:00:00Z';
      db.bands.push({ ...db.bands[0], id: BAND2, name: 'Night Owls', slug: 'night-owls', created_at: now });
      const tmpl = db.band_members.find((m) => m.user_id !== me)!;
      for (const [k, name, instrument] of [['a1', 'Nina K.', 'Keys'], ['a2', 'Theo G.', 'Drums']]) {
        const uid = `290000${k}-0000-4000-8000-000000000001`;
        db.profiles.push({ ...db.profiles[1], id: uid, email: `${k}@example.com`, full_name: name, instrument });
        db.band_members.push({ ...tmpl, id: `290000${k}-0000-4000-8000-000000000002`, band_id: BAND2, user_id: uid, role: 'member', instrument });
      }
      db.band_members.push({ ...db.band_members.find((m) => m.user_id === me)!, id: '290000a3-0000-4000-8000-000000000002', band_id: BAND2, role: 'admin' });
      band = BAND2;
    }
    const lineup = db.band_members.filter((m) => m.band_id === band && m.is_active !== false).slice(0, 3);
    const now = new Date('2026-11-01T10:00:00Z').toISOString();
    db.gig_series = db.gig_series ?? [];
    db.gig_series_members = db.gig_series_members ?? [];
    db.gig_series.push({
      id: SID, band_id: band, title: 'Arlo Lounge', venue_name: 'Arlo Lounge', venue_address: '88 Bleecker St', venue_city: 'New York',
      weekdays: [5], start_time: '21:00', end_time: '23:30', start_date: dates[0], end_date: dates[dates.length - 1],
      night_fee: 800, currency: 'USD', notes: null, status: 'active', created_by: me, created_at: now, updated_at: now,
    });
    lineup.forEach((m, i) =>
      db.gig_series_members.push({ series_id: SID, user_id: m.user_id, role: null, fee: 200, created_at: new Date(Date.now() + i).toISOString() }),
    );
    dates.forEach((d, n) => {
      const id = `e2e00000-0000-4000-8000-0000000b29${String(n).padStart(2, '0')}`;
      db.events.push({
        id, band_id: band, title: 'Arlo Lounge', event_type: 'gig', status: 'confirmed', event_date: d, date: d,
        start_time: '21:00', end_time: '23:30', venue: 'Arlo Lounge', venue_name: 'Arlo Lounge', venue_address: '88 Bleecker St',
        venue_city: 'New York', fee: 800, price: 0, currency: 'USD', notes: null, series_id: SID, created_by: me,
        created_at: now, updated_at: now, payment_status: 'pending',
      });
      lineup.forEach((m, i) =>
        db.event_members.push({
          id: `e2e00000-0000-4000-8000-0000000d${String(n).padStart(2, '0')}${String(i).padStart(2, '0')}`, created_at: now, event_id: id,
          user_id: m.user_id, role: null, fee: 200, status: 'confirmed', responded_at: now,
        }),
      );
    });
  });
  return dates;
}

/** Calendar → the residency's card (laptop pose: a night → its residency row) → its page. */
async function openResidency(app: App) {
  await app.tab('Calendar');
  await app.settle();
  if (test.info().project.name === 'duo-laptop') {
    await openEvent(app, 'Arlo Lounge');
    await eventDetail(app).getByTestId('event-residency-row').click();
  } else {
    const card = app.page.getByTestId('series-card').filter({ visible: true, hasText: 'Arlo Lounge' }).first();
    await card.scrollIntoViewIfNeeded();
    await card.click();
  }
  const page = app.page.getByTestId('residency-screen');
  await expect(page).toBeVisible();
  await app.settle();
  return page;
}

const statusOf = async (app: App, id: string) => (await app.readDb()).events.find((e) => e.id === id)?.status;

test('#74 remove from archive: what goes, and nobody is told @smoke', async ({ app }) => {
  await openEvent(app, 'Private party — Montauk');
  const sheet = await openEventOptions(app);
  await sheet.locator('[data-action="delete"]').click();
  const ask = app.page.getByRole('dialog', { name: app.t('Delete {name}?', { name: 'Private party — Montauk' }) }).last();
  await expect(ask).toBeVisible();
  await expect(ask).toContainText(app.t('Lineup, payouts and notes go too. Nobody is told.'));
  await expect(ask.getByRole('button', { name: app.t('Keep it'), exact: true }).last()).toBeVisible();
  await shot(app, '74-confirm');
  await ask.getByRole('button', { name: app.t('Delete'), exact: true }).click();
  await expect.poll(async () => (await app.readDb()).events.some((e) => e.title === 'Private party — Montauk')).toBe(false);
});

test('#75 cancel gig: told, kept, undone @smoke', async ({ app }) => {
  await openEvent(app, SEED.corporateGig);
  const sheet = await openEventOptions(app);
  const cancel = sheet.locator('[data-action="cancel"]');
  await expect(cancel).toContainText(app.t('Cancel gig'));
  await expect(sheet.locator('[data-action="delete"]')).toContainText(app.t('Removes everything'));
  await shot(app, '75-options');
  await cancel.click();
  // B2: asked first, naming the gig and who is told.
  const ask = app.page.getByRole('dialog', { name: app.t('Cancel {name}?', { name: SEED.corporateGig }) }).last();
  await expect(ask).toContainText(app.t('Money and notes stay.'));
  expect(await statusOf(app, TECH)).toBe('confirmed');
  await ask.getByRole('button', { name: app.t('Cancel gig'), exact: true }).click();
  await expect.poll(() => statusOf(app, TECH)).toBe('cancelled');
  // The gig and its page stay: it says it is cancelled, with the way back.
  await expect(eventDetail(app).getByTestId('ed-gig-cancelled')).toBeVisible();
  const undo = app.page.getByRole('button', { name: app.t('Undo'), exact: true }).filter({ visible: true }).last();
  await expect(app.page.getByText(app.t('Gig canceled'), { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await expect(undo).toBeVisible();
  await shot(app, '75-cancelled');
  await undo.click();
  await expect.poll(() => statusOf(app, TECH)).toBe('confirmed');
  await expect(eventDetail(app).getByTestId('ed-gig-cancelled')).toBeHidden();
  // Kept all along: its lineup and fee.
  const db = await app.readDb();
  expect(db.event_members.filter((m) => m.event_id === TECH).length).toBeGreaterThan(0);
  expect(Number(db.events.find((e) => e.id === TECH)?.fee)).toBe(4500);
});

test('#99 a cancelled residency night comes back @smoke', async ({ app }) => {
  const dates = await seedResidency(app);
  const page = await openResidency(app);
  const second = page.getByTestId('residency-night').nth(1);
  await second.getByRole('button', { name: app.t('Cancel this night') }).click();
  await app.page.getByRole('dialog').filter({ visible: true }).last().getByRole('button', { name: app.t('Cancel this night') }).click();
  const id = `e2e00000-0000-4000-8000-0000000b2901`;
  await expect.poll(() => statusOf(app, id)).toBe('cancelled');
  await expect(app.page.getByRole('button', { name: app.t('Undo'), exact: true }).filter({ visible: true }).last()).toBeVisible();
  const put = second.getByRole('button', { name: app.t('Put it back') });
  await expect(put).toBeEnabled();
  await shot(app, '99-cancelled');
  await put.click();
  await expect.poll(() => statusOf(app, id)).toBe('confirmed');
  expect(dates.length).toBe(6);
});

test('#100 another band’s residency lists its own people @smoke', async ({ app }) => {
  await seedResidency(app, true);
  const page = await openResidency(app);
  await page.getByRole('button', { name: app.t('Edit all upcoming nights') }).click();
  const sheet = app.page.getByRole('dialog', { name: app.t('Edit all upcoming nights') }).last();
  await expect(sheet.getByRole('button', { name: 'Nina K.' })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Theo G.' })).toBeVisible();
  await expect(sheet.getByText(app.t('Member'), { exact: true })).toHaveCount(0);
  // Velvet Static's people are not this residency's.
  await expect(sheet.getByRole('button', { name: 'Marta C.' })).toHaveCount(0);
  await shot(app, '100-edit-all');
});

test('#101 end early starts with no date, then counts nights and people @smoke', async ({ app }) => {
  await seedResidency(app);
  const page = await openResidency(app);
  await page.getByRole('button', { name: app.t('End early') }).click();
  const sheet = app.page.getByRole('dialog').filter({ visible: true }).last();
  const picker = sheet.getByLabel(app.t('Last night'));
  await expect(picker).toHaveValue('');
  await expect(sheet.getByRole('button', { name: app.t('End residency') })).toBeDisabled();
  await shot(app, '101-empty');
  const first = await picker.locator('option').nth(1).getAttribute('value');
  await picker.selectOption(first!);
  await expect(sheet.getByTestId('residency-end-summary')).toContainText(app.t('{n} nights will be canceled.', { n: 5 }));
  await expect(sheet.getByRole('button', { name: app.t('End residency') })).toBeEnabled();
  await shot(app, '101-picked');
});

test('#102 edit all nights: a decimal comma, old → new before confirming @smoke', async ({ app }) => {
  await seedResidency(app);
  const page = await openResidency(app);
  await page.getByRole('button', { name: app.t('Edit all upcoming nights') }).click();
  const sheet = app.page.getByRole('dialog', { name: app.t('Edit all upcoming nights') }).last();
  await sheet.getByLabel(app.t('The venue pays per night')).fill('150,50');
  await sheet.getByRole('button', { name: app.t('Review changes') }).click();
  const confirm = sheet.getByTestId('residency-edit-confirm');
  await expect(confirm).toContainText('$800');
  await expect(confirm).toContainText('$150.50');
  await expect(confirm).not.toContainText('→');
  await shot(app, '102-confirm');
});

test('#114 the date is deleted but its quote is not: said, with Try again and Open the quote @smoke', async ({ app }) => {
  await app.editDb((db) => {
    const q = db.quotes.find((x) => x.status === 'negotiating')!;
    q.converted_to_event_id = JAZZ;
  });
  await app.page.evaluate(() => {
    (window as unknown as { __bwDemoDeletes: Record<string, string> }).__bwDemoDeletes = { quotes: 'empty' };
  });
  await openEvent(app, SEED.tentativeGig);
  const sheet = await openEventOptions(app);
  await sheet.locator('[data-action="delete"]').click();
  await app.page.getByRole('dialog').filter({ visible: true }).last().getByRole('button', { name: app.t('Confirm delete') }).click();
  const left = app.page.getByRole('dialog', { name: app.t('Date deleted. The quote is still in Quotes.') }).last();
  await expect(left).toBeVisible();
  await expect(left.getByRole('button', { name: app.t('Try again') })).toBeVisible();
  await expect(app.page.getByText(app.t('Event deleted'), { exact: true })).toHaveCount(0);
  await shot(app, '114-quote-left');
  expect((await app.readDb()).events.some((e) => e.id === JAZZ)).toBe(false);
  // Try again, with the quotes answering now: it goes.
  await app.page.evaluate(() => {
    (window as unknown as { __bwDemoDeletes: Record<string, string> }).__bwDemoDeletes = {};
  });
  await left.getByRole('button', { name: app.t('Try again') }).click();
  await expect(left).toBeHidden();
  await expect.poll(async () => (await app.readDb()).quotes.some((x) => x.status === 'negotiating')).toBe(false);
});

for (const change of ['nothing', 'the notes'] as const) test(`#118 edit quote saved over another admin’s addition keeps it, ${change} changed @smoke`, async ({ app }) => {
  await app.editDb((db) => {
    db.event_members = db.event_members.filter((m) => !(m.event_id === JAZZ && m.user_id === SAM));
  });
  await openEvent(app, SEED.tentativeGig);
  const sheet = await openEventOptions(app);
  await sheet.locator('[data-action="edit"]').click();
  const save = app.page.getByRole('button', { name: new RegExp(`^${app.t('Save changes')}$`, 'i') }).filter({ visible: true }).last();
  await expect(save).toBeVisible();
  await app.settle();
  if (change === 'the notes') {
    const notes = app.page.locator('#event-band-notes').filter({ visible: true }).last();
    if (!(await notes.count())) await app.page.getByRole('button', { name: new RegExp(app.t('Notes'), 'i') }).filter({ visible: true }).last().click();
    await notes.fill('Trio, no drums');
  }
  // Meanwhile another admin adds Sam to the date (the demo's own data, no reload).
  await app.page.evaluate(
    ({ id, sam }) => {
      const db = (globalThis as unknown as { __bwDemoDb: () => { event_members: Record<string, unknown>[] } }).__bwDemoDb();
      const m = db.event_members.find((x) => x.event_id === id)!;
      db.event_members.push({ ...m, id: 'e2e-118-sam', user_id: sam, fee: 250, status: 'pending', responded_at: null });
    },
    { id: JAZZ, sam: SAM },
  );
  await save.click();
  await expect(save).toBeHidden();
  await expect(app.page.getByText(app.t('Saved. {name} was added meanwhile and stays on the lineup.', { name: 'Sam O.' }))).toBeVisible();
  await app.settle();
  // The demo's live data. Its stored copy is only refreshed by a write, and nothing changed writes nothing.
  expect((await jazz(app)).fees[SAM]).toBe(250);
  if (change === 'the notes') {
    const stored = await app.readDb();
    expect(stored.events.find((e) => e.id === JAZZ)?.notes).toBe('Trio, no drums');
    expect(stored.event_members.some((m) => m.event_id === JAZZ && m.user_id === SAM)).toBe(true);
  }
  await shot(app, `118-saved-${change.split(' ').pop()}`);
});

// Review B1: the wedding gig was made from a quote (events.quote_id is set).
// Cancelled, it is still the gig: its page says so, it can be put back, a
// member still sees it, and Delete never says "quote".
test('#75 a cancelled gig made from a quote stays a gig @smoke', async ({ app }) => {
  await openEvent(app, SEED.wedding);
  const sheet = await openEventOptions(app);
  await sheet.locator('[data-action="cancel"]').click();
  await expect.poll(() => statusOf(app, WEDDING)).toBe('cancelled');
  await expect(eventDetail(app).getByTestId('ed-gig-cancelled')).toBeVisible();
  // Closed and opened again: read back from the row, as after a reload.
  await app.page.getByRole('button', { name: app.t('Back'), exact: true }).filter({ visible: true }).last().click().catch(() => {});
  await openEvent(app, SEED.wedding);
  await expect(eventDetail(app).getByTestId('ed-gig-cancelled')).toBeVisible();
  await expect(eventDetail(app).getByRole('button', { name: app.t('Put the gig back'), exact: true }).first()).toBeVisible();
  const options = await openEventOptions(app);
  await expect(options.getByText(app.t('Delete this quote'))).toHaveCount(0);
  await shot(app, '75-cancelled-from-quote');
});

test.describe('as member', () => {
  test.use({ role: 'member' });
  test('#75 a member still sees a cancelled gig made from a quote as cancelled @smoke', async ({ app }) => {
    await app.editDb((db) => {
      db.events.find((e) => e.id === WEDDING)!.status = 'cancelled';
    });
    await openEvent(app, SEED.wedding);
    await expect(eventDetail(app).getByTestId('ed-gig-cancelled')).toBeVisible();
    await expect(app.page.getByText(app.t('Not confirmed yet'))).toHaveCount(0);
    await shot(app, '75-cancelled-member');
  });
});

// Re-review M2: outside its card a cancelled gig read "Draft" or had the quote
// colour: search, past events, the month, the planner, the day picker.
test('#75 a cancelled gig reads CANCELED in the month, the day, search and past events @smoke', async ({ app }) => {
  await app.editDb((db) => {
    for (const id of [WEDDING, MONTAUK, JAZZ]) db.events.find((e) => e.id === id)!.status = 'cancelled';
    // A second event on the wedding's day, so the day opens its picker.
    const tech = db.events.find((e) => e.id === TECH)!;
    tech.event_date = tech.date = '2026-11-21';
  });
  const word = app.t('CANCELED');
  const laptop = test.info().project.name === 'duo-laptop';
  await app.tab('Calendar');
  await app.settle();
  await openMonth(app);
  const cell = (date: number) => app.page.getByRole(laptop ? 'gridcell' : 'button', { name: new RegExp(`November ${date}`) }).filter({ visible: true }).first();
  // A day with nothing but a cancelled date says so.
  await expect(cell(30)).toHaveAccessibleName(new RegExp(word));
  await cell(30).scrollIntoViewIfNeeded();
  await shot(app, '75-cancelled-month');
  await cell(21).scrollIntoViewIfNeeded();
  await cell(21).click();
  // The wedding's row, in the day picker (the Planner's agenda in Laptop pose).
  const row = app.page.getByRole('button', { name: new RegExp(SEED.wedding) }).filter({ visible: true, hasText: `${word} · ` }).first();
  await expect(row).toBeVisible();
  await expect(row).not.toContainText(app.t('Draft'));
  await shot(app, '75-cancelled-day');
  if (!laptop) await app.page.getByRole('button', { name: app.t('Close day') }).click();

  await app.page.getByRole('button', { name: app.t('Search events'), exact: true }).filter({ visible: true }).first().click();
  const search = app.page.getByRole('dialog', { name: app.t('Search events') }).last();
  await search.getByPlaceholder(app.t('Search title, venue, city, client…')).fill('Hudson');
  const result = search.getByRole('listitem').filter({ hasText: SEED.wedding });
  await expect(result).toContainText(word);
  await expect(result).not.toContainText(app.t('Draft'));
  await expect(result).not.toContainText(app.t('Possible gig'));
  await shot(app, '75-cancelled-search');
  await search.getByPlaceholder(app.t('Search title, venue, city, client…')).fill('Montauk');
  await expect(search.getByRole('listitem').filter({ hasText: 'Montauk' })).toContainText(word);
  await app.page.getByRole('button', { name: app.t('Close search') }).filter({ visible: true }).last().click();
  await expect(search).toBeHidden();

  await app.page.getByRole('button', { name: app.t('Past events archive') }).filter({ visible: true }).last().click();
  const past = app.page.getByRole('button', { name: /Private party/ }).filter({ visible: true }).first();
  await expect(past).toContainText(word);
  await expect(past).not.toContainText(app.t('Draft'));
  await shot(app, '75-cancelled-past');
});

// Re-review L5: cancelled by another admin meanwhile: said, and the page shows it.
test('#75 already cancelled by another admin: the page shows it @smoke', async ({ app }) => {
  await openEvent(app, SEED.corporateGig);
  const sheet = await openEventOptions(app);
  await app.page.evaluate((id) => {
    const db = (globalThis as unknown as { __bwDemoDb: () => { events: Record<string, unknown>[] } }).__bwDemoDb();
    db.events.find((e) => e.id === id)!.status = 'cancelled';
  }, TECH);
  await sheet.locator('[data-action="cancel"]').click();
  await expect(app.page.getByText(app.t('Already canceled.')).filter({ visible: true }).first()).toBeVisible();
  await expect(eventDetail(app).getByTestId('ed-gig-cancelled')).toBeVisible();
  await shot(app, '75-already-cancelled');
});

// Re-review M1 and #118: both lineup reads fail as the edit form opens, and
// this phone has a copy of the lineup with its fees. The form works on the
// copy; saved (online, or with no signal and sent later), only what the admin
// changed is written: not even who another admin added or repriced meanwhile
// is touched.
type DemoTables = Record<string, Record<string, unknown>[]>;
const jazz = (app: App) =>
  app.page.evaluate((id) => {
    const db = (globalThis as unknown as { __bwDemoDb: () => DemoTables }).__bwDemoDb();
    const e = db.events.find((x) => x.id === id)!;
    return {
      fees: Object.fromEntries(db.event_members.filter((x) => x.event_id === id).map((x) => [String(x.user_id), Number(x.fee)])),
      total: Number(e.fee),
    };
  }, JAZZ);

/** The changes this device still has to send. */
const waitingEdits = (app: App) =>
  app.page.evaluate(async () => {
    const all = await new Promise<unknown[]>((resolve, reject) => {
      const open = indexedDB.open('bandwith_offline_db');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const store = open.result.transaction('keyval').objectStore('keyval');
        const keys = store.getAllKeys();
        const values = store.getAll();
        values.onerror = () => reject(values.error);
        values.onsuccess = () => {
          open.result.close();
          resolve(values.result.filter((_, i) => String(keys.result[i]).startsWith('bw:offline_queue:')).flat());
        };
      };
    });
    return all.length;
  });

for (const offline of [false, true]) {
  for (const change of ['the lineup untouched', 'add a person', 'take a person off'] as const) {
    test(`#118 two failed lineup reads, saved ${offline ? 'with no signal' : 'online'}, ${change}: nothing else changes @smoke`, async ({ app }) => {
      await app.editDb((db) => {
        db.event_members = db.event_members.filter((m) => !(m.event_id === JAZZ && m.user_id === SAM));
      });
      await openEvent(app, SEED.tentativeGig);
      const sheet = await openEventOptions(app);
      await app.page.evaluate(() => {
        (window as unknown as { __bwDemoReads: Record<string, string> }).__bwDemoReads = { event_members: 'fail' };
        localStorage.setItem('bw-e2e-rpc-faults', JSON.stringify({ bw_event_member_money: 'fail' }));
      });
      await sheet.locator('[data-action="edit"]').click();
      const save = app.page.getByRole('button', { name: new RegExp(`^${app.t('Save changes')}$`, 'i') }).filter({ visible: true }).last();
      await expect(save).toBeVisible();
      await app.settle();
      // The lineup part, open on the copy and said so.
      const copyNote = app.page.locator('[data-bw-stale-copy]').filter({ visible: true }).first();
      if (!(await copyNote.isVisible())) await app.page.getByText(app.t('Band & compensation'), { exact: true }).filter({ visible: true }).first().click();
      await expect(copyNote).toBeVisible();

      // Someone else on the gig (not me), whom "take a person off" takes off.
      const opened = await jazz(app);
      const names = await app.page.evaluate(() => {
        const db = (globalThis as unknown as { __bwDemoDb: () => DemoTables }).__bwDemoDb();
        return Object.fromEntries(db.profiles.map((p) => [String(p.id), String(p.full_name)]));
      });
      const others = Object.keys(opened.fees).filter((id) => names[id] !== 'Leo M.' && id !== SAM);
      expect(others.length).toBeGreaterThan(1);
      const [off, repriced] = others;
      const checkbox = (id: string) => app.page.getByRole('checkbox', { name: new RegExp(escapeRe(names[id])) }).filter({ visible: true }).first();
      if (change === 'take a person off') await checkbox(off).click();
      if (change === 'add a person') {
        await checkbox(SAM).click();
        await app.page.getByLabel(app.t('Fee for {name}', { name: names[SAM] })).filter({ visible: true }).first().fill('150');
      }
      await shot(app, `118-copy-${offline ? 'offline' : 'online'}-${change.split(' ')[0]}`);

      // The connection answers again; meanwhile another admin changed someone's fee.
      const before = await app.page.evaluate(
        ({ id, who }) => {
          (window as unknown as { __bwDemoReads: Record<string, string> }).__bwDemoReads = {};
          localStorage.removeItem('bw-e2e-rpc-faults');
          const db = (globalThis as unknown as { __bwDemoDb: () => DemoTables }).__bwDemoDb();
          const m = db.event_members.find((x) => x.event_id === id && x.user_id === who)!;
          const e = db.events.find((x) => x.id === id)!;
          e.fee = Number(e.fee) + 400 - Number(m.fee);
          m.fee = 400;
          return null;
        },
        { id: JAZZ, who: repriced },
      ).then(() => jazz(app));
      if (offline) await app.page.context().setOffline(true);
      await save.click();
      await expect(save).toBeHidden();
      if (offline) {
        expect(await waitingEdits(app)).toBeGreaterThan(0);
        await app.page.context().setOffline(false);
      }
      // Saved: online the page says so (nothing changed writes nothing); with no signal, once the queue is sent.
      if (offline) await expect.poll(() => waitingEdits(app), { timeout: 20_000 }).toBe(0);
      else await expect(app.page.getByText(app.t('Event updated!'))).toBeVisible();
      await app.page.waitForTimeout(1500);
      await app.settle();
      const after = await jazz(app);
      const fees = { ...before.fees };
      let total = before.total;
      if (change === 'add a person') {
        fees[SAM] = 150;
        total += 150;
      }
      if (change === 'take a person off') {
        total -= fees[off];
        delete fees[off];
      }
      expect(after.fees).toEqual(fees);
      expect(after.total).toBe(total);
      await expect(app.page.getByText(/meanwhile/)).toHaveCount(0);
    });
  }
}

// Re-review 2 M1: only the money read fails. Everyone's fee used to become 0.
test('#118 only the money read fails: the saved copy shows, no fee changes, and Try again reads it @smoke', async ({ app }) => {
  const fees = () =>
    app.page.evaluate(
      (id) => (globalThis as unknown as { __bwDemoDb: () => { event_members: Record<string, unknown>[] } }).__bwDemoDb().event_members.filter((x) => x.event_id === id).map((x) => `${x.user_id} ${Number(x.fee)}`).sort(),
      JAZZ,
    );
  await openEvent(app, SEED.tentativeGig);
  const before = await fees();
  expect(before.some((f) => !f.endsWith(' 0'))).toBe(true);
  const sheet = await openEventOptions(app);
  await app.page.evaluate(() => localStorage.setItem('bw-e2e-rpc-faults', JSON.stringify({ bw_event_member_money: 'fail' })));
  await sheet.locator('[data-action="edit"]').click();
  const failed = app.page.locator('[data-bw-stale-copy]').filter({ visible: true }).first();
  await app.settle();
  if (!(await failed.isVisible())) await app.page.getByText(app.t('Band & compensation'), { exact: true }).filter({ visible: true }).first().click();
  await expect(failed).toBeVisible();
  await shot(app, '118-lineup-saved-copy');
  await app.page.evaluate(() => localStorage.removeItem('bw-e2e-rpc-faults'));
  await failed.getByRole('button', { name: app.t('Try again') }).click();
  await expect(failed).toBeHidden();
  await shot(app, '118-lineup-loaded-again');
  const save = app.page.getByRole('button', { name: new RegExp(`^${app.t('Save changes')}$`, 'i') }).filter({ visible: true }).last();
  await save.click();
  await expect(save).toBeHidden();
  await app.settle();
  expect(await fees()).toEqual(before);
});
