import { describe, expect, it } from 'vitest';
import { isAdminOnlyNotice, isLineupPaymentNotice, notificationBandId, shownToReader, strictAdminOf, notificationTarget, notificationTargetLabel, opensInItsBand, unreadPollNotificationIds, withDeclineNote } from './notificationRouting';

describe('money notices (UX audit B-12, B-17, W-11)', () => {
  it('"Your fee changed" opens its gig, with "Open gig"', () => {
    const t = notificationTarget('fee_changed', { event_id: 'ev-1', new_fee: 250, old_fee: 200 });
    expect(t).toEqual({ screen: 'event', eventId: 'ev-1', gig: true, focus: { kind: 'fee' } });
    expect(notificationTargetLabel(t!)).toBe('Open gig');
  });

  it("the lineup's payment notice opens the gig, the admins' copy opens finance", () => {
    const member = notificationTarget('payment_received', { event_id: 'ev-1' });
    expect(member).toEqual({ screen: 'event', eventId: 'ev-1', gig: true, focus: { kind: 'fee' } });
    expect(notificationTargetLabel(member!)).toBe('Open gig');
    expect(notificationTarget('payment_received', { event_id: 'ev-1', transaction_id: 'tx', amount: 900, currency: 'USD' })).toEqual({ screen: 'finance', focus: { kind: 'transaction', id: 'tx' } });
    expect(isLineupPaymentNotice('payment_received', { event_id: 'ev-1' })).toBe(true);
  });

  it('quotes and the admins\' payment copy are admin-only; the lineup copy and fees are not', () => {
    expect(isAdminOnlyNotice('quote_accepted', { quote_id: 'q' })).toBe(true);
    expect(isAdminOnlyNotice('payment_received', { transaction_id: 'tx', amount: 1 })).toBe(true);
    expect(isAdminOnlyNotice('payment_received', { event_id: 'ev-1' })).toBe(false);
    expect(isAdminOnlyNotice('fee_changed', { event_id: 'ev-1' })).toBe(false);
    expect(isAdminOnlyNotice('event_invite', { event_id: 'ev-1' })).toBe(false);
  });
});

describe('a missing payout flagged by a musician (Codex audit 12-17 #1)', () => {
  // 254: admins get payment_due with data.kind = payout_flagged, an event id and no amount.
  const flagged = { server: true, kind: 'payout_flagged', event_id: 'ev-1', user_id: 'u-2', band_id: 'b-1' };
  it('is not the lineup\'s "The client paid" notice', () => {
    expect(isLineupPaymentNotice('payment_due', flagged)).toBe(false);
  });
  it('is admin-only, so a former admin no longer sees it', () => {
    expect(isAdminOnlyNotice('payment_due', flagged)).toBe(true);
  });
  it("opens the gig, where the musician's payout is", () => {
    expect(notificationTarget('payment_due', flagged)).toEqual({ screen: 'event', eventId: 'ev-1', gig: true, focus: { kind: 'payout', id: 'u-2' } });
  });
});

describe("an admin's \"Marta received $200\" (254 payout_received, Codex audit 12-17 01 #6)", () => {
  const received = { server: true, kind: 'payout_received', event_id: 'ev-1', user_id: 'u-2', band_id: 'b-1' };
  it('is not the lineup\'s "The client paid" notice', () => {
    expect(isLineupPaymentNotice('payment_received', received)).toBe(false);
  });
  it('is admin-only and opens the gig', () => {
    expect(isAdminOnlyNotice('payment_received', received)).toBe(true);
    expect(notificationTarget('payment_received', received)).toEqual({ screen: 'event', eventId: 'ev-1', gig: true, focus: { kind: 'payout', id: 'u-2' } });
  });
});

