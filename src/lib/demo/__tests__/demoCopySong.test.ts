import { describe, it, expect } from 'vitest';
import { demoCopySong, type DemoCopyCtx } from '../demoCopySong';
import type { Row } from '../seed';

// Audit of #725: the demo copies a song with the server's rules (284). Made-up band (New York).
const [LEO, MARTA, SAM] = ['leo', 'marta', 'sam'];
const ctx = (songs: Row[]): DemoCopyCtx => {
  const tables: Record<string, Row[]> = {
    songs,
    band_members: [LEO, MARTA].map((user_id) => ({ band_id: 'owls', user_id, is_active: true })),
  };
  return { table: (n) => tables[n], persist: () => {}, uuid: () => 'made', uid: LEO, isAdmin: () => true };
};
const song = (vocal_parts: Row): Row => ({ id: 's1', band_id: 'velvet', title: 'Ferry Lights', status: 'ready', vocal_parts });

describe('demo: Copy to my bands', () => {
  it('singers keep their order, labels and the lines given by name; who is not in the band leaves (M1)', () => {
    const songs = [song({
      lead: [MARTA], bv: [LEO, SAM],
      singers: [{ id: SAM, parts: ['bv'] }, { id: MARTA, parts: ['lead'], label: 'Melody' }, { id: LEO, parts: ['bv'], label: 'Harmony above' }],
      lines: { 'every horn': LEO, 'on the water': 'all', 'home by ten': SAM },
    })];
    demoCopySong({ p_song_id: 's1', p_band_id: 'owls' }, ctx(songs));
    expect(songs[1].vocal_parts).toEqual({
      lead: [MARTA], bv: [LEO],
      singers: [{ id: MARTA, parts: ['lead'], label: 'Melody' }, { id: LEO, parts: ['bv'], label: 'Harmony above' }],
      lines: { 'every horn': LEO, 'on the water': 'all' },
    });
  });

  it('asked twice with the same id: one copy (M2)', () => {
    const songs = [song({})];
    const c = ctx(songs);
    const args = { p_song_id: 's1', p_band_id: 'owls', p_new_id: 'copy-1' };
    expect(demoCopySong(args, c).data).toBe('copy-1');
    expect(demoCopySong(args, c).data).toBe('copy-1');
    expect(songs).toHaveLength(2);
  });
});
