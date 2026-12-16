import { describe, it, expect, beforeEach } from 'vitest';
import { defaultGigLineup, lastGigLineup, rememberGigLineup } from '@/lib/gigDefaultLineup';

// Owner, Dec 15: a new gig starts from the band's usual lineup, not just you.
const band = ['bm-me', 'bm-2', 'bm-3', 'bm-4', 'bm-5', 'bm-6'];

describe('a new gig’s lineup', () => {
  beforeEach(() => localStorage.clear());

  it('is the last gig’s lineup, without people who left', () => {
    expect(defaultGigLineup({ memberIds: band, currentUserMemberId: 'bm-me', lastUsed: ['bm-2', 'bm-gone', 'bm-3'], coreCount: 4 })).toEqual(['bm-2', 'bm-3']);
  });

  it('else the band’s core lineup, you among them', () => {
    expect(defaultGigLineup({ memberIds: band, currentUserMemberId: 'bm-me', coreCount: 4 })).toEqual(['bm-me', 'bm-2', 'bm-3', 'bm-4']);
    expect(defaultGigLineup({ memberIds: band, currentUserMemberId: 'bm-6', coreCount: 3 })).toEqual(['bm-6', 'bm-2', 'bm-3']);
  });

  it('else just you', () => {
    expect(defaultGigLineup({ memberIds: [], currentUserMemberId: 'bm-me', coreCount: 4 })).toEqual(['bm-me']);
    expect(defaultGigLineup({ memberIds: band, currentUserMemberId: 'bm-me' })).toEqual(['bm-me']);
  });

  it('remembers the lineup per band', () => {
    expect(lastGigLineup('band-1')).toBeNull();
    rememberGigLineup('band-1', ['bm-2', 'bm-2', 'bm-3']);
    expect(lastGigLineup('band-1')).toEqual(['bm-2', 'bm-3']);
    expect(lastGigLineup('band-2')).toBeNull();
  });
});