describe('notificationTarget', () => {
  it('opens the event of a confirmed rehearsal', () => {
    const t = notificationTarget('rehearsal_poll_finalized', { event_id: 'ev-1', poll_id: 'p' });
    expect(t).toEqual({ screen: 'event', eventId: 'ev-1' });
    expect(notificationTargetLabel(t!)).toBe('Open event');
  });

  it('opens the vote sheet of a rehearsal poll', () => {
    const t = notificationTarget('rehearsal_poll', { poll_id: 'p-1' });
    expect(t).toEqual({ screen: 'poll', pollId: 'p-1' });
    expect(notificationTargetLabel(t!)).toBe('Vote now');
    expect(notificationTarget('rehearsal_proposal', {})).toEqual({ screen: 'event' });
  });

  it('opens chats only when the chat id is known', () => {
    expect(notificationTarget('chat_message', { chat_id: 'c-1' })).toEqual({ screen: 'chat', chatId: 'c-1' });
    expect(notificationTarget('chat_message', {})).toBeNull();
  });

  it('routes quotes, payments, invites and members', () => {
    expect(notificationTarget('quote_accepted', {})).toEqual({ screen: 'quotes' });
    expect(notificationTarget('quote_message', { quote_id: 'q-1' })).toEqual({ screen: 'quotes', quoteId: 'q-1', focus: { kind: 'quote', id: 'message' } });
    // 352: written from the contract's page, on a gig with no quote to answer from: the gig.
    expect(notificationTarget('quote_message', { kind: 'contract_message', contract_id: 'c-1', event_id: 'e-1' })).toEqual({ screen: 'event', eventId: 'e-1', gig: true });
    expect(notificationTarget('quote_message', { kind: 'contract_message', contract_id: 'c-1' })).toEqual({ screen: 'quotes' });
    expect(notificationTarget('payment_received', {})).toEqual({ screen: 'finance' });
    expect(notificationTarget('invite_received', {})).toEqual({ screen: 'invites' });
    expect(notificationTarget('member_joined', {})).toEqual({ screen: 'bandMembers' });
    expect(notificationTarget('song_added', {})).toEqual({ screen: 'repertoire' });
  });

  it('routes setlist and song summaries (107)', () => {
    // A gig's setlist: that gig. A setlist from the band's library, or a song: the repertoire.
    expect(notificationTarget('setlist_updated', { event_id: 'e-1', kind: 'summary' })).toEqual({ screen: 'event', eventId: 'e-1', focus: { kind: 'setlist' } });
    expect(notificationTarget('setlist_updated', { setlist_id: 's-1' })).toEqual({ screen: 'repertoire', focus: { kind: 'setlist', id: 's-1' } });
    expect(notificationTarget('song_updated', { song_id: 'x' })).toEqual({ screen: 'repertoire', focus: { kind: 'song', id: 'x' } });
  });

  it('opens song suggestions for admins and for the member who suggested (108)', () => {
    expect(notificationTarget('song_suggestion', { suggestion_id: 'g-1' })).toEqual({ screen: 'songSuggestions', suggestionId: 'g-1' });
    expect(notificationTarget('song_suggestion_reviewed', { suggestion_id: 'g-1', status: 'rejected' })).toEqual({ screen: 'songSuggestions', suggestionId: 'g-1' });
    expect(notificationTarget('song_suggestion', {})).toEqual({ screen: 'songSuggestions' });
  });

  it('has no screen for someone removed from a band or unknown types', () => {
    expect(notificationTarget('member_left', { removed: true })).toBeNull();
    // Walk 3-T T2: and for who left by their own hand (353).
    expect(notificationTarget('member_left', { left_self: true })).toBeNull();
    // Taken off a gig's lineup: nothing to open.
    expect(notificationTarget('event_update', { kind: 'lineup_removed', event_id: 'e' })).toBeNull();
    expect(notificationTarget('event_update', { event_id: 'e' })).toEqual({ screen: 'event', eventId: 'e' });
    expect(notificationTarget('something_else', {})).toBeNull();
  });

  it('the rehearsal summary (A4, 133) opens the rehearsal and its notes', () => {
    expect(notificationTarget('rehearsal_notes_added', { kind: 'summary', event_id: 'r1', session_id: 's1' })).toEqual({ screen: 'event', eventId: 'r1', focus: { kind: 'sessionNotes' } });
  });

  it('setlist ready for offline (170): the event, with the consent sheet', () => {
    expect(notificationTarget('live_pack_ready', { kind: 'invite', event_id: 'e1' })).toEqual({ screen: 'event', eventId: 'e1', livePack: true });
    expect(notificationTarget('live_pack_refresh', { event_id: 'e1' })).toBeNull();
  });

  it('falls back to the type inside the push payload', () => {
    expect(notificationTarget('', { type: 'event_confirmed', eventId: 'e' })).toEqual({ screen: 'event', eventId: 'e' });
  });
});

describe('notificationBandId', () => {
  it('reads the band from the column, then the payload', () => {
    expect(notificationBandId({ band_id: 'b-1', data: { band_id: 'b-2' } })).toBe('b-1');
    expect(notificationBandId({ data: { bandId: 'b-3' } })).toBe('b-3');
    expect(notificationBandId({ data: {} })).toBeUndefined();
  });
});

