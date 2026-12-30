import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * A quote accepted (migration 246, owner's quote list 12-15 point 2): Home
 * keeps a card until it is dealt with. Admins: "Quote accepted – create the
 * gig". Members: "Date confirmed" (day, time, place, never the client or
 * money) until Close, which is stored per account.
 */
const rpc = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import { ackQuoteReminder, confirmedEventIds, fetchMyQuoteReminders, shownReminders, toQuoteReminder, type QuoteReminder } from '@/lib/quoteReminders';
import { DATE_HOLDS_CHANGED, refreshesDateHolds } from '@/lib/dateHolds';
import { yourTurn } from '@/lib/yourTurn';

const memberRow = {
  kind: 'date_confirmed', quote_id: 'q1', band_id: 'b1', band_name: 'The Hudson Horns', event_id: 'e1',
  event_date: '2027-01-04', start_time: '20:00:00', end_time: '23:00:00', venue_name: 'Brooklyn Bowl', venue_city: 'Brooklyn',
  client_name: 'Riverside Events', title: 'Holiday Party', accepted_at: null, acked: false,
};
const adminRow = { ...memberRow, kind: 'create_gig', quote_id: 'q2', band_id: 'b1', event_id: null };

beforeEach(() => rpc.mockReset());

describe('quote reminders (246)', () => {
  it("a member's card never carries the client or the title, even if the server sent them", () => {
    const r = toQuoteReminder(memberRow)!;
    expect(r).toMatchObject({ kind: 'date_confirmed', date: '2027-01-04', venueName: 'Brooklyn Bowl', venueCity: 'Brooklyn', acked: false });
    expect(r.clientName).toBeNull();
    expect(r.title).toBeNull();
  });

  it("an admin's card keeps client and title; a member's card needs a day", () => {
    expect(toQuoteReminder(adminRow)).toMatchObject({ kind: 'create_gig', clientName: 'Riverside Events', title: 'Holiday Party', eventId: null });
    expect(toQuoteReminder({ ...memberRow, event_date: null })).toBeNull();
    expect(toQuoteReminder({ ...memberRow, kind: 'other' })).toBeNull();
  });

  it("Home shows members' cards until acked, admins' only for the band on screen", () => {
    const list = [
      toQuoteReminder(memberRow)!,
      toQuoteReminder({ ...memberRow, quote_id: 'q3', acked: true })!,
      toQuoteReminder(adminRow)!,
      toQuoteReminder({ ...adminRow, quote_id: 'q4', band_id: 'b2' })!,
    ];
    expect(shownReminders(list, 'b1').map((r) => r.quoteId)).toEqual(['q1', 'q2']);
    expect(shownReminders(list, null).map((r) => r.quoteId)).toEqual(['q1']);
    // Acked or not, a confirmed date is no longer a possible gig to answer.
    expect([...confirmedEventIds(list)]).toEqual(['e1']);
  });

  it('a database before 246 has no such RPC: no cards, no error', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } });
    expect(await fetchMyQuoteReminders()).toEqual({ data: [], error: null });
    rpc.mockResolvedValueOnce({ data: [memberRow, adminRow], error: null });
    const res = await fetchMyQuoteReminders();
    expect(rpc).toHaveBeenLastCalledWith('bw_my_quote_reminders');
    expect(res.data.map((r) => r.kind)).toEqual(['date_confirmed', 'create_gig']);
  });

  it('Close goes to the server and reloads every list on screen', async () => {
    const heard = vi.fn();
    window.addEventListener(DATE_HOLDS_CHANGED, heard);
    rpc.mockResolvedValueOnce({ data: true, error: null });
    expect(await ackQuoteReminder('q1')).toEqual({ error: null });
    expect(rpc).toHaveBeenCalledWith('bw_quote_reminder_ack', { p_quote_id: 'q1' });
    expect(heard).toHaveBeenCalled();
    window.removeEventListener(DATE_HOLDS_CHANGED, heard);
  });

  it('a quote accepted or declined reloads the cards', () => {
    expect(refreshesDateHolds('quote_accepted')).toBe(true);
    expect(refreshesDateHolds('quote_declined')).toBe(true);
    expect(refreshesDateHolds('chat_message')).toBe(false);
  });
});

describe('Your turn with a quote accepted (246)', () => {
  const base = { today: '2026-12-15', userId: 'u1', events: [] };
  it('admins: "Accepted, no gig yet" first of all', () => {
    const items = yourTurn({
      ...base,
      isAdmin: true,
      accepted: [{ quoteId: 'q2', client: 'Riverside Events', date: '2027-01-04' }],
      polls: [{ id: 'p1', status: 'proposed', created_by: 'u2' }],
    });
    expect(items).toMatchObject([{ kind: 'quote', quoteId: 'q2', turn: { state: 'no_gig', step: 'gig' } }, { kind: 'proposal' }]);
  });

  it('members: "Date confirmed" first, and the possible gig of that date is gone', () => {
    const r = toQuoteReminder(memberRow) as QuoteReminder;
    const items = yourTurn({
      ...base,
      isAdmin: false,
      confirmed: [{ quoteId: r.quoteId, date: r.date!, place: 'Brooklyn Bowl, Brooklyn', time: '8 PM–11 PM', eventId: r.eventId }],
      confirmedEventIds: new Set(['e1']),
      holds: [
        { eventId: 'e1', date: '2027-01-04', startTime: null, endTime: null, bandId: null, myAnswer: null },
        { eventId: 'e9', date: '2027-02-01', startTime: null, endTime: null, bandId: null, myAnswer: null },
      ],
      // An admin card never reaches a member.
      accepted: [{ quoteId: 'q2', client: 'Riverside Events', date: '2027-01-04' }],
    });
    expect(items.map((i) => i.id)).toEqual(['confirmed-q1', 'hold-e9']);
  });
});
