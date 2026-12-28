import { test, expect } from '../fixtures';
import { openEvent, eventDetail, eventOption, openEventOptions, systemBack, SEED, escapeRe } from '../support/flows';
import {
  EVENT_IDS,
  editSheet,
  gigSetlistSheet,
  expectLineup,
  openEditor,
  openLineupEditor,
  openReadiness,
  saveSheet,
  savedSetlistButton,
  songsEdit,
  sectionEdit,
  showGigSetlist, addTodo, todoRow, todosOf } from '../support/event';

/**
 * #178: an admin edits a band gig or rehearsal card by card, right in its
 * overview. Every editor saves through the same services as before and the
 * overview shows the new value at once, without leaving the event.
 */

test.describe('admin edits a gig from its overview', () => {
  test.beforeEach(async ({ app }) => {
    await openEvent(app, SEED.gigToday);
  });

  test('gigs have no bottom Edit button: every card has its own editor', async ({ app }) => {
    const detail = eventDetail(app);
    // The title & times edit is in the page's Options (U2.2 part 2).
    const options = await openEventOptions(app);
    await expect(options.getByRole('button', { name: app.t('Edit title, date & times'), exact: true })).toBeVisible();
    await systemBack(app);
    await expect(options).toBeHidden();
    await expect(detail.getByRole('button', { name: app.t('Edit venue') })).toBeVisible();
    await expect(detail.getByRole('button', { name: app.t('Edit fee') })).toBeVisible();
    // Everyone going, on its day: a phone has the lineup in a tile, and its sheet edits it.
    await expect(sectionEdit(app, 'LINEUP').or(detail.getByTestId('tile-lineup')).first()).toBeVisible();
    await expect(detail.getByRole('button', { name: app.t('EDIT'), exact: true })).toHaveCount(0);
    await app.check('gig overview (admin)');
  });

  test('Options → Edit title: a new title shows on the overview at once', async ({ app }) => {
    await eventOption(app, 'Edit title, date & times');
    const sheet = editSheet(app, 'Title, date & times');
    await expect(sheet).toBeVisible();
    await app.settle();
    await app.check('title, date & times sheet');
    await sheet.getByLabel(app.t('Event title')).fill('Rooftop Session XL');
    await saveSheet(app, sheet);
    await expect(eventDetail(app).getByRole('heading', { name: /Rooftop Session XL/i }).first()).toBeVisible();
    const db = await app.readDb();
    expect(db.events.find((e) => e.id === EVENT_IDS.rooftop)?.title).toBe('Rooftop Session XL');
  });

  test('time tiles open the same title, date & times editor', async ({ app }) => {
    const tile = eventDetail(app).getByRole('button', { name: new RegExp(`${app.t('Edit date & times')}$`) }).first();
    await openEditor(app, tile, 'Title, date & times');
    await expect(editSheet(app, 'Title, date & times').getByLabel(app.t('Event title'))).toHaveValue(SEED.gigToday);
  });

  test('venue pencil: the new address shows on the overview at once', async ({ app }) => {
    const sheet = await openEditor(app, eventDetail(app).getByRole('button', { name: app.t('Edit venue') }), 'Venue & location');
    await app.check('venue sheet');
    await sheet.getByLabel(app.t('Address')).fill('12 Water St');
    await sheet.getByLabel(app.t('City'), { exact: true }).fill('Bergamo');
    await saveSheet(app, sheet);
    await expect(eventDetail(app).getByText(/12 Water St/i).first()).toBeVisible();
  });

  test('lineup: unticking yourself takes you off the lineup', async ({ app }) => {
    await expectLineup(app, { has: [SEED.me] });
    const sheet = await openLineupEditor(app);
    await app.check('lineup sheet');
    const me = sheet.getByRole('checkbox', { name: SEED.me, exact: true });
    await expect(me).toHaveAttribute('aria-checked', 'true');
    await me.click();
    await expect(me).toHaveAttribute('aria-checked', 'false');
    await saveSheet(app, sheet);
    await expectLineup(app, { has: [SEED.members[0]], not: [SEED.me] });
    const db = await app.readDb();
    const rows = db.event_members.filter((m) => m.event_id === EVENT_IDS.rooftop);
    expect(rows.map((r) => r.user_id)).not.toContain('10000001-0000-4000-8000-000000000001');
    expect(rows).toHaveLength(4);
  });

  test('lineup: an empty lineup never invites the whole band', async ({ app }) => {
    const before = (await app.readDb()).notifications.length;
    const sheet = await openLineupEditor(app);
    for (const name of [SEED.me, ...SEED.members]) {
      const box = sheet.getByRole('checkbox', { name, exact: true });
      await box.click();
      await expect(box).toHaveAttribute('aria-checked', 'false');
    }
    const save = sheet.getByRole('button', { name: app.t('Save'), exact: true });
    if (await save.isEnabled()) {
      await save.click();
      await expect(sheet).toBeHidden();
      await app.settle();
      await expect(eventDetail(app).getByText(app.t('No musicians added yet'))).toBeVisible();
      const db = await app.readDb();
      expect(db.event_members.filter((m) => m.event_id === EVENT_IDS.rooftop)).toHaveLength(0);
      // Nobody got an invitation for it.
      const invites = db.notifications
        .slice(before)
        .filter((n) => n.type === 'event_invite');
      expect(invites).toHaveLength(0);
    } else {
      // Refusing the save is fine too: the saved lineup stays as it was.
      await sheet.getByRole('button', { name: app.t('Close'), exact: true }).first().click();
      const db = await app.readDb();
      expect(db.event_members.filter((m) => m.event_id === EVENT_IDS.rooftop)).toHaveLength(5);
    }
  });

  test('lineup: Duo preset keeps you and one more musician', async ({ app }) => {
    const sheet = await openLineupEditor(app);
    await sheet.getByRole('button', { name: app.t('Duo'), exact: true }).click();
    const ticked = async () => {
      let n = 0;
      for (const name of [SEED.me, ...SEED.members]) {
        if ((await sheet.getByRole('checkbox', { name, exact: true }).getAttribute('aria-checked')) === 'true') n++;
      }
      return n;
    };
    await expect.poll(ticked).toBe(2);
    await expect(sheet.getByRole('checkbox', { name: SEED.me, exact: true })).toHaveAttribute('aria-checked', 'true');
    await saveSheet(app, sheet);
    const db = await app.readDb();
    expect(db.event_members.filter((m) => m.event_id === EVENT_IDS.rooftop)).toHaveLength(2);
    await expectLineup(app, { has: [SEED.me], not: [SEED.members[3]] });
  });

  test('lineup: a musician’s fee is saved and the payouts follow', async ({ app }) => {
    const sheet = await openLineupEditor(app);
    await sheet.getByLabel(app.t('Fee for {name}', { name: 'Marta C.' })).fill('400');
    await saveSheet(app, sheet);
    // Payouts were 5 musicians: 300 + 4 × 250 = 1,300.
    await expect(eventDetail(app).getByText('$1,450').first()).toBeVisible();
    const db = await app.readDb();
    const marta = db.event_members.find((m) => m.event_id === EVENT_IDS.rooftop && m.user_id === '10000002-0000-4000-8000-000000000002');
    expect(Number(marta?.fee)).toBe(400);
  });

  test('fee pencil: extra band fee shows as the band fund at once', async ({ app }) => {
    await expect(eventDetail(app).getByText('$500').first()).toBeVisible();
    const sheet = await openEditor(app, eventDetail(app).getByRole('button', { name: app.t('Edit fee') }), 'Edit fee');
    await app.check('fee sheet');
    await sheet.getByLabel(app.t('Extra band fee / services')).fill('700');
    await saveSheet(app, sheet);
    await expect(eventDetail(app).getByText('$700').first()).toBeVisible();
    const db = await app.readDb();
    expect(Number(db.events.find((e) => e.id === EVENT_IDS.rooftop)?.fee)).toBe(2000);
  });

  test('fee pencil: member fees change the payouts', async ({ app }) => {
    const sheet = await openEditor(app, eventDetail(app).getByRole('button', { name: app.t('Edit fee') }), 'Edit fee');
    await sheet.getByLabel(app.t('Fee for {name}', { name: 'Sam O.' })).fill('300');
    await saveSheet(app, sheet);
    await expect(eventDetail(app).getByText('$1,350').first()).toBeVisible();
  });

  test('fee pencil: fee to be discussed (TBD)', async ({ app }) => {
    const sheet = await openEditor(app, eventDetail(app).getByRole('button', { name: app.t('Edit fee') }), 'Edit fee');
    await sheet.getByRole('button', { name: app.t('Fee to be discussed (TBD)') }).click();
    await expect(sheet.getByText(app.t('TBD'), { exact: true })).toBeVisible();
    await saveSheet(app, sheet);
    await expect(eventDetail(app).getByText(app.t('To be discussed'), { exact: true })).toBeVisible();
  });

  test('setlist: loading a saved setlist replaces the songs once saved', async ({ app }) => {
    const detail = await showGigSetlist(app);
    // As many songs as the saved setlist holds (from the seed, not a number to keep in step).
    const before = await app.readDb();
    const wedding = before.setlists.find((l) => /Wedding — dinner \+ party/.test(String(l.name)))!.id;
    const weddingCount = before.setlist_songs.filter((s) => s.setlist_id === wedding).length;
    await savedSetlistButton(app, detail).click();
    await app.page.getByRole('button', { name: /Wedding — dinner \+ party/i }).last().click();
    await expect(detail.getByRole('button', { name: 'Reorder I Wish' })).toBeVisible();
    await expect(detail.getByRole('button', { name: 'Reorder Superstition' })).toHaveCount(0);
    await app.page.getByRole('button', { name: app.t('Save'), exact: true }).last().click();
    await app.settle();
    const db = await app.readDb();
    const setlistId = db.events.find((e) => e.id === EVENT_IDS.rooftop)?.setlist_id;
    const songs = db.setlist_songs.filter((s) => s.setlist_id === setlistId);
    expect(songs).toHaveLength(weddingCount);
    // Saved: the list is read again, as in Setlists.
    await expect(detail.getByText('I Wish', { exact: true }).filter({ visible: true }).first()).toBeVisible();
    await expect(detail.getByRole('button', { name: 'Reorder I Wish' })).toHaveCount(0);
    await expect(app.page.getByRole('button', { name: app.t('Save'), exact: true })).toHaveCount(0);
  });

  test('setlist: removing a song is saved', async ({ app }) => {
    const detail = await showGigSetlist(app);
    const before = await app.readDb();
    const listId = before.events.find((e) => e.id === EVENT_IDS.rooftop)?.setlist_id;
    const count = before.setlist_songs.filter((s) => s.setlist_id === listId).length;
    await detail.getByRole('button', { name: app.t('Remove song') }).first().click();
    await expect(detail.getByRole('button', { name: 'Reorder Superstition' })).toHaveCount(0);
    await app.page.getByRole('button', { name: app.t('Save'), exact: true }).last().click();
    await app.settle();
    const db = await app.readDb();
    const setlistId = db.events.find((e) => e.id === EVENT_IDS.rooftop)?.setlist_id;
    expect(db.setlist_songs.filter((s) => s.setlist_id === setlistId)).toHaveLength(count - 1);
  });

  test('setlist: the overview is a read-only preview; + more opens the list, EDIT the editor', async ({ app }) => {
    const detail = eventDetail(app);
    const edit = sectionEdit(app, 'SETLIST');
    await expect(detail.getByRole('tablist').or(edit).first()).toBeVisible();
    test.skip((await detail.getByRole('tablist').count()) > 0, 'Tablets: the setlist is its own tab, the editor.');

    // Owner + partner 12-11: no drag handles, no ✕, no hint in the overview.
    const preview = detail.getByRole('region', { name: app.t('Setlist preview') });
    await expect(preview).toBeVisible();
    await expect(detail.getByRole('button', { name: /^Reorder / })).toHaveCount(0);
    await expect(detail.getByRole('button', { name: app.t('Remove song') })).toHaveCount(0);
    await expect(detail.getByText(app.t('Tap a song to open it, long-press and drag to reorder'))).toHaveCount(0);
    await app.check('setlist preview');

    // "+ N more songs" opens the whole setlist, read-only, with Edit setlist.
    const more = new RegExp(`^${escapeRe(app.t('+ {count} more songs', { count: 999 })).replace('999', '\\d+')}$`);
    await preview.getByRole('button', { name: more }).click();
    const sheet = gigSetlistSheet(app);
    await expect(sheet).toBeVisible();
    await expect(sheet.getByText('Superstition', { exact: true })).toBeVisible();
    await expect(sheet.getByRole('button', { name: /^Reorder / })).toHaveCount(0);
    await app.check('whole setlist, read-only');
    await sheet.getByRole('button', { name: app.t('Edit'), exact: true }).click();
    await expect(sheet.getByRole('button', { name: 'Reorder Superstition' })).toBeVisible();
    await sheet.getByRole('button', { name: app.t('Close sheet'), exact: true }).click();

    // EDIT opens the editor straight away.
    await edit.click();
    await expect(gigSetlistSheet(app).getByRole('button', { name: 'Reorder Superstition' })).toBeVisible();
    await expect(savedSetlistButton(app, gigSetlistSheet(app))).toBeVisible();
  });

  test('to-dos: use a to-do list, then add one by hand', async ({ app }) => {
    const todos = todosOf(app);
    await todos.scrollIntoViewIfNeeded();
    await app.check('to-dos, none yet');
    await todos.getByRole('button', { name: /Wedding day checklist/i }).click();
    await expect(todoRow(app, 'Contract signed')).toBeVisible();
    await expect(eventDetail(app).getByText(app.t('{done} of {total} done', { done: 0, total: 6 }), { exact: false }).filter({ visible: true }).first()).toBeVisible();
    await addTodo(app, 'Print the setlist');
    await expect(todoRow(app, 'Print the setlist')).toBeVisible();
  });

  test('client: the new name shows at once', async ({ app }) => {
    const sheet = await openEditor(app, sectionEdit(app, 'Client'), 'Client');
    await app.check('client sheet');
    await sheet.getByLabel(app.t('Client / promoter')).fill('Aurora Group');
    await saveSheet(app, sheet);
    await expect(eventDetail(app).getByText(/Aurora Group/i)).toBeVisible();
  });

  test('for the band: sets, meal and notes show at once', async ({ app }) => {
    const sheet = await openEditor(app, sectionEdit(app, 'For the band'), 'For the band');
    await app.check('for the band sheet');
    // The demo's gig says 3 already: a tap on the chosen number would take it back.
    await sheet.getByRole('button', { name: app.t('{count} sets', { count: 2 }), exact: true }).click();
    await sheet.getByLabel(app.t('Minutes for each set')).fill('40');
    await sheet.getByRole('button', { name: app.t('Included', { context: 'meal' }), exact: true }).click();
    await sheet.getByLabel(app.t('Where'), { exact: true }).fill('Staff room');
    await sheet.getByLabel(app.t('Notes for the band')).fill('Lift to the roof is behind the bar.');
    await saveSheet(app, sheet);
    const card = eventDetail(app).getByTestId('gig-for-band');
    await expect(card.getByText(app.t('{count} sets', { count: 2 }), { exact: false })).toBeVisible();
    await expect(card.getByText('Staff room')).toBeVisible();
    await expect(card.getByText('Lift to the roof is behind the bar.')).toBeVisible();
  });
});

