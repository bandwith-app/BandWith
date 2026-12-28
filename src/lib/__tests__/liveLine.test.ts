import { describe, expect, it } from 'vitest';
import { liveLine } from '../liveLine';

// E6 (the walk of Dec 27): "You're offline" at the top, "The band follows your screen" over LIVE.
describe('the line over LIVE is true for the state', () => {
  it.each([
    [{ leads: true, online: true, bluetooth: true }, 'The band follows your screen'],
    [{ leads: true, online: false, bluetooth: true }, 'Offline · the band can follow by Bluetooth'],
    [{ leads: true, online: false, bluetooth: false }, "Offline · the band can't follow you"],
    [{ leads: false, online: true, bluetooth: false }, 'In sync with the leader'],
    [{ leads: false, online: true, bluetooth: false, leaderName: 'Leo' }, 'In sync with Leo'],
    [{ leads: false, online: false, bluetooth: true, leaderName: 'Leo' }, 'Offline · you can follow by Bluetooth'],
    [{ leads: false, online: false, bluetooth: false, leaderName: 'Leo' }, "Offline · you can't follow the leader"],
  ])('%o', (state, line) => expect(liveLine(state)).toBe(line));
});