describe('a rehearsal date (Codex #297 B1)', () => {
  it('a session summary opens the rehearsal on the date it was about', () => {
    expect(notificationTarget('rehearsal_notes_added', { kind: 'summary', event_id: 'r1', occurrence_date: '2099-12-08' }))
      .toEqual({ screen: 'event', eventId: 'r1', date: '2099-12-08', focus: { kind: 'sessionNotes' } });
    expect(notificationTarget('rehearsal_reminder', { eventId: 'r1', occurrenceDate: '2099-12-08' }))
      .toEqual({ screen: 'event', eventId: 'r1', date: '2099-12-08' });
  });
});

describe('a poll answered from Home, not from its notification (Codex audit 12-17 #9)', () => {
  const rows = [
    { id: 'n1', type: 'rehearsal_poll', read: false, data: { poll_id: 'p-1' } },
    { id: 'n2', type: 'rehearsal_poll', read: true, data: { poll_id: 'p-1' } },
    { id: 'n3', type: 'rehearsal_poll', read: false, data: { poll_id: 'p-2' } },
    { id: 'n4', type: 'chat_message', read: false, data: { poll_id: 'p-1' } },
    { id: 'n5', type: 'rehearsal_proposal', read: false, data: { pollId: 'p-1' } },
  ];
  it('finds the unread notifications that asked for that vote', () => {
    expect(unreadPollNotificationIds(rows, 'p-1')).toEqual(['n1', 'n5']);
    expect(unreadPollNotificationIds(rows, 'p-9')).toEqual([]);
    expect(unreadPollNotificationIds(undefined, 'p-1')).toEqual([]);
  });
  it('the Home vote sheet settles them once the poll shows the vote', async () => {
    const src = (await import('@/app/AuthenticatedApp.tsx?raw')).default;
    const sheet = src.slice(src.indexOf('{votePollId && !pollNotification && ('), src.indexOf('</AnimatePresence>', src.indexOf('{votePollId && !pollNotification && (')));
    expect(sheet).toContain('onPollRead={settlePollNotices}');
  });
});

describe("the musician's note on a can't-make-it notice (Codex audit 12-17, 05 #5)", () => {
  const data = { response: 'declined', note: 'I can arrive after 9', event_id: 'e1' };
  it('comes back when the server put the translated line in its place (090)', () => {
    expect(withDeclineNote('Marco non può esserci a "Friday gig".', data)).toBe('Marco non può esserci a "Friday gig".\n“I can arrive after 9”');
  });
  it('is not said twice when the body already is the note (English)', () => {
    expect(withDeclineNote('"I can arrive after 9"', data)).toBe('"I can arrive after 9"');
  });
  it('changes nothing without a note, or for other notices', () => {
    expect(withDeclineNote('Marco can\'t make it.', { response: 'declined' })).toBe("Marco can't make it.");
    expect(withDeclineNote('Hi', { note: 'x' })).toBe('Hi');
    expect(withDeclineNote(undefined, data)).toBe('“I can arrive after 9”');
  });
  it('the inbox shows it', async () => {
    const src = (await import('@/app/components/notifications/NotificationDetailModal.tsx?raw')).default;
    expect(src).toMatch(/withDeclineNote\(n\.body, n\.data\)/);
  });
});

describe('"Sam wants to join" (256 join_request) after a hand-over (Codex rev 2 #5)', () => {
  // 256: type system, data.kind join_request, the applicant's email in the body.
  const card = { type: 'system', band_id: 'b-1', data: { kind: 'join_request', request_id: 'r-1', email: 'sam.relay@example.com' } };
  it('is admin-only', () => {
    expect(isAdminOnlyNotice(card.type, card.data)).toBe(true);
  });
  it("the requester's own \"You're in\" is not", () => {
    expect(isAdminOnlyNotice('system', { kind: 'join_request_approved', band_id: 'b-1' })).toBe(false);
  });
  it('an admin of the band reads it, a former admin no longer does; other notices stay', () => {
    const adminOf = (ids: string[]) => (bandId?: string) => !!bandId && ids.includes(bandId);
    expect(shownToReader(card, adminOf(['b-1']))).toBe(true);
    expect(shownToReader(card, adminOf([]))).toBe(false);
    expect(shownToReader({ type: 'event_update', band_id: 'b-1', data: { event_id: 'ev-1' } }, adminOf([]))).toBe(true);
    expect(shownToReader({ type: 'payment_due', band_id: 'b-1', data: { kind: 'payout_flagged', event_id: 'ev-1' } }, adminOf([]))).toBe(false);
  });
});

