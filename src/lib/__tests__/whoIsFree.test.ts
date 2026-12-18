import { describe, it, expect } from 'vitest';
import { freeTotals, weekDays, whoIsFreeGrid } from '@/lib/whoIsFree';

describe('weekDays', () => {
  it('seven days from Monday of the given day', () => {
    expect(weekDays('2026-12-17')).toEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']);
  });
  it('a Sunday belongs to the week that started the Monday before', () => {
    expect(weekDays('2026-12-20')[0]).toBe('2026-12-14');
  });
});

describe('whoIsFreeGrid', () => {
  const days = ['2026-12-14', '2026-12-15', '2026-12-16'];
  const memberIds = ['a', 'b', 'c'];

  it('marked days are busy, this band\'s dates show what they are, the rest is free', () => {
    const g = whoIsFreeGrid({
      bandId: 'b1',
      memberIds,
      days,
      busy: [{ userId: 'b', day: '2026-12-15' }],
      events: [
        { band_id: 'b1', date: '2026-12-16', status: 'REHEARSAL', memberUserIds: ['a', 'c'] },
        { band_id: 'b1', date: '2026-12-14', status: 'CONFIRMED', eventType: 'wedding', memberUserIds: ['c'] },
      ],
    });
    expect(g.rows.map((r) => r.cells)).toEqual([
      ['free', 'free', 'rehearsal'],
      ['free', 'busy', 'free'],
      ['gig', 'free', 'rehearsal'],
    ]);
    // Free = nothing that day: not marked busy, not on one of the band's dates.
    expect(g.free).toEqual([2, 2, 1]);
  });

  it('other bands\' events never show per person', () => {
    const g = whoIsFreeGrid({
      bandId: 'b1',
      memberIds: ['a'],
      days: ['2026-12-14'],
      busy: [],
      events: [{ band_id: 'other', date: '2026-12-14', status: 'CONFIRMED', memberUserIds: ['a'] }],
    });
    expect(g.rows[0].cells).toEqual(['free']);
  });

  it('a gig beats a rehearsal on the same day, and a marked day beats both', () => {
    const g = whoIsFreeGrid({
      bandId: 'b1',
      memberIds: ['a', 'b'],
      days: ['2026-12-14'],
      busy: [{ userId: 'b', day: '2026-12-14' }],
      events: [
        { band_id: 'b1', date: '2026-12-14', status: 'REHEARSAL', memberUserIds: ['a', 'b'] },
        { band_id: 'b1', date: '2026-12-14T20:00:00', status: 'CONFIRMED', memberUserIds: ['a', 'b'] },
      ],
    });
    expect(g.rows.map((r) => r.cells[0])).toEqual(['gig', 'busy']);
  });

  it('cancelled dates and drafts do not book anyone', () => {
    const g = whoIsFreeGrid({
      bandId: 'b1',
      memberIds: ['a'],
      days: ['2026-12-14'],
      busy: [],
      events: [
        { band_id: 'b1', date: '2026-12-14', status: 'CANCELLED', memberUserIds: ['a'] },
        { band_id: 'b1', date: '2026-12-14', status: 'DRAFT', memberUserIds: ['a'] },
      ],
    });
    expect(g.rows[0].cells).toEqual(['free']);
  });
});

// Codex audit 12-17 (02 #12): the server's counts know other calendars.
describe('freeTotals', () => {
  const days = ['2026-12-14', '2026-12-15'];
  it('takes the server count when there is one, the grid count otherwise', () => {
    const server = new Map([['2026-12-14', { free: 2, total: 3 }]]);
    expect(freeTotals(days, [3, 2], 3, server)).toEqual([{ free: 2, total: 3 }, { free: 2, total: 3 }]);
  });
  it('never more free than the grid shows (a busy day marked a moment ago)', () => {
    const server = new Map([['2026-12-14', { free: 3, total: 3 }]]);
    expect(freeTotals(days, [2, 3], 3, server)[0]).toEqual({ free: 2, total: 3 });
  });
  it('no counts yet: the grid', () => {
    expect(freeTotals(days, [3, 1], 3, null)).toEqual([{ free: 3, total: 3 }, { free: 1, total: 3 }]);
  });
});

// Final audit #15: a two-person band, one confirmed and one declined on a gig: the declined one is
// free that day (the grid counted the whole lineup, and freeTotals' min took the server's 1 to 0).
describe('bookedUserIds', () => {
  it('a member who declined is not booked by the date', async () => {
    const { bookedUserIds } = await import('@/lib/whoIsFree');
    const lineup = [{ userId: 'a', status: 'confirmed' }, { userId: 'b', status: 'declined' }, { userId: 'c', status: 'pending' }];
    expect(bookedUserIds(lineup)).toEqual(['a', 'c']);
    const g = whoIsFreeGrid({
      bandId: 'b1',
      memberIds: ['a', 'b'],
      days: ['2026-12-19'],
      busy: [],
      events: [{ band_id: 'b1', date: '2026-12-19', status: 'CONFIRMED', memberUserIds: bookedUserIds(lineup.slice(0, 2)) }],
    });
    expect(g.free).toEqual([1]);
    expect(freeTotals(['2026-12-19'], g.free, 2, new Map([['2026-12-19', { free: 1, total: 2 }]]))).toEqual([{ free: 1, total: 2 }]);
  });
});
