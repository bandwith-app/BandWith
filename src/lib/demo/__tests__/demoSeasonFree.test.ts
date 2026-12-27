import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoContract } from '@/contract/demo';
import { demoQuoteApi } from '@/quote/demo';
import { buildSeed } from '../seed';

const SEASON = /\b(summer|winter|spring|autumn|christmas|xmas|new year|year[- ]end|halloween|easter|valentine|thanksgiving|holiday|january|february|april|july|august|september|october|november|december)\b/i;
/**
 * Names that carry a season and are dated to match it (a song's own title is not a date). "May", "June",
 * "March" and "fall" are left out of the list: they are also a verb, a name, a verb and a verb.
 */
const DATED = /^(Spring gala\b|Brooklyn Bowl Holiday Show$)/;
const SONG = /^September$|straight into September!$|counts in September\.$/;

const strings = (x: unknown, at = ''): [string, string][] =>
  typeof x === 'string' ? [[at, x]] : x && typeof x === 'object' ? Object.entries(x).flatMap(([k, v]) => strings(v, `${at}.${k}`)) : [];

/** 12-27: "Summer Fest Opening" was a gig of last week and "Summer Wedding" one of next month, on any day of the year. */
describe('demo: names that are true on any day', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); });
  afterEach(() => { vi.useRealTimers(); });

  it.each([[2027, 0, 5], [2027, 3, 20], [2027, 6, 15], [2027, 9, 30]])("no season in the demo band or the clients' pages (%i-%i-%i)", async (y, m, d) => {
    vi.setSystemTime(new Date(y, m, d, 12));
    const db = buildSeed();
    const pages = await Promise.all(['sent', 'discussing', 'accepted', 'balance', 'options'].map((s) => demoQuoteApi(s).view()));
    const all = [...strings(db), ...strings(pages), ...strings(demoContract(''))];
    expect(all.length).toBeGreaterThan(1000);
    expect(all.filter(([, s]) => SEASON.test(s) && !DATED.test(s) && !SONG.test(s))).toEqual([]);
    // The contract page is the demo band's own contract: same name, same day, same money.
    const gala = db.contracts.find((c) => c.event_name === 'Spring gala')!;
    expect(demoContract('')).toMatchObject({ title: gala.title, client_name: gala.client_name, event_name: gala.event_name, event_date: gala.event_date });
    expect(gala.content).toContain('$1,410');
    expect(demoContract('').content).toContain('$1,410');
    expect(db.events.find((e) => e.title === 'Brooklyn Bowl Holiday Show')!.event_date).toMatch(/-12-/);
  });
});
