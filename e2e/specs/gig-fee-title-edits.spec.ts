import { test, expect, type App } from '../fixtures';
import { openEvent, eventOption, eventDetail, escapeRe, SEED } from '../support/flows';
import { EVENT_IDS, editSheet, openEditor, openLineupEditor, saveSheet, openEditPageFromSetlist } from '../support/event';

/**
 * Urgent 12-20, cases 70, 71 and 73: a gig's fee, lineup and title edits.
 * #70 Edit lineup never changes what the client pays: a $300 musician added
 *     to a $1,500 gig (the client accepted $1,500) leaves it at $1,500, the
 *     band's share goes down. Edit fee is where the fee changes.
 * #71 Edit fee brought to $0 saves $0 (the old fee came back).
 * #73 A gig with no start time: correcting the title changes the title only
 *     (20:00 was saved, every yes went back to pending, the band was told the
 *     gig moved to 8 PM); 8 PM itself can be picked and saved.
 */
const SAM = '10000005-0000-4000-8000-000000000005';
const TECH = '1000025d-0000-4000-8000-000000000605';

/** A picture of the new state on this device (untracked, for the hub's review). */
async function shot(app: App, name: string) {
  await app.settle();
  await app.page.screenshot({ path: `.urg-shots/${name}-${test.info().project.name}.png` });
}

/** The wedding at $1,500 (the accepted quote too), four musicians at $250, Sam ($300) not on it. */
async function weddingAt1500(app: App) {
  await app.editDb((db) => {
    const w = db.events.find((e) => e.id === EVENT_IDS.wedding)!;
    w.fee = 1500;
    w.internal_notes = null;
    for (const m of db.event_members) if (m.event_id === EVENT_IDS.wedding) m.fee = 250;
    db.event_members = db.event_members.filter((m) => !(m.event_id === EVENT_IDS.wedding && m.user_id === SAM));
    db.band_members.find((m) => m.user_id === SAM)!.default_fee = 300;
    const q = db.quotes.find((x) => x.converted_to_event_id === EVENT_IDS.wedding)!;
    Object.assign(q, { base_fee: 1500, sound_fee: 0, total: 1500 });
    if ('total_amount' in q) q.total_amount = 1500;
    if ('subtotal' in q) q.subtotal = 1500;
  });
}
const feeOf = async (app: App, id: string) => Number((await app.readDb()).events.find((e) => e.id === id)?.fee);

test('70: a musician added in Edit lineup keeps what the client pays; the band’s share changes @smoke', async ({ app }) => {
  await weddingAt1500(app);
  await openEvent(app, SEED.wedding);
  const sheet = await openLineupEditor(app);
  await sheet.getByRole('checkbox', { name: 'Sam O.', exact: true }).click();
  // Four at $250 and Sam at $300 out of $1,500: the band keeps $200.
  await expect(sheet).toContainText(/1,500/);
  await expect(sheet).toContainText(/200/);
  await sheet.getByText(app.t('Gig fee'), { exact: true }).scrollIntoViewIfNeeded();
  await app.check('lineup sheet: the gig fee stays');
  await shot(app, '70-lineup-sheet');
  await saveSheet(app, sheet);
  expect(await feeOf(app, EVENT_IDS.wedding)).toBe(1500);
  const sam = (await app.readDb()).event_members.find((m) => m.event_id === EVENT_IDS.wedding && m.user_id === SAM);
  expect(Number(sam?.fee)).toBe(300);

  // Taken off again: still $1,500.
  const again = await openLineupEditor(app);
  await again.getByRole('checkbox', { name: 'Marta C.', exact: true }).click();
  await saveSheet(app, again);
  expect(await feeOf(app, EVENT_IDS.wedding)).toBe(1500);
});

test('70: musicians costing more than the gig: the sheet says so, the fee stays @smoke', async ({ app }) => {
  await weddingAt1500(app);
  await app.editDb((db) => {
    db.events.find((e) => e.id === EVENT_IDS.wedding)!.fee = 1000;
  });
  await openEvent(app, SEED.wedding);
  const sheet = await openLineupEditor(app);
  await sheet.getByRole('checkbox', { name: 'Sam O.', exact: true }).click();
  const note = sheet.getByText(app.t('The musicians cost more than the gig fee. To change what the client pays, use Edit fee.'));
  await note.scrollIntoViewIfNeeded();
  await expect(note).toBeVisible();
  await app.check('lineup sheet: musicians over the gig fee');
  await shot(app, '70-lineup-over');
  await saveSheet(app, sheet);
  expect(await feeOf(app, EVENT_IDS.wedding)).toBe(1000);
});

