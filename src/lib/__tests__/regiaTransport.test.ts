import { describe, it, expect } from 'vitest';
import { regiaTransport, type RegiaTransportInput } from '../liveTransport';

/** The stage manager's bar: Live's states, and the player's own three. */
const at = (over: Partial<RegiaTransportInput> = {}) =>
  regiaTransport({ here: true, status: 'ready', silenced: false, justBack: false, synced: false, canPause: false, paused: false, ...over });

describe('the stage manager’s big button', () => {
  it('nothing plays: Play; the recording alone plays: Pause', () => {
    expect(at().kind).toBe('play');
    expect(at({ status: 'paused' }).kind).toBe('play');
    expect(at({ status: 'ended' }).kind).toBe('play');
    expect(at({ status: 'playing' }).kind).toBe('pause');
  });

  it('the band plays: at a gig what is true (Stop has its own place), Pause in a rehearsal; its count-in too', () => {
    expect(at({ synced: true, status: 'playing' })).toEqual({ kind: 'going', counting: false });
    expect(at({ synced: true, status: 'playing', canPause: true }).kind).toBe('pause');
    expect(at({ synced: true, counting: true, canPause: true })).toEqual({ kind: 'going', counting: true });
    expect(at({ paused: true }).kind).toBe('paused');
  });

  it('this device went silent: the way back comes before anything else, then it only says so', () => {
    expect(at({ silenced: true, synced: true, status: 'playing' })).toEqual({ kind: 'silent', weak: false, going: false });
    expect(at({ silenced: true, comeback: 'weak' })).toMatchObject({ weak: true });
    expect(at({ silenced: true, comeback: 'going' })).toMatchObject({ going: true });
    expect(at({ justBack: true, synced: true, status: 'playing' }).kind).toBe('inSync');
    expect(at({ status: 'loading' }).kind).toBe('loading');
  });

  it('another song cued: what plays doesn’t change it, it is Play', () => {
    for (const status of ['playing', 'loading', 'paused']) expect(at({ here: false, status, silenced: true }).kind).toBe('play');
  });
});
