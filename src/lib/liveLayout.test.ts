import { describe, expect, it } from 'vitest';
import { liveLayout, lyricColumns } from './liveLayout';

describe('live v2 layout: one rule (plan part D)', () => {
  it('phones: the strip, upright or on their side', () => {
    expect(liveLayout({ width: 390, height: 844 })).toBe('strip');
    expect(liveLayout({ width: 844, height: 390 })).toBe('strip');
  });

  it('iPad landscape (≥ 1000 wide): the side rail', () => {
    expect(liveLayout({ width: 1194, height: 834 })).toBe('rail');
    expect(liveLayout({ width: 1366, height: 1024 })).toBe('rail');
    expect(liveLayout({ width: 1000, height: 700 })).toBe('rail');
  });

  it('any portrait iPad: the top deck', () => {
    expect(liveLayout({ width: 834, height: 1194 })).toBe('topDeck');
    expect(liveLayout({ width: 1024, height: 1366 })).toBe('topDeck');
    expect(liveLayout({ width: 744, height: 1133 })).toBe('topDeck');
  });

  it('the Duo: closed = strip, book = rail on the left page, Laptop pose = the deck', () => {
    expect(liveLayout({ width: 466, height: 678, posture: 'closed', detected: true })).toBe('strip');
    expect(liveLayout({ width: 951, height: 669, posture: 'book', detected: true })).toBe('rail');
    expect(liveLayout({ width: 669, height: 951, posture: 'tabletop', detected: true })).toBe('deck');
    // Posture only counts when a foldable reported it.
    expect(liveLayout({ width: 951, height: 669, posture: 'book', detected: false })).toBe('strip');
  });

  it('a closed Duo stays the strip even when its screen is wide', () => {
    expect(liveLayout({ width: 1100, height: 700, posture: 'closed', detected: true })).toBe('strip');
  });

  it('nothing measured yet: the strip', () => {
    expect(liveLayout({ width: 0, height: 0 })).toBe('strip');
  });

  it('lyrics: one column at 834, two from 1000 px (deck and rail)', () => {
    expect(lyricColumns('topDeck', 834)).toBe(1);
    expect(lyricColumns('topDeck', 1024)).toBe(2);
    expect(lyricColumns('strip', 1100)).toBe(1);
    // Rail: the music column beside it decides (iPad 11 full screen two; the Duo's one page one).
    expect(lyricColumns('rail', 1210, 778)).toBe(2);
    expect(lyricColumns('rail', 1114, 540)).toBe(1);
  });
});
