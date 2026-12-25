import { describe, expect, it } from 'vitest';
import { songTwin } from '../twin';

const songs = [
  { id: 'a', title: 'Paper Boats', artist: 'June Calloway' },
  { id: 'b', title: 'Harbor Lights', artist: null },
  { id: 'c', title: 'Harbor Lights', artist: 'Marlowe & Pine' },
];

describe('the song the band has already', () => {
  it('the same title, whatever the case and the spaces, with no artist typed yet', () => expect(songTwin(songs, '  paper   BOATS ', '')?.id).toBe('a'));
  it('the same artist', () => expect(songTwin(songs, 'Paper Boats', 'june calloway')?.id).toBe('a'));
  it('another artist: another song', () => expect(songTwin(songs, 'Paper Boats', 'The Night Ferry')).toBeNull());
  it('the exact one before the one with no artist', () => expect(songTwin(songs, 'Harbor Lights', 'Marlowe & Pine')?.id).toBe('c'));
  it('the band’s has no artist: it may be the same', () => expect(songTwin(songs, 'Harbor Lights', 'Nora Whitfield')?.id).toBe('b'));
  it('no title, no question', () => expect(songTwin(songs, '  ', 'June Calloway')).toBeNull());
});
