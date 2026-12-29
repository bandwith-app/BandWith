import { describe, it, expect } from 'vitest';
import { collapseSeries, movedFromDay, movedNights, ownNights, seriesUpcomingDates, type SeriesSource } from '../series';

/** Owner request Dec 15: a weekly rehearsal with no end flooded the lists. */
const weekly = (over: Partial<SeriesSource> = {}): SeriesSource => ({
  id: 7,
  eventId: 'series-1',
  date: '2026-12-01', // a Tuesday, already past
  is_recurring: true,
  recurrence_rule: { frequency: 'weekly', interval: 1 },
  ...over,
});

describe('seriesUpcomingDates', () => {
  it('starts at the next date, not the past first one, and leaves deleted dates out', () => {
    const s = weekly({ recurrence_rule: { frequency: 'weekly', interval: 1, skip_dates: ['2026-12-22'] } });
    expect(seriesUpcomingDates(s, '2026-12-16', 4)).toEqual(['2026-12-29', '2027-01-05', '2027-01-12', '2027-01-19']);
  });

  it('includes the first date when it is still ahead, and stops at the end date', () => {
    const s = weekly({ date: '2026-12-22', recurrence_rule: { frequency: 'weekly', interval: 1, until: '2027-01-05' } });
    expect(seriesUpcomingDates(s, '2026-12-16')).toEqual(['2026-12-22', '2026-12-29', '2027-01-05']);
  });

  // Final audit 12-18 #19.
  it('a weekly series running since January 2024 still has its next dates', () => {
    const s = weekly({ date: '2024-01-02' });
    expect(seriesUpcomingDates(s, '2026-12-16', 2)).toEqual(['2026-12-22', '2026-12-29']);
  });

  it('a series that starts years ahead still lists its dates', () => {
    const s = weekly({ date: '2099-01-06' });
    expect(seriesUpcomingDates(s, '2026-12-16', 3)).toEqual(['2099-01-06', '2099-01-13', '2099-01-20']);
  });

  it('is empty for a one-time event', () => {
    expect(seriesUpcomingDates({ id: 1, date: '2026-12-22' }, '2026-12-16')).toEqual([]);
  });
});

