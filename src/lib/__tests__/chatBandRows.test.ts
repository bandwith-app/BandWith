/**
 * UX audit 12-15 · B-1: every band you are in has its band chat in the Chat
 * list, even before anyone opened it (a new band's Chat tab was empty, with
 * nothing to tap). The row opens or creates the chat on tap.
 */
import { describe, it, expect } from 'vitest';
import { bandChatRows } from '../chatBandRows';

const t = (s: string) => s;
const bands = [
  { id: 'b1', name: 'Velvet Static', logo_url: 'https://example.invalid/vs.png' },
  { id: 'b2', name: 'Hudson Horns' },
];

describe('bandChatRows (B-1)', () => {
  it('a band with no chat yet gets a row that opens it', () => {
    const rows = bandChatRows(bands, [], t);
    expect(rows.map((r) => r.name)).toEqual(['Velvet Static', 'Hudson Horns']);
    expect(rows[0]).toMatchObject({ type: 'band', openBandId: 'b1', uuid: undefined, unread: 0, avatarUrl: 'https://example.invalid/vs.png' });
    expect(rows[0].lastMessage).toBe('Say hi to the band');
  });

  it('a band whose chat is listed gets no second row', () => {
    const rows = bandChatRows(bands, [{ type: 'band', band_id: 'b1' }, { type: 'event', band_id: 'b2' }], t);
    expect(rows.map((r) => r.openBandId)).toEqual(['b2']);
  });

  it('an old "group" chat of the band counts as its band chat', () => {
    expect(bandChatRows(bands, [{ type: 'group', band_id: 'b2' }], t).map((r) => r.openBandId)).toEqual(['b1']);
  });

  it('a band chat taken off the list stays off it (Dec 27)', () => {
    expect(bandChatRows(bands, [], t, ['b1']).map((r) => r.openBandId)).toEqual(['b2']);
    expect(bandChatRows(bands, [], t, ['b1', 'b2'])).toEqual([]);
  });

  it('rows never share an id with each other', () => {
    const rows = bandChatRows(bands, [], t);
    expect(new Set(rows.map((r) => r.id)).size).toBe(2);
    expect(rows.every((r) => r.id < 0)).toBe(true);
  });
});

import { chatEventGroups } from '../chatBandRows';

describe('chatEventGroups (B-4)', () => {
  const ev = (id: string, event_date: string, start_time?: string) => ({ id, event_date, start_time });
  it('upcoming first (soonest on top), then past (latest first), each event once', () => {
    const list = [ev('old', '2026-10-01'), ev('sat', '2026-12-19', '20:00'), ev('next', '2027-01-09'), ev('sat', '2026-12-19', '20:00'), ev('today', '2026-12-15', '09:00'), ev('nov', '2026-11-20')];
    const { upcoming, past } = chatEventGroups(list, '2026-12-15');
    expect(upcoming.map((e) => e.id)).toEqual(['today', 'sat', 'next']);
    expect(past.map((e) => e.id)).toEqual(['nov', 'old']);
  });
  it('one that repeats is among those to come, on its next day; ended, among the past', () => {
    const weekly = { ...ev('tuesdays', '2026-11-03', '19:00'), is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 } };
    const { upcoming, past } = chatEventGroups([ev('sat', '2026-12-19'), weekly, { ...weekly, id: 'ended', recurrence_rule: { frequency: 'weekly', until: '2026-12-01' } }], '2026-12-15');
    expect(upcoming.map((e) => `${e.id} ${e.event_date}`)).toEqual(['tuesdays 2026-12-15', 'sat 2026-12-19']);
    expect(past.map((e) => e.id)).toEqual(['ended']);
  });
});