test.describe('admin edits a rehearsal from its overview', () => {
  test.beforeEach(async ({ app }) => {
    await openEvent(app, SEED.rehearsalTomorrow);
  });

  test('rehearsals have no bottom Edit button', async ({ app }) => {
    await expect(sectionEdit(app, 'STUDIO COST')).toBeVisible();
    await expect(eventDetail(app).getByRole('button', { name: app.t('EDIT'), exact: true })).toHaveCount(0);
    await app.check('rehearsal overview (admin)');
  });

  test('studio cost: paid, then free again', async ({ app }) => {
    let sheet = await openEditor(app, sectionEdit(app, 'STUDIO COST'), 'Studio cost');
    await app.check('studio cost sheet');
    await sheet.getByRole('radio', { name: app.t('Paid') }).or(sheet.getByRole('button', { name: app.t('Paid'), exact: true })).first().click();
    await sheet.getByRole('spinbutton').fill('120');
    await saveSheet(app, sheet);
    await expect(eventDetail(app).getByText('$120').first()).toBeVisible();
    await expect(eventDetail(app).getByText(app.t('Split between {count} going', { count: 5 }))).toBeVisible();

    sheet = await openEditor(app, sectionEdit(app, 'STUDIO COST'), 'Studio cost');
    await sheet.getByRole('radio', { name: app.t('Free') }).or(sheet.getByRole('button', { name: app.t('Free'), exact: true })).first().click();
    await saveSheet(app, sheet);
    await expect(eventDetail(app).getByText('$120')).toHaveCount(0);
  });

  test('roster: you can untick yourself, but not everyone', async ({ app }) => {
    const sheet = await openLineupEditor(app, 'ATTENDANCE', 'Band roster');
    for (const name of [SEED.me, ...SEED.members]) await sheet.getByRole('checkbox', { name, exact: true }).click();
    // A rehearsal for nobody isn't one.
    await expect(sheet.getByRole('button', { name: app.t('Save'), exact: true })).toBeDisabled();
    await sheet.getByRole('checkbox', { name: SEED.members[0], exact: true }).click();
    await saveSheet(app, sheet);
    await expectLineup(app, { has: [SEED.members[0]], not: [SEED.me] });
    const db = await app.readDb();
    expect(db.event_members.filter((m) => m.event_id === EVENT_IDS.weeklyRehearsal)).toHaveLength(1);
  });

  test('focus songs: loading a saved setlist is saved and shown on the overview', async ({ app }) => {
    await songsEdit(app).click();
    const sheet = app.page.getByRole('dialog').last();
    await expect(sheet).toBeVisible();
    await savedSetlistButton(app, sheet).click();
    await app.page.getByRole('button', { name: /Rooftop set/i }).last().click();
    await expect(sheet.getByRole('button', { name: 'Reorder Superstition' })).toBeVisible();
    await sheet.getByRole('button', { name: app.t('Save'), exact: true }).click();
    await app.settle();
    // Back on the overview, the focus songs are the template's.
    await app.page.keyboard.press('Escape');
    await app.settle();
    // (2.0: the row says its key too, and opens the song.)
    await expect(eventDetail(app).getByTestId('rehearsal-songs').getByRole('button', { name: /^Superstition/ })).toBeVisible();
  });

  test('to-dos: rename one and remove another, with Undo', async ({ app }) => {
    const first = 'Learn horn lines for "I Wish"';
    await todosOf(app).getByRole('button', { name: app.t('Who and when: {title}', { title: first }) }).click();
    const words = todosOf(app).getByRole('textbox', { name: app.t('To-do'), exact: true });
    await words.fill('Learn horn lines for "Superstition"');
    await words.press('Enter');
    await expect(todoRow(app, 'Learn horn lines for "Superstition"')).toBeVisible();

    const other = 'Bring the new in-ear mixer';
    const takeOut = async () => {
      await todosOf(app).getByRole('button', { name: app.t('Who and when: {title}', { title: other }) }).click();
      await todosOf(app).getByRole('button', { name: app.t('Remove {title}', { title: other }) }).click();
      await expect(todoRow(app, other)).toHaveCount(0);
    };
    await takeOut();
    await app.page.getByRole('button', { name: app.t('Undo') }).filter({ visible: true }).last().click();
    await expect(todoRow(app, other)).toBeVisible();
    await takeOut();
    await app.settle();
  });

  test('notes: rehearsal notes are editable and show at once', async ({ app }) => {
    const sheet = await openEditor(app, sectionEdit(app, 'NOTES FOR THE BAND'), 'Notes');
    await sheet.getByLabel(app.t('Notes for the band')).fill('Bring in-ears; we record the run-through.');
    await saveSheet(app, sheet);
    await expect(eventDetail(app).getByText('Bring in-ears; we record the run-through.')).toBeVisible();
  });
});

