import { describe, expect, it } from 'vitest';
import { isAdminOnlyNotice, isLineupPaymentNotice, notificationBandId, notificationTarget, notificationTargetLabel } from './notificationRouting';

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