// Review of 15f6cebd9: the lineup costs more than the gig fee ($1,300 for a
// $1,000 gig). Edit fee opened on $1,300, already changed, and Save raised the
// client's price. It opens on the gig fee, with nothing to save.
test('70: Edit fee opens on the gig fee when the musicians cost more; a change moves it only by what changed @smoke', async ({ app }) => {
  await weddingAt1500(app);
  await app.editDb((db) => {
    db.events.find((e) => e.id === EVENT_IDS.wedding)!.fee = 1000;
    for (const m of db.event_members) if (m.event_id === EVENT_IDS.wedding) m.fee = 325;
  });
  await openEvent(app, SEED.wedding);
  let sheet = await openEditor(app, eventDetail(app).getByRole('button', { name: app.t('Edit fee') }), 'Edit fee');
  await expect(sheet).toContainText(/1,000/);
  await expect(sheet).not.toContainText(/1,300/);
  // Third review: Edit fee's own line, not "use Edit fee".
  const shortfall = sheet.getByText(app.t('The musicians cost more than the gig fee. The client’s price moves only by what you change.'));
  await expect(shortfall).toBeVisible();
  await expect(sheet.getByRole('button', { name: app.t('Save'), exact: true })).toBeDisabled();
  await shortfall.scrollIntoViewIfNeeded();
  await app.check('fee sheet: the gig fee, not the musicians');
  await shot(app, '70-fee-sheet-shortfall');
  await sheet.getByRole('button', { name: app.t('Close'), exact: true }).first().click();
  await expect(sheet).toBeHidden();
  expect(await feeOf(app, EVENT_IDS.wedding)).toBe(1000);

  // Second review: one musician $25 lower takes $25 off the gig ($1,000 →
  // $975), never musicians + extra ($1,275).
  sheet = await openEditor(app, eventDetail(app).getByRole('button', { name: app.t('Edit fee') }), 'Edit fee');
  await sheet.getByLabel(app.t('Fee for {name}', { name: SEED.members[0] })).fill('300');
  await expect(sheet).toContainText(/975/);
  // Off the accepted quote: the reason is asked, as for any fee change.
  await sheet.getByLabel(app.t('Why it differs (required)')).fill('Cash discount');
  await saveSheet(app, sheet);
  expect(await feeOf(app, EVENT_IDS.wedding)).toBe(975);
});

/** Another admin changes Marta's fee: the demo's own data, without a reload. */
const martaGets = (app: App, fee: number) =>
  app.page.evaluate(
    ({ id, amount }) => {
      const db = (globalThis as unknown as { __bwDemoDb: () => Record<string, Record<string, unknown>[]> }).__bwDemoDb();
      const marta = db.profiles.find((p) => p.full_name === 'Marta C.')!;
      db.event_members.find((m) => m.event_id === id && m.user_id === marta.id)!.fee = amount;
    },
    { id: EVENT_IDS.wedding, amount: fee },
  );
/** What the demo's database has now (the other admin's change was made in it, not saved to the device). */
const feesOnWedding = (app: App) =>
  app.page.evaluate((id) => {
    const db = (globalThis as unknown as { __bwDemoDb: () => Record<string, Record<string, unknown>[]> }).__bwDemoDb();
    return db.event_members.filter((m) => m.event_id === id).map((m) => Number(m.fee)).sort((a, b) => a - b);
  }, EVENT_IDS.wedding);

test('118: a musician’s fee someone else changed meanwhile is not overwritten @smoke', async ({ app }) => {
  await weddingAt1500(app);
  await openEvent(app, SEED.wedding);
  const sheet = await openLineupEditor(app);
  const marta = sheet.getByLabel(app.t('Fee for {name}', { name: 'Marta C.' }));
  await marta.fill('280');
  await martaGets(app, 320);
  await sheet.getByRole('button', { name: app.t('Save'), exact: true }).click();
  await expect(sheet.getByText(app.t('Changed elsewhere. Reload to see the latest.'))).toBeVisible();
  await app.check('lineup sheet: a fee changed elsewhere');
  await shot(app, '118-lineup-changed-elsewhere');
  expect(await feesOnWedding(app)).toEqual([250, 250, 250, 320]);
  // The sheet shows the latest; typed again, it is saved.
  await expect(marta).toHaveValue('320');
  await marta.fill('330');
  await saveSheet(app, sheet);
  expect(await feesOnWedding(app)).toEqual([250, 250, 250, 330]);
});