describe('collapseSeries', () => {
  it('a series with no end is ONE entry on its next date, with the next three dates', () => {
    const out = collapseSeries([weekly()], '2026-12-16');
    expect(out).toHaveLength(1);
    expect(out[0].date).toBe('2026-12-22');
    expect(out[0].seriesNext).toEqual(['2026-12-22', '2026-12-29', '2027-01-05']);
    expect(out[0].id).toBe('7-occ-2026-12-22');
  });

  // Fourth walk U5: a night moved to another day had no day, no Answer and no count on the Calendar.
  it('a moved night is an ordinary entry on its new day; which date it replaced is said only when the row keeps it', () => {
    const series = weekly({ recurrence_rule: { frequency: 'weekly', interval: 1, skip_dates: ['2026-12-22', '2027-01-05'] } });
    const moved: SeriesSource = { id: 9, eventId: 'one-off', date: '2026-12-24', parentEventId: 'series-1' };
    const out = collapseSeries([series, moved], '2026-12-16');
    expect(out.find((e) => e.id === 9)).toEqual({ ...moved, movedNight: {} });
    // Not kept (final audit #20): nothing guessed, both deleted dates show as off.
    expect(out.filter((e) => e.seriesException).map((e) => e.id)).toEqual(['7-cancelled-2026-12-22', '7-cancelled-2027-01-05']);
    expect(out.find((e) => e.seriesNext)!.date).toBe('2026-12-29');

    const kept = collapseSeries([series, { ...moved, movedFrom: '2026-12-22' }], '2026-12-16');
    expect(kept.find((e) => e.id === 9)!.movedNight).toEqual({ from: '2026-12-22' });
    // The old day keeps its quiet line, opening the night where it is now.
    const away = kept.find((e) => e.seriesException?.kind === 'moved')!;
    expect(away.date).toBe('2026-12-22');
    expect(away.seriesException).toMatchObject({ kind: 'moved', fromDate: '2026-12-22', toDate: '2026-12-24', to: expect.objectContaining({ id: 9 }) });
    expect(kept.filter((e) => e.seriesException?.kind === 'cancelled').map((e) => e.date)).toEqual(['2027-01-05']);
  });

  // 357: the date is known, so nothing has to be guessed from where the night is now.
  it('a moved night put on another deleted date of the series: its old day still says where it went', () => {
    const series = weekly({ recurrence_rule: { frequency: 'weekly', interval: 1, skip_dates: ['2026-12-22', '2027-01-05'] } });
    const out = collapseSeries([series, { id: 9, eventId: 'one-off', date: '2027-01-05', parentEventId: 'series-1', movedFrom: '2026-12-22' }], '2026-12-16');
    expect(out.find((e) => e.id === 9)!.movedNight).toEqual({ from: '2026-12-22' });
    expect(out.filter((e) => e.seriesException).map((e) => [e.date, e.seriesException!.kind])).toEqual([['2026-12-22', 'moved']]);
  });

  it('moved, then put back on its own day: not a moved night any more', () => {
    const series = weekly({ recurrence_rule: { frequency: 'weekly', interval: 1, skip_dates: ['2026-12-22'] } });
    const back = { id: 9, eventId: 'one-off', date: '2026-12-22', parentEventId: 'series-1', movedFrom: '2026-12-22' };
    const out = collapseSeries([series, back], '2026-12-16');
    expect(out.find((e) => e.id === 9)).toEqual(back);
    expect(out.filter((e) => e.seriesException)).toEqual([]);
    expect(movedFromDay(back)).toBeNull();
    expect(movedFromDay({ ...back, date: '2026-12-24' })).toBe('2026-12-22');
    expect(movedFromDay({ ...back, date: '2026-12-24', parentEventId: undefined })).toBeNull();
  });

  it('a night I said no to isn\'t in the list, but its old day isn\'t canceled', () => {
    const series = weekly({ recurrence_rule: { frequency: 'weekly', interval: 1, skip_dates: ['2026-12-22', '2026-12-29'] } });
    const no = [
      { id: 9, eventId: 'one-off', date: '2026-12-24', parentEventId: 'series-1', movedFrom: '2026-12-22' },
      { id: 10, eventId: 'later-start', date: '2026-12-29', parentEventId: 'series-1' },
    ];
    const out = collapseSeries([series], '2026-12-16', 3, no);
    expect(out.map((e) => [e.date, e.seriesException?.kind])).toEqual([['2027-01-05', undefined], ['2026-12-22', 'moved']]);
  });

  it('where each moved night of a series is now', () => {
    const night = { id: 9, eventId: 'one-off', date: '2026-12-24', time: '20:00', parentEventId: 'series-1', movedFrom: '2026-12-22' };
    expect(movedNights('series-1', [night, { ...night, eventId: 'off', status: 'cancelled' }, { ...night, eventId: 'off-too', status: 'DRAFT', cancelled: true }, { ...night, eventId: 'home', date: '2026-12-22' }, { ...night, parentEventId: 'series-2' }]))
      .toEqual([{ from: '2026-12-22', date: '2026-12-24', eventId: 'one-off', time: '20:00' }]);
  });

  // Final audit 12-18 #20: Jan 4 moved to Jan 14, Jan 11 cancelled on its own.
  // The row keeps no original date: with a cancelled date among the deleted
  // ones the app can't tell which one moved, so it names none.
  it('a move and a cancellation: no guessed "instead of"; both deleted dates show as off', () => {
    const series = weekly({ date: '2027-01-04', recurrence_rule: { frequency: 'weekly', interval: 1, skip_dates: ['2027-01-04', '2027-01-11'] } });
    const moved: SeriesSource = { id: 9, eventId: 'one-off', date: '2027-01-14', parentEventId: 'series-1' };
    const out = collapseSeries([series, moved], '2026-12-16');
    const byKind = (k: string) => out.filter((e) => e.seriesException?.kind === k);
    expect(byKind('moved')).toEqual([]);
    expect(out.find((e) => e.id === 9)!.movedNight).toEqual({});
    expect(byKind('cancelled').map((e) => e.date)).toEqual(['2027-01-04', '2027-01-11']);
  });

  // Final re-audit 12-18 #6: Jan 4 moved to Jan 14, Jan 11 cancelled, then
  // Jan 4 restored. One moved row and one deleted date (Jan 11), but Jan 14
  // never replaced Jan 11: equal counts prove nothing. With no stored
  // original date, every deleted date shows as off and no "instead of".
  it('restored after a move: equal counts never hide a cancellation or name a date', () => {
    const series = weekly({ date: '2027-01-04', recurrence_rule: { frequency: 'weekly', interval: 1, skip_dates: ['2027-01-11'] } });
    const moved: SeriesSource = { id: 9, eventId: 'one-off', date: '2027-01-14', parentEventId: 'series-1' };
    const out = collapseSeries([series, moved], '2026-12-16');
    expect(out.filter((e) => e.seriesException?.kind === 'cancelled').map((e) => e.date)).toEqual(['2027-01-11']);
    expect(out.find((e) => e.id === 9)!.movedNight).toEqual({});
    // Two moved rows, two deleted dates: the same, nothing guessed.
    const two = weekly({ date: '2027-01-04', recurrence_rule: { frequency: 'weekly', interval: 1, skip_dates: ['2027-01-04', '2027-01-11'] } });
    const back: SeriesSource = { id: 10, eventId: 'one-off-2', date: '2027-01-05', parentEventId: 'series-1' };
    const out2 = collapseSeries([two, moved, back], '2026-12-16');
    expect(out2.filter((e) => e.seriesException?.kind === 'cancelled').map((e) => e.date)).toEqual(['2027-01-04', '2027-01-11']);
    expect(out2.filter((e) => e.movedNight).map((e) => e.movedNight)).toEqual([{}, {}]);
  });

  // Final re-audit 12-18 (c) #7: Jan 4 moved to Jan 14 ("Only this date"),
  // then moved back to Jan 4 at its time. The series keeps Jan 4 deleted,
  // but the rehearsal is on: no DATE CANCELLED card beside it.
  it('a date moved back to its own day and time is not shown as cancelled', () => {
    const series = weekly({ date: '2027-01-04', time: '19:00', recurrence_rule: { frequency: 'weekly', interval: 1, skip_dates: ['2027-01-04'] } });
    const back: SeriesSource = { id: 9, eventId: 'one-off', date: '2027-01-04', time: '19:00', parentEventId: 'series-1' };
    const out = collapseSeries([series, back], '2026-12-16');
    expect(out.filter((e) => e.seriesException?.kind === 'cancelled')).toEqual([]);
    expect(out.filter((e) => e.date === '2027-01-04')).toHaveLength(1);
    // Cancelled one-off or another series: the date stays off. (Another time that day is on: third walk Q1.)
    for (const other of [
      { ...back, status: 'cancelled' },
      { ...back, parentEventId: 'series-2' },
    ]) {
      const kept = collapseSeries([series, other], '2026-12-16');
      expect(kept.filter((e) => e.seriesException?.kind === 'cancelled').map((e) => e.date)).toEqual(['2027-01-04']);
    }
  });

  it('leaves one-off events alone and drops past ones', () => {
    const gig: SeriesSource = { id: 3, date: '2026-12-20' };
    const old: SeriesSource = { id: 4, date: '2026-12-01' };
    const undated: SeriesSource = { id: 5 };
    expect(collapseSeries([gig, old, undated], '2026-12-16').map((e) => e.id)).toEqual([3, 5]);
  });

  it('a series whose dates are all past makes no entry', () => {
    const ended = weekly({ recurrence_rule: { frequency: 'weekly', interval: 1, until: '2026-12-10' } });
    expect(collapseSeries([ended], '2026-12-16')).toEqual([]);
  });
});

