import { describe, expect, it } from 'vitest';
import { isBrokenLink, safeHttpsUrl } from '../services/songFiles';
import { linkFields } from '../services/quickAddSong';

// Walk D2: a link pasted with the words around it.
describe('a link pasted out of a message', () => {
  it.each([
    ['Listen to this https://youtu.be/abc123XYZ_0', 'https://youtu.be/abc123XYZ_0'],
    ['https://youtu.be/abc123XYZ_0 the live one', 'https://youtu.be/abc123XYZ_0'],
    ['the take (https://example.com/a_(1).mp3).', 'https://example.com/a_(1).mp3'],
    ['*https://example.com/take*', 'https://example.com/take'],
    ['here:\nhttps://example.com/x_', 'https://example.com/x_'],
    ['youtu.be/abc123XYZ_0', 'https://youtu.be/abc123XYZ_0'],
    ['  https://example.com/x  ', 'https://example.com/x'],
  ])('%j', (typed, url) => {
    expect(safeHttpsUrl(typed)).toBe(url);
  });
  it('is sorted into its column', () => {
    expect(linkFields('Listen to this https://youtu.be/abc123XYZ_0')).toEqual({ youtube_url: 'https://youtu.be/abc123XYZ_0' });
  });
  it.each(['the one from Marco', 'Marco', 'listen to youtube.com', 'https://listen%20to%20this%20https//youtu.be/abc'])('%j is no link', (typed) => {
    expect(safeHttpsUrl(typed)).toBeUndefined();
    expect(linkFields(typed)).toEqual({});
  });
  it('one saved broken before is known as broken, a good one is not', () => {
    expect(isBrokenLink('https://listen%20to%20this%20https//youtu.be/abc123XYZ_0')).toBe(true);
    expect(isBrokenLink('https://the%20one%20from%20marco/')).toBe(true);
    for (const ok of ['https://youtu.be/abc', 'http://example.com/a.mp3', 'sb://song-files/b/audio/x.mp3', '', null]) expect(isBrokenLink(ok)).toBe(false);
  });
});