test('118: an offline fee change refused says why and keeps what was typed @smoke', async ({ app }) => {
  await weddingAt1500(app);
  await openEvent(app, SEED.wedding);
  await app.page.context().setOffline(true);
  const sheet = await openLineupEditor(app);
  await sheet.getByLabel(app.t('Fee for {name}', { name: 'Marta C.' })).fill('280');
  await saveSheet(app, sheet);
  await martaGets(app, 320);
  await app.page.context().setOffline(false);
  await expect(app.page.getByText(/^Someone else changed the fees of .+ meanwhile, so yours weren’t saved\./).first()).toBeVisible({ timeout: 20_000 });
  await shot(app, '118-offline-refused-toast');
  expect(await feesOnWedding(app)).toEqual([250, 250, 250, 320]);
  const kept = await app.page.evaluate(() => Object.entries(localStorage).filter(([k]) => /refused/i.test(k)).map(([, v]) => v).join());
  expect(kept).toContain('Marta C.: $280');
});

test('71: Edit fee brought to $0 saves $0', async ({ app }) => {
  await openEvent(app, SEED.gigToday);
  const sheet = await openEditor(app, eventDetail(app).getByRole('button', { name: app.t('Edit fee') }), 'Edit fee');
  for (const name of [SEED.me, ...SEED.members]) await sheet.getByLabel(app.t('Fee for {name}', { name })).fill('0');
  await sheet.getByLabel(app.t('Extra band fee / services')).fill('0');
  await saveSheet(app, sheet);
  expect(await feeOf(app, EVENT_IDS.rooftop)).toBe(0);
  // Reopened: nothing came back as an extra band fee. With nothing for anybody the page says "No fee set", and its button is the way to one.
  const reopened = await openEditor(app, eventDetail(app).getByRole('button', { name: app.t('Set the fee') }), 'Edit fee');
  await expect(reopened.getByLabel(app.t('Extra band fee / services'))).toHaveValue('');
  await app.check('fee sheet at $0');
});

test('73: a gig with no start time: a title edit changes the title only; 8 PM can be saved @smoke', async ({ app }) => {
  // Two edits one after the other: every step works on the open Duo, but on a slow CI machine they need just over 60 s.
  test.slow(['duo-laptop', 'duo-open'].includes(test.info().project.name), 'two edits, about a second a step');
  await app.editDb((db) => {
    const e = db.events.find((x) => x.id === TECH)!;
    e.start_time = null;
    e.time = null;
  });
  const answersBefore = (await app.readDb()).event_members.filter((m) => m.event_id === TECH).map((m) => `${m.user_id}:${m.status}`);
  expect(answersBefore.some((a) => a.endsWith(':confirmed'))).toBe(true);
  const before = (await app.readDb()).notifications.length;

  await openEvent(app, SEED.corporateGig);
  await eventOption(app, 'Edit title, date & times');
  let sheet = editSheet(app, 'Title, date & times');
  await expect(sheet).toBeVisible();
  await app.settle();
  // The start time is empty, not 8:00 PM.
  await expect(sheet.locator('#ovw-start')).toHaveText(app.t('Add'));
  await sheet.getByLabel(app.t('Event title')).fill('Tech Summit Afterparty (Northwind)');
  await expect(sheet.getByRole('note')).toHaveCount(0);
  await app.check('title sheet: no start time');
  await shot(app, '73-title-sheet');
  await saveSheet(app, sheet);

  let db = await app.readDb();
  const tech = db.events.find((x) => x.id === TECH)!;
  expect(tech.title).toBe('Tech Summit Afterparty (Northwind)');
  expect(tech.start_time ?? null).toBeNull();
  expect(db.event_members.filter((m) => m.event_id === TECH).map((m) => `${m.user_id}:${m.status}`)).toEqual(answersBefore);
  expect(db.notifications.slice(before).filter((n) => n.reference_id === TECH)).toHaveLength(0);

  // 8 PM picked by hand: Save is on, and 20:00 is saved.
  await eventOption(app, 'Edit title, date & times');
  sheet = editSheet(app, 'Title, date & times');
  await expect(sheet).toBeVisible();
  await app.settle();
  await sheet.locator('#ovw-start').click();
  await app.settle();
  // The wheel opens on 8 PM: "Select", said "Select 8 PM".
  const setTime = new RegExp(`^${app.t('Select {date}', { date: '' }).trim()}.*8`);
  await app.page.getByRole('button', { name: setTime }).filter({ visible: true }).last().click();
  await app.settle();
  await expect(sheet.locator('#ovw-start')).toHaveText(/^8(:00)?\s?PM$/);
  await shot(app, '73-picked-8pm');
  await saveSheet(app, sheet);
  db = await app.readDb();
  expect(String(db.events.find((x) => x.id === TECH)!.start_time).slice(0, 5)).toBe('20:00');
});

