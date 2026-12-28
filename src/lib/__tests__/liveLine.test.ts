import { describe, expect, it } from 'vitest';
import { followsNow } from '../followsNow';
import { liveLine } from '../liveLine';

// E6 (the walk of Dec 27): "You're offline" at the top, "The band follows your screen" over LIVE.
describe('the line over LIVE is true for the state', () => {
  it.each([
    [{ leads: true, online: true, bluetooth: true }, 'The band follows your screen'],
    [{ leads: true, online: false, bluetooth: true }, 'Offline · the band can follow by Bluetooth'],
    [{ leads: true, online: false, bluetooth: false }, "Offline · the band can't follow you"],
    [{ leads: false, online: true, bluetooth: false, leaderHere: true }, 'In sync with the leader'],
    [{ leads: false, online: true, bluetooth: false, leaderHere: true, leaderName: 'Leo' }, 'In sync with Leo'],
    // R1 (the walk of Dec 28): before anybody leads, and after they left. A name kept from before is not a leader here.
    [{ leads: false, online: true, bluetooth: false }, 'Waiting for the leader'],
    [{ leads: false, online: true, bluetooth: true, leaderHere: false, leaderName: 'Leo' }, 'Waiting for the leader'],
    // Another admin leads already: opened now, Live follows them.
    [{ leads: true, online: true, bluetooth: false, leaderHere: true, leaderName: 'Leo' }, 'In sync with Leo'],
    [{ leads: false, online: false, bluetooth: true, leaderHere: true, leaderName: 'Leo' }, 'Offline · you can follow by Bluetooth'],
    [{ leads: false, online: false, bluetooth: false }, "Offline · you can't follow the leader"],
  ])('%o', (state, line) => expect(liveLine(state)).toBe(line));
});

describe('who follows whom: one answer for the page and for Live', () => {
  it.each([
    [{ leads: true, cut: true, leaderHere: false }, 'leading'],
    [{ leads: false, cut: true, leaderHere: true }, 'cut'],
    [{ leads: false, leaderHere: false }, 'waiting'],
    [{ leads: false, leaderHere: true }, 'following'],
  ] as const)('%o', (state, is) => expect(followsNow(state)).toBe(is));
});