describe('the role for admin-only notices is the one in their own band (Codex r3 #4)', () => {
  // Admin of A and B; hands A over, then leaves A: A is gone from the list, B is active (admin).
  const card = { type: 'system', band_id: 'band-a', data: { kind: 'join_request', request_id: 'r-1', email: 'sam.relay@example.com' } };
  it("a band no longer in the list is not admin, whatever the active band's role", () => {
    const strict = strictAdminOf([{ id: 'band-b', user_role: 'admin' }], true);
    expect(strict('band-a')).toBe(false);
    expect(shownToReader(card, strict)).toBe(false);
    expect(strict('band-b')).toBe(true);
  });
  it('bands not loaded yet: the notice waits, hidden', () => {
    expect(shownToReader(card, strictAdminOf(null, true))).toBe(false);
  });
  it('a notice naming no band keeps the active role', () => {
    expect(strictAdminOf([], true)(undefined)).toBe(true);
    expect(strictAdminOf([], false)(undefined)).toBe(false);
  });
});

// b8 12-20 (migration 301): the two new notices.
describe('new band files and a poll cancelled', () => {
  it('"2 new band files" opens the band files page, for its band', () => {
    const target = notificationTarget('band_files_added', { band_id: 'b1', files: [{ id: 'f1', name: 'Rider 2027.pdf' }] });
    expect(target).toEqual({ screen: 'bandFiles', focus: { kind: 'files', parts: ['f1'] } });
    expect(notificationTargetLabel(target!)).toBe('Open band files');
  });

  it('"Poll cancelled" has nothing to open (the poll is gone)', () => {
    expect(notificationTarget('rehearsal_poll_cancelled', { poll_id: 'p1' })).toBeNull();
  });
});

