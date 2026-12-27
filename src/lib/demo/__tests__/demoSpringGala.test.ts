import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildSeed } from '../seed';
import { springGalaDay } from '../springGala';

/** 12-27: the demo's "Year-end gala" fell on March 4. A name with a season keeps its season, whatever day the demo is opened. */
describe('demo: the Spring gala', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('is in April, after the other open quote, on every day of the year', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    for (let i = 0; i < 366; i += 3) {
      vi.setSystemTime(new Date(2027, 0, 1 + i, 23, 30));
      const db = buildSeed();
      const gala = db.quotes.find((q) => q.event_name === 'Spring gala')!;
      const party = db.quotes.find((q) => q.event_name === '40th birthday party')!;
      expect(gala.event_date).toMatch(/^\d{4}-04-(1[5-9]|2[01])$/);
      expect(gala.event_date).toBe(springGalaDay());
      expect(new Date(`${gala.event_date}T12:00:00`).getDay()).toBe(6);
      expect(gala.event_date > party.event_date).toBe(true);
      const contract = db.contracts.find((c) => c.event_name === 'Spring gala')!;
      expect(contract.event_date).toBe(gala.event_date);
      expect(contract.content).toContain(new Date(`${gala.event_date}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }));
    }
  });
});
