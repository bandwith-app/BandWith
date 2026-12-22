import { describe, expect, it } from 'vitest';
import { isAdminOnlyNotice, isLineupPaymentNotice, notificationBandId, shownToReader, strictAdminOf, notificationTarget, notificationTargetLabel, unreadPollNotificationIds, withDeclineNote } from './notificationRouting';

describe('money notices (UX audit B-12, B-17, W-11)', () => {
  it('"Your fee changed" opens its gig, with "Open gig"', () => {
    const t = notificationTarget('fee_changed', { event_id: 'ev-1', new_fee: 250, old_fee: 200 });
    expect(t).toEqual({ screen: 'event', eventId: 'ev-1', gig: true });
    expect(notificationTargetLabel(t!)).toBe('Open gig');
  });

  it("the lineup's payment notice opens the gig, the admins' copy opens finance", () => {
    const member = notificationTarget('payment_received', { event_id: 'ev-1' });
    expect(member).toEqual({ screen: 'event', eventId: 'ev-1', gig: true });
    expect(notificationTargetLabel(member!)).toBe('Open gig');
    expect(notificationTarget('payment_received', { event_id: 'ev-1', transaction_id: 'tx', amount: 900, currency: 'USD' })).toEqual({ screen: 'finance' });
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
    expect(notificationTarget('payment_due', flagged)).toEqual({ screen: 'event', eventId: 'ev-1', gig: true });
  });
});

describe("an admin's \"Marta received $200\" (254 payout_received, Codex audit 12-17 01 #6)", () => {
  const received = { server: true, kind: 'payout_received', event_id: 'ev-1', user_id: 'u-2', band_id: 'b-1' };
  it('is not the lineup\'s "The client paid" notice', () => {
    expect(isLineupPaymentNotice('payment_received', received)).toBe(false);
  });
  it('is admin-only and opens the gig', () => {
    expect(isAdminOnlyNotice('payment_received', received)).toBe(true);
    expect(notificationTarget('payment_received', received)).toEqual({ screen: 'event', eventId: 'ev-1', gig: true });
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
    expect(notificationTarget('quote_message', { quote_id: 'q-1' })).toEqual({ screen: 'quotes', quoteId: 'q-1' });
    expect(notificationTarget('payment_received', {})).toEqual({ screen: 'finance' });
    expect(notificationTarget('invite_received', {})).toEqual({ screen: 'invites' });
    expect(notificationTarget('member_joined', {})).toEqual({ screen: 'bandMembers' });
    expect(notificationTarget('song_added', {})).toEqual({ screen: 'repertoire' });
  });

  it('routes setlist and song summaries (107)', () => {
    // A gig's setlist: that gig. A setlist from the band's library, or a song: the repertoire.
    expect(notificationTarget('setlist_updated', { event_id: 'e-1', kind: 'summary' })).toEqual({ screen: 'event', eventId: 'e-1' });
    expect(notificationTarget('setlist_updated', { setlist_id: 's-1' })).toEqual({ screen: 'repertoire' });
    expect(notificationTarget('song_updated', { song_id: 'x' })).toEqual({ screen: 'repertoire' });
  });

  it('opens song suggestions for admins and for the member who suggested (108)', () => {
    expect(notificationTarget('song_suggestion', { suggestion_id: 'g-1' })).toEqual({ screen: 'songSuggestions', suggestionId: 'g-1' });
    expect(notificationTarget('song_suggestion_reviewed', { suggestion_id: 'g-1', status: 'rejected' })).toEqual({ screen: 'songSuggestions', suggestionId: 'g-1' });
    expect(notificationTarget('song_suggestion', {})).toEqual({ screen: 'songSuggestions' });
  });

  it('has no screen for someone removed from a band or unknown types', () => {
    expect(notificationTarget('member_left', { removed: true })).toBeNull();
    // Taken off a gig's lineup: nothing to open.
    expect(notificationTarget('event_update', { kind: 'lineup_removed', event_id: 'e' })).toBeNull();
    expect(notificationTarget('event_update', { event_id: 'e' })).toEqual({ screen: 'event', eventId: 'e' });
    expect(notificationTarget('something_else', {})).toBeNull();
  });

  it('the rehearsal summary (A4, 133) opens the rehearsal and its notes', () => {
    expect(notificationTarget('rehearsal_notes_added', { kind: 'summary', event_id: 'r1', session_id: 's1' })).toEqual({ screen: 'event', eventId: 'r1' });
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
      .toEqual({ screen: 'event', eventId: 'r1', date: '2099-12-08' });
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
  it('the Home vote sheet marks them read once voted', async () => {
    const src = (await import('@/app/AuthenticatedApp.tsx?raw')).default;
    const sheet = src.slice(src.indexOf('{votePollId && !pollNotification && ('), src.indexOf('</AnimatePresence>', src.indexOf('{votePollId && !pollNotification && (')));
    expect(sheet).toMatch(/markRowsRead\(unreadPollNotificationIds\(realNotifications, votePollId\)\)/);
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
    const target = notificationTarget('band_files_added', { band_id: 'b1', files: ['Rider 2027.pdf'] });
    expect(target).toEqual({ screen: 'bandFiles' });
    expect(notificationTargetLabel(target!)).toBe('Open band files');
  });

  it('"Poll cancelled" has nothing to open (the poll is gone)', () => {
    expect(notificationTarget('rehearsal_poll_cancelled', { poll_id: 'p1' })).toBeNull();
  });
});
