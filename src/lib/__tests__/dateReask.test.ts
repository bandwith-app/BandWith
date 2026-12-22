import { describe, it, expect } from 'vitest';
import { asksLineupAgain } from '../dateReask';

// Owner 12-16: a confirmed event's new date asks the musicians again (258).
const gig = { band_id: 'b1', status: 'CONFIRMED', eventType: 'gig' };
const at = { date: '2099-06-12', startTime: '21:00' };
const TODAY = '2026-12-16';

describe('asksLineupAgain: the edit sheet says what the server will do', () => {
  it('a new day asks again', () => {
    expect(asksLineupAgain(gig, at, { ...at, date: '2099-06-19' }, TODAY)).toBe('date');
  });
  it('a new start time asks again', () => {
    expect(asksLineupAgain(gig, at, { ...at, startTime: '20:30' }, TODAY)).toBe('time');
  });
  it('rehearsals too', () => {
    expect(asksLineupAgain({ band_id: 'b1', status: 'REHEARSAL', eventType: 'rehearsal' }, at, { ...at, date: '2099-06-13' }, TODAY)).toBe('date');
  });
  it('nothing moved: no', () => {
    expect(asksLineupAgain(gig, at, at, TODAY)).toBeNull();
  });
  it('a cancelled gig: nobody now, everyone once it is put back (audit of #760)', () => {
    const off = { ...gig, status: 'DRAFT', cancelled: true };
    const moved = { ...at, date: '2099-06-19' };
    expect(asksLineupAgain(off, at, moved, TODAY)).toBe('back_date');
    expect(asksLineupAgain({ ...gig, status: 'cancelled' }, at, moved, TODAY)).toBe('back_date');
    expect(asksLineupAgain(off, at, { ...at, startTime: '20:30' }, TODAY)).toBe('back_time');
    expect(asksLineupAgain(off, at, at, TODAY)).toBeNull();
    expect(asksLineupAgain(off, at, { ...at, date: '2026-01-06' }, TODAY)).toBeNull();
    expect(asksLineupAgain({ ...off, band_id: null }, at, moved, TODAY)).toBeNull();
  });
  it('left alone: personal gigs, quotes, drafts, past days', () => {
    const moved = { ...at, date: '2099-06-19' };
    expect(asksLineupAgain({ ...gig, band_id: null }, at, moved, TODAY)).toBeNull();
    expect(asksLineupAgain({ ...gig, status: 'QUOTE' }, at, moved, TODAY)).toBeNull();
    expect(asksLineupAgain({ ...gig, draftOf: 'gig' }, at, moved, TODAY)).toBeNull();
    expect(asksLineupAgain(gig, { ...at, date: '2026-01-05' }, { ...at, date: '2026-01-06' }, TODAY)).toBeNull();
  });
});
