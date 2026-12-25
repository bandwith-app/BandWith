import { describe, expect, it, vi, beforeEach } from 'vitest';

// Partner 12-02: "Could not save the song. Check your connection" with a good
// connection, and nothing in client_errors. The connection is named only for
// a request that never got an answer; a server answer (it has a code or a
// status) is never "your connection". Errors the screen handles are reported
// too (they never reached window.onerror), once each.
const report = vi.hoisted(() => vi.fn());
vi.mock('../crashReports', () => ({ reportHandledError: report }));

import { UserError, userMessage } from '../userError';

const fb = 'Could not save the song.';
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  report.mockReset();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('userMessage names the connection only when it is the connection', () => {
  it('a statement timeout is the server taking too long, not the connection', () => {
    const msg = userMessage({ message: 'canceling statement due to statement timeout', code: '57014' }, fb);
    expect(msg).not.toMatch(/connection/);
    expect(msg).toBe(`${fb} The server took too long to answer. Try again in a moment.`);
  });

  it('a database message that happens to say "offline" or "timeout" is not the connection', () => {
    expect(userMessage({ message: 'band is offline for maintenance', code: 'P0001' }, fb)).not.toMatch(/connection/);
    expect(userMessage({ message: 'lock timeout', code: '55P03' }, fb)).not.toMatch(/connection/);
    expect(userMessage({ message: 'Gateway timeout', status: 504 }, fb)).not.toMatch(/connection/);
  });

  it('a request with no answer is still the connection', () => {
    expect(userMessage(new TypeError('Load failed'), fb)).toBe(`${fb} Check your connection and try again.`);
    expect(userMessage({ message: 'TypeError: Failed to fetch', code: '' }, fb)).toBe(`${fb} Check your connection and try again.`);
  });
});

describe('handled errors reach the crash reports', () => {
  it('an unexpected error is reported with its code', async () => {
    const err = { message: "These song fields can't be saved here: time_signature", code: '22023' };
    userMessage(err, fb);
    await flush();
    expect(report).toHaveBeenCalledWith(err);
  });

  it('a connection failure while the device says it is online is reported', async () => {
    const err = new TypeError('Load failed');
    userMessage(err, fb);
    await flush();
    expect(report).toHaveBeenCalledWith(err);
  });

  it('messages written for people and permission refusals are not', async () => {
    userMessage(new UserError('Links must start with https://'), fb);
    userMessage({ message: 'x', code: '42501' }, fb);
    await flush();
    expect(report).not.toHaveBeenCalled();
  });
});

describe('a change the device could not store (Codex review 12-13 A2)', () => {
  it('says try again, never the connection, and is not reported as a fault', async () => {
    const msg = userMessage(new Error('BW_NOT_STORED_ON_DEVICE'), fb);
    expect(msg).toBe(`${fb} Try again.`);
    await flush();
    expect(report).not.toHaveBeenCalled();
  });
});

// Two phones, 12-25: airplane mode and a Wi-Fi with no internet filled client_errors.
describe('no internet behind the Wi-Fi is no news', () => {
  it('the message names the connection and nothing is reported', async () => {
    const err = Object.assign(new TypeError('Failed to fetch (no internet)'), { code: 'ABORT_ERR' });
    expect(userMessage(err, fb)).toBe(`${fb} Check your connection and try again.`);
    await flush();
    expect(report).not.toHaveBeenCalled();
  });
});
