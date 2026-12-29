import { describe, expect, it } from 'vitest';
import { followsNow } from '../followsNow';
import { liveLine } from '../liveLine';

// E6 (the walk of Dec 27): "You're offline" at the top, "The band follows your screen" over LIVE.
describe('the line over LIVE is true for the state', () => {
  it.each([
    [{ leads: true, online: true, bluetooth: true }, 'The band follows your screen'],
    [{ leads: true, online: false, bluetooth: true }, 'Offline · the band can follow by Bluetooth'],
    [{ leads: true, online: false, bluetooth: false }, "Offline · the band can't follow you"],
    // R1 (the walk of Dec 28): the page doesn't know who is in Live, so it says how Live works, not "In sync with…".
    [{ leads: false, online: true, bluetooth: false }, 'In Live you follow the leader'],
    [{ leads: false, online: true, bluetooth: true }, 'In Live you follow the leader'],
    [{ leads: false, online: false, bluetooth: true }, 'Offline · you can follow by Bluetooth'],
    [{ leads: false, online: false, bluetooth: false }, "Offline · you can't follow the leader"],
  ])('%o', (state, line) => expect(liveLine(state)).toBe(line));
});

describe('who follows whom, in Live', () => {
  it.each([
    [{ leads: true, cut: true, leaderHere: false }, 'leading'],
    [{ leads: false, cut: true, leaderHere: true }, 'cut'],
    [{ leads: false, leaderHere: false }, 'waiting'],
    [{ leads: false, leaderHere: true }, 'following'],
  ] as const)('%o', (state, is) => expect(followsNow(state)).toBe(is));
});
