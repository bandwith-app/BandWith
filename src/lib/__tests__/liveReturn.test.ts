import { describe, expect, it } from 'vitest';
import { backFromLive } from '../liveReturn';

describe('Exit Live goes back to what was open', () => {
  const live = { eventId: 'jam', date: '2026-12-10' };
  it('nothing was open: the gig closes; its own page was: it stays', () => {
    expect(backFromLive(null, live)).toBe('close');
    expect(backFromLive({ ...live }, live)).toBe('stay');
  });
  it('a date of a repeating event comes back as that date', () => {
    const was = { eventId: 'rehearsal', date: '2026-12-17' };
    expect(backFromLive(was, live)).toEqual(was);
  });
  it('another date of the event played is another page', () => {
    const was = { eventId: 'jam', date: '2026-12-17' };
    expect(backFromLive(was, live)).toEqual(was);
  });
});
