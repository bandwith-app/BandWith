import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = vi.hoisted(() => ({ selects: [] as string[], missing: false, row: {} as Record<string, unknown> }));
vi.mock('@/lib/supabase', () => {
  const from = () => {
    let cols = '';
    const q: any = {
      select: (c: string) => {
        cols = c;
        db.selects.push(c);
        return q;
      },
      eq: () => q,
      maybeSingle: async () =>
        db.missing && cols.includes('track_arrangement')
          ? { data: null, error: { message: 'column songs.track_arrangement does not exist' } }
          : { data: db.row, error: null },
    };
    return q;
  };
  return { supabase: { from } };
});

import { loadLineSync } from '../lineTimings';

beforeEach(() => {
  db.selects = [];
  db.missing = false;
  db.row = { lyrics: 'One line', bpm: 120, track_arrangement: { v: 1, audio: 'a1b2c3d4', order: [{ at: 0, label: null }] } };
});

// Sync lines (part 3) reads the track's sections too (part 4, D4, 215).
describe('loadLineSync: the song as stored, with the sections on its track', () => {
  it('reads songs.track_arrangement with the rest', async () => {
    const { source } = await loadLineSync('song-1');
    expect(db.selects[0]).toContain('track_arrangement');
    expect(source?.trackArrangement).toEqual(db.row.track_arrangement);
  });

  it('a database without 215 yet: asked again without it, as before', async () => {
    db.missing = true;
    const { source, error } = await loadLineSync('song-1');
    expect(error).toBeNull();
    expect(db.selects).toHaveLength(2);
    expect(db.selects[1]).not.toContain('track_arrangement');
    expect(source?.bpm).toBe(120);
  });
});
