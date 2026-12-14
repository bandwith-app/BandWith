// Codex review 12-13 A17: the "you're offline, sign out anyway?" question
// also comes on Wi-Fi with no internet (the device still says online).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { askOfflineSignOut, setOfflineSignOutGate } from '../offlineSignOut';
import { reportNetworkStatus, setServerProbe } from '../offline/networkState';

let off: () => void = () => {};
const gate = vi.fn(async () => false);

beforeEach(() => {
  gate.mockClear();
  off = setOfflineSignOutGate(gate);
  reportNetworkStatus(true);
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
});
afterEach(() => {
  off();
  setServerProbe(null);
  reportNetworkStatus(true);
  vi.restoreAllMocks();
});

describe('A17: the sign-out question with no internet', () => {
  it('Wi-Fi with no internet (the server does not answer): asks', async () => {
    const probe = vi.fn(async () => false);
    setServerProbe(probe);
    expect(await askOfflineSignOut()).toBe(false);
    expect(probe).toHaveBeenCalledTimes(1);
    expect(gate).toHaveBeenCalledTimes(1);
  });

  it('the server answers: signs out without asking', async () => {
    setServerProbe(async () => true);
    expect(await askOfflineSignOut()).toBe(true);
    expect(gate).not.toHaveBeenCalled();
  });

  it('the app already knows it is offline (a request hung): asks without a probe', async () => {
    const probe = vi.fn(async () => true);
    setServerProbe(probe);
    reportNetworkStatus(false);
    expect(await askOfflineSignOut()).toBe(false);
    expect(probe).not.toHaveBeenCalled();
    expect(gate).toHaveBeenCalledTimes(1);
  });

  it('the device says offline: asks', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    expect(await askOfflineSignOut()).toBe(false);
    expect(gate).toHaveBeenCalledTimes(1);
  });

  it('no sheet mounted: never asks, never probes', async () => {
    off();
    const probe = vi.fn(async () => false);
    setServerProbe(probe);
    expect(await askOfflineSignOut()).toBe(true);
    expect(probe).not.toHaveBeenCalled();
  });
});