// Owner, Dec 22: a notification opens the exact spot, lit (src/lib/spotlight.ts).
describe('the spot a notification lights', () => {
  const focus = (type: string, data: Record<string, unknown>) => notificationTarget(type, data)?.focus;
  const ev = { event_id: 'e1' };
  it.each<[string, Record<string, unknown>, unknown]>([
    ['task_assigned', { ...ev, kind: 'task', task_id: 't1' }, { kind: 'todo', id: 't1' }],
    // The push of a to-do, under a name the apps from before open too; several at once: the whole list (Android sends them as one text).
    ['event_task_assigned', { ...ev, task_id: 't1', task_ids: ['t1'], count: 1 }, { kind: 'todo', id: 't1' }],
    ['event_task_assigned', { ...ev, task_id: 't1', task_ids: ['t1', 't2'], count: 2 }, { kind: 'todo' }],
    ['event_task_assigned', { ...ev, task_id: 't1', task_ids: 't1,t2', count: '2' }, { kind: 'todo' }],
    ['event_invite', { ...ev, requires_rsvp: true }, { kind: 'answer' }],
    ['event_invite', { ...ev, kind: 'date_changed' }, { kind: 'answer' }],
    ['event_confirmed', { ...ev, response: 'accepted', member_name: 'Marta', member_user_id: 'u1' }, { kind: 'lineup', id: 'u1' }],
    ['member_dropped_out', { ...ev, member_name: 'Marta', member_user_id: 'u1' }, { kind: 'lineup', id: 'u1' }],
    // Written before the member's id was in it: the lineup.
    ['member_dropped_out', { ...ev, member_name: 'Marta' }, { kind: 'lineup' }],
    ['event_update', { ...ev, kind: 'answer_note', member_name: 'Marta', member_user_id: 'u1' }, { kind: 'lineup', id: 'u1' }],
    ['event_update', { ...ev, kind: 'schedule_conflict', conflict_user_id: 'u2' }, { kind: 'lineup', id: 'u2' }],
    ['event_update', { ...ev, kind: 'details', details: ['notes'] }, { kind: 'notes' }],
    ['event_update', { ...ev, kind: 'details', details: ['dress', 'meal'] }, { kind: 'notes' }],
    ['event_update', { ...ev, changes: ['date', 'venue'] }, { kind: 'details', parts: ['date', 'venue'] }],
    ['event_update', { ...ev, kind: 'stage_manager' }, { kind: 'stage' }],
    ['event_update', { ...ev, kind: 'rider_answer', contract_id: 'c1' }, { kind: 'rider' }],
    ['deputy_reply', { ...ev, deputy_request_id: 'd1', answer: 'yes' }, { kind: 'sub', id: 'd1' }],
    ['fee_changed', { ...ev, kind: 'payout_sent' }, { kind: 'fee' }],
    ['song_updated', { song_id: 's1', fields: ['key', 'tempo'] }, { kind: 'song', id: 's1', parts: ['key', 'tempo'] }],
    // Android: send-push turns every value into text.
    ['song_updated', { song_id: 's1', fields: 'key,tempo' }, { kind: 'song', id: 's1', parts: ['key', 'tempo'] }],
    ['setlist_updated', { setlist_id: 'l1', added: '2' }, { kind: 'setlist', id: 'l1', added: 2 }],
    ['quote_accepted', { quote_id: 'q1' }, { kind: 'quote', id: 'answer' }],
    ['quote_viewed', { quote_id: 'q1' }, { kind: 'quote', id: 'viewed' }],
    ['quote_message', { quote_id: 'q1', kind: 'gig_apart' }, { kind: 'quote', id: 'match' }],
    ['member_joined', { member_user_id: 'u1' }, { kind: 'member', id: 'u1' }],
    // Nothing to light: the screen itself is the answer, or the id is missing.
    ['song_added', { song_id: 's1', count: 1 }, { kind: 'song', id: 's1' }], // 337: one new song; several open the list
    ['song_added', { song_ids: ['s1', 's2'], count: 2 }, undefined],
    ['song_added', { suggested: true }, undefined],
    ['event_reminder', ev, undefined],
    ['event_cancelled', ev, undefined],
    ['live_pack_ready', ev, undefined],
    ['rehearsal_poll', { poll_id: 'p1' }, undefined],
    ['payment_received', {}, undefined],
  ])('%s %j', (type, data, expected) => {
    expect(focus(type, data)).toEqual(expected);
  });

  it('"A task for you" opens its gig or rehearsal', () => {
    expect(notificationTarget('task_assigned', { event_id: 'e1', task_id: 't1' })).toMatchObject({ screen: 'event', eventId: 'e1' });
  });

  it('to-dos on several events (308) open Home, where all of them are', () => {
    const target = notificationTarget('task_assigned', { task_id: 't1', task_ids: ['t1', 't2'], count: 2 });
    expect(target).toEqual({ screen: 'home', todos: true, focus: { kind: 'todo', parts: ['t1', 't2'] } });
    expect(notificationTargetLabel(target!)).toBe('Go to Home');
    // The date on hold keeps its own words.
    expect(notificationTargetLabel(notificationTarget('date_hold', { event_id: 'e1' })!)).toBe('Answer on Home');
  });
});

// Walk I5: a push from a band the reader has left opened that screen on the current band.
describe('screens that show one band', () => {
  it('need the notice\'s band to be one of mine', () => {
    // Whoever left a band and still pays its plan reads it, and cancels it, on the plan's page of any band.
    expect(opensInItsBand({ screen: 'plan' })).toBe(false);
    for (const screen of ['quotes', 'finance', 'bandMembers', 'repertoire', 'songSuggestions', 'bandFiles']) expect(opensInItsBand({ screen }), screen).toBe(true);
    expect(opensInItsBand({ screen: 'home', todos: true })).toBe(true);
  });

  it('what a sub or somebody invited can open does not', () => {
    for (const screen of ['event', 'chat', 'poll', 'invites', 'deputyGigs', 'notice', 'home']) expect(opensInItsBand({ screen }), screen).toBe(false);
  });

  // Second walk 12-28, G2: "cancel it in Plan" with no way there; the note before the free months end had none either.
  it('notes about the plan open the plan', () => {
    for (const kind of ['two_payers', 'plan_ending']) expect(notificationTarget('system', { kind }), kind).toEqual({ screen: 'plan' });
    expect(notificationTargetLabel({ screen: 'plan' })).toBe('See your plan');
  });
});

describe('368: the one gathered notice for a crowd at the band’s link', () => {
  const data = { kind: 'join_requests_many', band_id: 'b-1', band_name: 'Velvet Static' };
  it('opens Members, in its band, and is the admins’ only', () => {
    expect(notificationTarget('system', data)).toEqual({ screen: 'bandMembers' });
    expect(isAdminOnlyNotice('system', data)).toBe(true);
  });
});