test('a personal gig keeps its Edit, now in Options', async ({ app }) => {
  await openEvent(app, SEED.personal);
  // No card editors on a personal gig: its one Edit page is the Options row (U2.2 part 2).
  await expect(eventDetail(app).getByRole('button', { name: app.t('Edit venue') })).toHaveCount(0);
  const options = await openEventOptions(app);
  await expect(options.getByRole('button', { name: app.t('Edit'), exact: true })).toBeVisible();
  await systemBack(app);
  await expect(options).toBeHidden();
});

test.describe('Show readiness (admin)', () => {
  test('"No contract yet" opens Contracts & docs with a new contract for the gig', async ({ app }) => {
    await openEvent(app, SEED.gigToday);
    await openReadiness(app);
    const row = eventDetail(app).getByRole('button', { name: new RegExp(app.t('No contract yet')) });
    await row.scrollIntoViewIfNeeded();
    await row.click();
    await app.settle();
    // The new-contract form, filled in for this gig.
    await expect(app.page.getByRole('heading', { name: app.t('Read it, then send it'), exact: true })).toBeVisible();
    // (The form's own: on two columns the contract open beside the list waits under it.)
    const paper = app.page.getByTestId('contract-form').getByTestId('contract-paper');
    await expect(paper).toContainText(`${app.t('Performance agreement')} · ${SEED.gigToday}`);
    await expect(paper).toContainText(SEED.clients[0]);
    await app.check('new contract for the gig');
  });

  // Emulator pass 11-16 (iPad landscape): the form scrolled in the top part
  // of the pane and CREATE CONTRACT floated mid-screen over the tab bar's
  // place. Like the other composers: the form fills the pane, the action sits
  // at its bottom edge, the tab bar steps away.
  test('the new contract form fills the pane, its action pinned at the bottom', async ({ app }) => {
    await openEvent(app, SEED.gigToday);
    await openReadiness(app);
    const row = eventDetail(app).getByRole('button', { name: new RegExp(app.t('No contract yet')) });
    await row.scrollIntoViewIfNeeded();
    await row.click();
    await app.settle();
    await expect(app.page.getByRole('heading', { name: app.t('Read it, then send it'), exact: true })).toBeVisible();
    // The last button of the action bar.
    const create = app.page.getByRole('button', { name: app.t('Save for later'), exact: true });
    const layout = await create.evaluate((button) => {
      const pane = button.closest('.bw-pane-detail') as HTMLElement;
      const scroller = [...pane.querySelectorAll('div')].find((d) => getComputedStyle(d).overflowY === 'auto') as HTMLElement;
      const nav = document.querySelector('.bw-nav-bar');
      const navBox = nav && getComputedStyle(nav).display !== 'none' ? nav.getBoundingClientRect() : null;
      return {
        pane: pane.getBoundingClientRect().toJSON(),
        button: button.getBoundingClientRect().toJSON(),
        sendTop: button.parentElement!.firstElementChild!.getBoundingClientRect().top,
        scrollerBottom: scroller.getBoundingClientRect().bottom,
        navOverPane: !!navBox && navBox.height > 0 && navBox.right > pane.getBoundingClientRect().left && navBox.top < innerHeight,
      };
    });
    // The action sits at the bottom of the pane (safe area + 16), not above an empty band.
    expect(layout.pane.bottom - layout.button.bottom, 'gap under the actions').toBeLessThan(48);
    // The fields scroll down to the action bar.
    expect(layout.sendTop - layout.scrollerBottom, 'gap between the document and the action').toBeLessThan(24);
    expect(layout.navOverPane, 'tab bar over the form').toBe(false);
    await app.check('new contract form');
  });

  // Emulator pass 11-16: Back from Contracts & docs went to the Calendar. It
  // returns to the gig, whichever Back the device has: the screen's own (in
  // the Duo rail on a Duo), or the system Back (Android, Escape).
  for (const how of ['the screen Back', 'the system Back'] as const) {
    test(`@smoke opened from "No contract yet", ${how} returns to the gig`, async ({ app }) => {
      await openEvent(app, SEED.gigToday);
      await openReadiness(app);
      const row = eventDetail(app).getByRole('button', { name: new RegExp(app.t('No contract yet')) });
      await row.scrollIntoViewIfNeeded();
      await row.click();
      await app.settle();
      const form = app.page.getByRole('heading', { name: app.t('Read it, then send it'), exact: true });
      await expect(form).toBeVisible();
      await app.check('new contract from the gig');
      const hub = app.page.getByRole('heading', { name: app.t('Contracts & docs'), exact: true });
      if (how === 'the screen Back') {
        await app.button('Back', { exact: true }).last().click();
        await app.settle();
        await expect(form).toBeHidden();
        await expect(hub).toBeVisible();
        await app.button('Go back', { exact: true }).last().click();
      } else {
        await systemBack(app);
        await app.settle();
        await expect(form).toBeHidden();
        await expect(hub).toBeVisible();
        await systemBack(app);
      }
      await app.settle();
      await expect(hub).toBeHidden();
      await expect(eventDetail(app)).toBeVisible();
      await expect(eventDetail(app).getByText(SEED.gigToday).first()).toBeVisible();
      await app.check('back on the gig from Contracts & docs');
      // And the gig's own Back still closes it, back to the Calendar.
      if (how === 'the screen Back') {
        await app.button('Back', { exact: true }).last().click();
      } else {
        await systemBack(app);
      }
      await app.settle();
      await expect(eventDetail(app)).toBeHidden();
    });
  }

  // CI 11-20: a gig opened from Calendar's "Search events" (z-70) sent
  // Contracts & docs (a hub page, z-60) under the search: Back from the new
  // contract showed the search results instead of the hub.
  test('@smoke a gig opened from Search: Back from the new contract shows Contracts & docs, not the search', async ({ app }) => {
    await app.tab('Calendar');
    await app.page.getByRole('button', { name: app.t('Search events'), exact: true }).filter({ visible: true }).first().click();
    await app.page.getByPlaceholder(app.t('Search title, venue, city, client…')).filter({ visible: true }).first().fill(SEED.gigToday);
    await app.settle();
    const search = app.page.getByRole('dialog', { name: app.t('Search events') });
    await search.last().getByRole('button', { name: new RegExp(SEED.gigToday, 'i') }).first().click();
    await expect(eventDetail(app)).toBeVisible();
    await app.settle();
    await openReadiness(app);
    const row = eventDetail(app).getByRole('button', { name: new RegExp(app.t('No contract yet')) });
    await row.scrollIntoViewIfNeeded();
    await row.click();
    await app.settle();
    await expect(app.page.getByRole('heading', { name: app.t('Read it, then send it'), exact: true })).toBeVisible();
    await app.button('Back', { exact: true }).last().click();
    await app.settle();
    const hub = app.page.getByRole('heading', { name: app.t('Contracts & docs'), exact: true });
    await expect(hub).toBeVisible();
    // On top, not under the search: what's drawn at the title is the title.
    // Looked at until it is so: the new contract's form fades out over the
    // title for a moment after Back, and one look in that moment (a runner
    // drawing a frame or two a second) saw the form. A search left open
    // under the gig never goes away, and still fails here.
    await expect
      .poll(
        () =>
          hub.evaluate((h) => {
            const r = h.getBoundingClientRect();
            const el = document.elementFromPoint(r.left + Math.min(8, r.width / 2), r.top + r.height / 2);
            return !!el && h.contains(el);
          }),
        { message: 'Contracts & docs is drawn above everything' },
      )
      .toBe(true);
    await expect(search).toHaveCount(0);
    await app.button('Go back', { exact: true }).last().click();
    await app.settle();
    await expect(eventDetail(app)).toBeVisible();
    await expect(eventDetail(app).getByText(SEED.gigToday).first()).toBeVisible();
    await app.check('back on the gig opened from Search');
  });
});