test('73: the full Edit page keeps a gig with no start or end time without them @smoke', async ({ app }) => {
  // The setlist has a row with no song, so its EDIT opens the full Edit page.
  const SETLIST = '10000999-0000-4000-8000-000000000999';
  await app.editDb((db) => {
    const e = db.events.find((x) => x.id === TECH)!;
    e.start_time = null;
    e.time = null;
    // Third review: no end time either (23:30 was saved on any edit).
    e.end_time = null;
    e.setlist_id = SETLIST;
    db.setlists.push({ id: SETLIST, band_id: db.bands[0].id, name: 'Afterparty set', description: null, is_template: false, song_count: 1, total_duration_seconds: 0, created_by: e.created_by, created_at: e.created_at, updated_at: e.created_at });
    db.setlist_songs.push({ id: '10000998-0000-4000-8000-000000000998', setlist_id: SETLIST, song_id: null, position: 1, set_number: 1, notes: null, created_at: e.created_at });
  });
  const answersBefore = (await app.readDb()).event_members.filter((m) => m.event_id === TECH).map((m) => `${m.user_id}:${m.status}`);
  expect(answersBefore.some((a) => a.endsWith(':confirmed'))).toBe(true);
  const before = (await app.readDb()).notifications.length;

  await openEvent(app, SEED.corporateGig);
  await openEditPageFromSetlist(app);
  const section = app.page.getByRole('button', { name: new RegExp(app.t('Date, time & venue'), 'i') }).filter({ visible: true }).first();
  await expect(section).toBeVisible();
  // The section says the day and the place, not the 7 PM placeholder (nor 8 PM).
  await expect(section).not.toContainText(/\d PM/);
  // The section may already be open (the wizard opens on it from the setlist).
  await app.settle();
  const start = app.page.locator('#cem-start-time').filter({ visible: true }).first();
  if (!(await start.isVisible())) {
    await section.click();
    await app.settle();
  }
  // No start time: "Add", not 8 PM (nor the 7 PM placeholder).
  await start.scrollIntoViewIfNeeded();
  await expect(start).toHaveText(app.t('Add'));
  await expect(app.page.locator('#cem-end-time').filter({ visible: true }).first()).toHaveText(app.t('Add'));
  await expect(app.page.getByTestId('date-reask-note')).toHaveCount(0);
  await app.check('edit page: no start time');
  await shot(app, '73-edit-page-no-time');
  await app.page.getByRole('button', { name: app.t('Save changes'), exact: true }).filter({ visible: true }).last().click();
  await expect(app.page.locator('#cem-start-time')).toHaveCount(0);
  await app.settle();

  const db = await app.readDb();
  expect(db.events.find((x) => x.id === TECH)!.start_time ?? null).toBeNull();
  expect(db.events.find((x) => x.id === TECH)!.end_time ?? null).toBeNull();
  expect(db.event_members.filter((m) => m.event_id === TECH).map((m) => `${m.user_id}:${m.status}`)).toEqual(answersBefore);
  expect(db.notifications.slice(before).filter((n) => n.reference_id === TECH)).toHaveLength(0);
});