// Third walk Q1: one date moved an hour later read "Date canceled" plus "Moved to" the same day.
describe('a new time on the same day', () => {
  const series = weekly({ time: '19:00', recurrence_rule: { frequency: 'weekly', interval: 1, skip_dates: ['2026-12-22'] } });
  const later: SeriesSource = { id: 9, eventId: 'one-off', date: '2026-12-22', time: '20:00', parentEventId: 'series-1' };

  it('is one ordinary card at the new time: nothing canceled, nothing moved', () => {
    const out = collapseSeries([series, later], '2026-12-16');
    expect(out.filter((e) => e.seriesException)).toEqual([]);
    expect(out.find((e) => e.id === 9)).toMatchObject({ date: '2026-12-22', time: '20:00' });
  });

  it('is in the series’ own list of dates, not among the canceled ones', () => {
    expect(ownNights('series-1', series.recurrence_rule, [later])).toEqual({ '2026-12-22': { eventId: 'one-off', time: '20:00' } });
    expect(ownNights('series-1', series.recurrence_rule, [{ ...later, status: 'cancelled' }, { ...later, date: '2026-12-24' }])).toEqual({});
  });
});

describe('walk 9 G1: the dates I can’t make (355)', () => {
  it('my list’s next dates leave them out; the whole series keeps the band’s', () => {
    const weekly = { id: 1, eventId: 's', date: '2026-12-01', is_recurring: true, recurrence_rule: { frequency: 'weekly' }, onNight: { '2026-12-29': { myAnswer: 'out' }, '2027-01-12': { myAnswer: 'out' }, '2027-01-05': { myAnswer: 'in' } } };
    expect(collapseSeries([weekly], '2026-12-28')[0].seriesNext).toEqual(['2026-12-29', '2027-01-05', '2027-01-19']);
    expect(seriesUpcomingDates(weekly, '2026-12-28', 4)).toEqual(['2026-12-29', '2027-01-05', '2027-01-12', '2027-01-19']);
  });
});
