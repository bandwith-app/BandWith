// @vitest-environment jsdom
/**
 * Dec 20 feedback, block 4 (E4), case 309: invites and conflicts said
 * "at 20:00" while the rest of the app says 8 PM. The English text the app
 * writes uses the English clock (other languages get theirs from the
 * database, 090 / 273, from the HH:MM kept in the data).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const inserted = vi.hoisted(() => ({ rows: [] as any[] }));
vi.mock('@/lib/supabase', () => {
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => {
      if (prop === 'insert') return (rows: any) => { inserted.rows = Array.isArray(rows) ? rows : [rows]; return chain; };
      if (prop === 'then') {
        const p = Promise.resolve({ data: [], error: null });
        return p.then.bind(p);
      }
      return chain;
    },
    apply: () => chain,
  });
  return { supabase: new Proxy({}, { get: () => () => chain }) };
});

import { notifyEventMembersCreated } from '../notifications';
import { pollLockedInBody } from '../rehearsalPolls';
import { conflictNoticeBody, englishClockInText } from '@/lib/noticeText';

beforeEach(() => { inserted.rows = []; });

describe('notices already written stay readable', () => {
  // The database wrote "at 9:00 PM" (before 351): read as a 24-hour time it came out "at 9 AM PM".
  it('a time that already says AM or PM is left as it is', () => {
    for (const s of ['Moved to Sat, Jan 2 at 9:00 PM.', 'at 8:30 AM', 'at 12:00:00 PM', 'at 9 PM', 'Sat, Jan 2 · 9 PM', '· 09:00 PM']) {
      expect(englishClockInText(s)).toBe(s);
    }
    expect(englishClockInText('Moved to Sat, Jan 2 at 21:00.')).toBe('Moved to Sat, Jan 2 at 9 PM.');
  });
});

describe('309: one time format in invites', () => {
  it('a rehearsal at 20:00 is announced "at 8 PM"; the data keeps 20:00 for the other languages', async () => {
    await notifyEventMembersCreated('b1', 'e1', 'Weekly rehearsal', '2026-12-13', '20:00', 'rehearsal', 'admin', 'Leo M.', ['m1']);
    const row = inserted.rows[0];
    expect(row.body).toBe('Leo M. scheduled "Weekly rehearsal" for Sun, Dec 13 at 8 PM. Confirm your availability.');
    expect(row.body).not.toMatch(/20:00/);
    expect(row.data.event_time).toBe('20:00');
  });

  it('half past: "at 8:30 PM"', async () => {
    await notifyEventMembersCreated('b1', 'e1', 'Wedding', '2026-12-13', '20:30:00', 'gig', 'admin', 'Leo M.', ['m1']);
    expect(inserted.rows[0].body).toContain('for Sun, Dec 13 at 8:30 PM.');
  });

  it('the poll lock-in text too, and no dangling "at" without a time', () => {
    expect(pollLockedInBody('2026-12-13', '20:00:00', 'Blackbox Studios')).toBe('Rehearsal locked in for Sun, Dec 13 at 8 PM (Blackbox Studios).');
    expect(pollLockedInBody('2026-12-13', '20:00', 'Blackbox Studios', { every: 'weekly', until: '2027-03-16' })).toBe('Rehearsal locked in for Sun, Dec 13 at 8 PM (Blackbox Studios). Repeats every week until Tue, Mar 16. Can you make it?');
    expect(pollLockedInBody('2026-12-13', null, 'Blackbox Studios')).toBe('Rehearsal locked in for Sun, Dec 13 (Blackbox Studios).');
  });

  it('the conflict notice to the admins: "Sun, Dec 13 at 9 PM"', () => {
    expect(conflictNoticeBody('Marta', { date: '2026-12-13', time: '21:00', title: 'Pier Social' })).toBe(
      'Marta is booked elsewhere on Sun, Dec 13 at 9 PM (Pier Social).',
    );
    expect(conflictNoticeBody('Marta', null)).toBe('Marta is booked elsewhere.');
  });

  it('a notice written before (stored "at 20:00") reads "at 8 PM" in English', () => {
    expect(englishClockInText('Leo M. scheduled "Weekly rehearsal" for Sun, Dec 13 at 20:00. Confirm your availability.')).toBe(
      'Leo M. scheduled "Weekly rehearsal" for Sun, Dec 13 at 8 PM. Confirm your availability.',
    );
    expect(englishClockInText('Rehearsal locked in for Tue, Nov 24 at 19:30 (Blackbox).')).toBe('Rehearsal locked in for Tue, Nov 24 at 7:30 PM (Blackbox).');
    expect(englishClockInText('Nothing to change at all.')).toBe('Nothing to change at all.');
    // The server's own line, before 323.
    expect(englishClockInText('Mon 30 Nov · 22:00–01:00 · Blue Lantern')).toBe('Mon, Nov 30 · 10 PM–1 AM · Blue Lantern');
    expect(englishClockInText('Pier Social · Sun 13 Dec · 21:30 has been cancelled.')).toBe('Pier Social · Sun, Dec 13 · 9:30 PM has been cancelled.');
    expect(englishClockInText('Superstition · 4:26')).toBe('Superstition · 4:26');
  });
});
