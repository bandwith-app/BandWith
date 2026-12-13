// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { installWebShell, removeShellWorker, shellWorkerWanted, SHELL_WORKER_URL } from '../webShell';

// Codex review 12-13 B6: the shell worker is registered on the app's web
// address only, never natively, and a later build can take it away.

const container = (regs: { scriptURL: string }[] = []) => {
  const unregister = vi.fn(async () => true);
  return {
    register: vi.fn(async () => ({})),
    getRegistrations: vi.fn(async () => regs.map((w) => ({ active: w, waiting: null, installing: null, unregister }))),
    unregister,
  };
};

describe('shellWorkerWanted', () => {
  it('on the production address only, never natively, never with the kill switch', () => {
    expect(shellWorkerWanted({ native: false, hostname: 'app.bandwith.fun', flag: false, off: false })).toBe(true);
    expect(shellWorkerWanted({ native: true, hostname: 'app.bandwith.fun', flag: false, off: false })).toBe(false);
    expect(shellWorkerWanted({ native: false, hostname: 'app.bandwith.fun', flag: false, off: true })).toBe(false);
    expect(shellWorkerWanted({ native: false, hostname: 'localhost', flag: false, off: false })).toBe(false);
    expect(shellWorkerWanted({ native: false, hostname: '127.0.0.1', flag: true, off: false })).toBe(true);
  });
});

describe('installWebShell', () => {
  it('registers /sw.js for the whole app, fetching it fresh on every update check', () => {
    const c = container();
    installWebShell({ native: false, off: false, hostname: 'app.bandwith.fun', container: c as unknown as ServiceWorkerContainer });
    expect(c.register).toHaveBeenCalledWith(SHELL_WORKER_URL, { scope: '/', updateViaCache: 'none' });
  });

  it('native apps: nothing registered, nothing removed', () => {
    const c = container();
    installWebShell({ native: true, off: false, hostname: 'app.bandwith.fun', container: c as unknown as ServiceWorkerContainer });
    expect(c.register).not.toHaveBeenCalled();
    expect(c.getRegistrations).not.toHaveBeenCalled();
  });

  it('kill switch: the worker is unregistered and its caches deleted', async () => {
    const c = container([{ scriptURL: 'https://app.bandwith.fun/sw.js' }, { scriptURL: 'https://app.bandwith.fun/other-sw.js' }]);
    const cacheNames = ['bw-shell-1', 'someone-else'];
    const cs = { keys: vi.fn(async () => cacheNames), delete: vi.fn(async () => true) };
    vi.stubGlobal('caches', cs);
    installWebShell({ native: false, off: true, hostname: 'app.bandwith.fun', container: c as unknown as ServiceWorkerContainer });
    await vi.waitFor(() => expect(cs.delete).toHaveBeenCalled());
    expect(c.register).not.toHaveBeenCalled();
    expect(c.unregister).toHaveBeenCalledTimes(1);
    expect(cs.delete).toHaveBeenCalledWith('bw-shell-1');
    expect(cs.delete).not.toHaveBeenCalledWith('someone-else');
    vi.unstubAllGlobals();
  });

  it('removeShellWorker never throws', async () => {
    const broken = { getRegistrations: async () => { throw new Error('denied'); } };
    await expect(removeShellWorker(broken, { keys: async () => { throw new Error('no'); }, delete: async () => true })).resolves.toBeUndefined();
  });
});
