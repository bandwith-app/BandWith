import { describe, expect, it } from 'vitest';
import type { SongLink } from '@/lib/services/mySongs';
import { bandAsk, clashOf, inKeyOf } from '../bandAsk';
import { changedParts } from '../versions';

const song = { title: 'Porch Song', artist: 'Theo Castellan', lyrics: '[G]One [D]two\n[Em]three', key: 'G', bpm: 96 };
const link = (over: Partial<SongLink> = {}) => ({ id: 'l', song_id: 'm', band_id: 'vs', band_name: 'Velvet Static', source_song_id: 's', base: song, member: true, song, files: null, proposal: null, ...over }) as SongLink;
const VS = { id: 'vs', name: 'Velvet Static', user_role: 'admin' };

describe('what can go to a band after I changed mine', () => {
  it('nothing while mine is the band’s', () => expect(bandAsk(song, link(), null, VS)).toBeNull());

  it('what I changed: an admin decides there, a member asks', () => {
    expect(bandAsk({ ...song, bpm: 104 }, link(), null, VS)).toMatchObject({ bandId: 'vs', admin: true, parts: ['tempo'], waiting: false, now: song });
    expect(bandAsk({ ...song, bpm: 104 }, link(), null, { ...VS, user_role: 'member' })).toMatchObject({ admin: false });
  });

  it('never a part the band changed too: someone picks that one first', () => {
    expect(bandAsk({ ...song, bpm: 104 }, link({ song: { ...song, bpm: 90 } }), null, VS)).toBeNull();
    // Another part changed there is not mine to send, and is no obstacle.
    expect(bandAsk({ ...song, bpm: 104 }, link({ song: { ...song, key: 'A' } }), null, VS)?.parts).toEqual(['tempo']);
  });

  it('what we both changed is named, unless they are deciding on mine', () => {
    const both = { song: { ...song, bpm: 90 } };
    expect(clashOf({ ...song, bpm: 104 }, link(both))).toEqual(['tempo']);
    expect(clashOf({ ...song, key: 'A' }, link(both))).toEqual([]);
    expect(clashOf({ ...song, bpm: 104 }, link({ ...both, proposal: { id: 'p', status: 'pending' } as never }))).toEqual([]);
    expect(clashOf({ ...song, bpm: 104 }, null)).toEqual([]);
  });

  it('nothing to a band I left, or that doesn’t have the song any more', () => {
    expect(bandAsk({ ...song, bpm: 104 }, link({ member: false }), null, VS)).toBeNull();
    expect(bandAsk({ ...song, bpm: 104 }, link({ song: null }), null, VS)).toBeNull();
  });

  it('a song with the same name and no link yet: what differs', () => {
    expect(bandAsk({ ...song, bpm: 104 }, null, song, VS)?.parts).toEqual(['tempo']);
    expect(bandAsk(song, null, song, VS)).toBeNull();
    expect(bandAsk(song, null, null, VS)).toBeNull();
  });

  it('says when it takes the place of one still waiting', () => {
    const proposal = { id: 'p', kind: 'version', status: 'pending', reason: null, created_at: '', reviewed_at: null, reviewer: null } as const;
    expect(bandAsk({ ...song, bpm: 104 }, link({ proposal }), null, VS)?.waiting).toBe(true);
  });
});

describe('two versions in two keys', () => {
  it('the same words and chords a tone up are no other words', () => {
    const up = { ...song, key: 'A', lyrics: '[A]One [E]two\n[F#m]three' };
    expect(changedParts(song, inKeyOf(up, song))).toEqual(['key']);
    expect(changedParts(song, inKeyOf({ ...up, lyrics: '[A]One [E]two\n[F#m]four' }, song))).toEqual(['words', 'key']);
  });
  it('a key that can’t be read, or minor beside major, leaves it as it is', () => {
    expect(inKeyOf({ ...song, key: null }, song)).toEqual({ ...song, key: null });
    const minor = { ...song, key: 'Em' };
    expect(inKeyOf(minor, song)).toBe(minor);
  });
});