// Owner, Dec 15: "No venue yet" and "No setlist yet" looked like to-dos but did
// nothing on tap. Each open row takes the admin to its fix, as the bottom button does.
test.describe('Show readiness rows open their fix (admin)', () => {
  const GIG = 'Tech Summit Afterparty';
  test.beforeEach(async ({ app }) => {
    await app.editDb((db) => {
      const gig = db.events.find((e) => e.title === GIG)!;
      gig.venue_name = null;
      gig.venue = null;
      gig.venue_address = null;
      gig.venue_city = null;
    });
    await openEvent(app, GIG);
  });

  test('"No venue yet" opens Venue & location', async ({ app }) => {
    await openReadiness(app);
    const row = eventDetail(app).getByRole('button', { name: new RegExp(app.t('No venue yet')) });
    await row.scrollIntoViewIfNeeded();
    await row.click();
    await app.settle();
    await expect(editSheet(app, 'Venue & location')).toBeVisible();
    await app.check('venue editor from readiness');
  });

  test('"No setlist yet" opens the setlist', async ({ app }) => {
    await openReadiness(app);
    const row = eventDetail(app).getByRole('button', { name: new RegExp(app.t('No setlist yet')) });
    await row.scrollIntoViewIfNeeded();
    await row.click();
    await app.settle();
    await expect(gigSetlistSheet(app)).toBeVisible();
    await app.check('setlist from readiness');
  });
});