test('73: a quote edited while another admin confirmed its gig: the gig keeps its day and time, and says so @smoke', async ({ app }) => {
  const W = EVENT_IDS.wedding;
  await app.editDb((db) => {
    db.events.find((e) => e.id === W)!.status = 'tentative';
    const q = db.quotes.find((x) => x.converted_to_event_id === W)!;
    // Not yet accepted: an accepted one is changed only with the client's yes (the test below).
    q.status = 'sent';
    // No client link: nothing is republished (that has its own message).
    db.quote_links = db.quote_links.filter((l) => l.quote_id !== q.id);
  });
  const before = (await app.readDb()).events.find((e) => e.id === W)!;
  const next = new Date(`${before.event_date}T12:00:00`);
  next.setDate(next.getDate() + 1);
  const movedTo = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`;

  await openEvent(app, SEED.wedding);
  await eventOption(app, 'Edit quote');
  const save = app.page.getByRole('button', { name: app.t('Save'), exact: true }).filter({ visible: true }).last();
  await expect(save).toBeVisible();
  await app.settle();
  // A new title is typed.
  const TITLE = 'Hudson Valley Wedding (Parker)';
  const details = app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Kind of event and details'))}`) }).filter({ visible: true }).first();
  if ((await details.getAttribute('aria-expanded')) !== 'true') await details.click();
  await app.settle();
  await app.page.getByLabel(app.t('Event title')).filter({ visible: true }).first().fill(TITLE);
  // Meanwhile another admin confirms the gig and moves it a day later
  // (the demo's own data, changed without a reload).
  await app.page.evaluate(
    ({ id, day }) => {
      const db = (globalThis as unknown as { __bwDemoDb: () => { events: Record<string, unknown>[] } }).__bwDemoDb();
      const e = db.events.find((x) => x.id === id)!;
      e.status = 'confirmed';
      e.event_date = day;
    },
    { id: W, day: movedTo },
  );
  await save.click();
  await expect(app.page.getByText(app.t('The gig was confirmed meanwhile: its day and time stay.'))).toBeVisible();
  await shot(app, '73-quote-edit-confirmed-meanwhile');

  const after = (await app.readDb()).events.find((e) => e.id === W)!;
  expect(after.title).toBe(TITLE);
  expect(after.status).toBe('confirmed');
  expect(after.event_date).toBe(movedTo);
  expect(after.start_time).toBe(before.start_time);
  expect(after.end_time).toBe(before.end_time);
});
test('73: an accepted quote edited while its gig was confirmed and moved: the client is asked, and the gig keeps that day', async ({ app }) => {
  const W = EVENT_IDS.wedding;
  await app.editDb((db) => {
    db.events.find((e) => e.id === W)!.status = 'tentative';
    const q = db.quotes.find((x) => x.converted_to_event_id === W)!;
    // No client link: nothing is republished (that has its own message).
    db.quote_links = db.quote_links.filter((l) => l.quote_id !== q.id);
  });
  const before = (await app.readDb()).events.find((e) => e.id === W)!;
  const next = new Date(`${before.event_date}T12:00:00`);
  next.setDate(next.getDate() + 1);
  const movedTo = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`;

  await openEvent(app, SEED.wedding);
  await eventOption(app, 'Edit quote');
  const save = app.page.getByRole('button', { name: app.t('Save'), exact: true }).filter({ visible: true }).last();
  await expect(save).toBeVisible();
  await app.settle();
  // The client accepted this quote: with nothing typed, Save only closes it (2.0). So a new title is typed.
  const TITLE = 'Hudson Valley Wedding (Parker)';
  const details = app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Kind of event and details'))}`) }).filter({ visible: true }).first();
  if ((await details.getAttribute('aria-expanded')) !== 'true') await details.click();
  await app.settle();
  await app.page.getByLabel(app.t('Event title')).filter({ visible: true }).first().fill(TITLE);
  // Meanwhile another admin confirms the gig and moves it a day later
  // (the demo's own data, changed without a reload).
  await app.page.evaluate(
    ({ id, day }) => {
      const db = (globalThis as unknown as { __bwDemoDb: () => { events: Record<string, unknown>[] } }).__bwDemoDb();
      const e = db.events.find((x) => x.id === id)!;
      e.status = 'confirmed';
      e.event_date = day;
    },
    { id: W, day: movedTo },
  );
  await save.click();
  // F1: over the client's yes nothing is saved by itself.
  const ask = app.page.getByRole('dialog', { name: app.t('Ask the client about the change?'), exact: true });
  await expect(ask).toBeVisible();
  const kept = async () => {
    const e = (await app.readDb()).events.find((x) => x.id === W)!;
    return [e.status, e.event_date, e.start_time, e.end_time];
  };
  await ask.getByRole('button', { name: app.t('Already agreed'), exact: true }).click();
  await expect(app.page.getByText(app.t('The quote and the gig say the change now.'))).toBeVisible();
  expect(await kept()).toEqual(['confirmed', movedTo, before.start_time, before.end_time]);
});

