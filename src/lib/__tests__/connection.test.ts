/**
 * "Wi-Fi only" on an iPhone (Dec 24): the web view doesn't say what the device is connected with, so
 * what downloads by itself went on mobile data. The app's own reading (BwConnection) says it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type State = { type: string; metered: boolean };
const m = vi.hoisted(() => ({
  has: true,
  listener: null as null | ((s: unknown) => void),
  current: vi.fn(),
}));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true, isPluginAvailable: (n: string) => m.has && n === 'BwConnection' },
  registerPlugin: () => ({
    current: m.current,
    addListener: async (_e: string, fn: (s: unknown) => void) => {
      m.listener = fn;
      return { remove: async () => undefined };
    },
  }),
}));

const says = (type: string, metered = false): State => ({ type, metered });
const load = async (first?: State) => {
  vi.resetModules();
  if (first) m.current.mockResolvedValue(first);
  const c = await import('../connection');
  c.connectionNow();
  await new Promise((r) => setTimeout(r, 0));
  return c;
};

beforeEach(() => {
  m.has = true;
  m.listener = null;
  m.current.mockReset().mockReturnValue(new Promise(() => undefined));
});
afterEach(() => Reflect.deleteProperty(navigator, 'connection'));

describe('what the device is connected with, told by the app', () => {
  it('an iPhone on mobile data is on mobile data, not "unknown"', async () => {
    const c = await load(says('cellular', true));
    expect(c.connectionNow()).toBe('cellular');
    expect(c.notOnWifi()).toBe(true);
  });
  it('on Wi-Fi: nothing waits', async () => {
    const c = await load(says('wifi'));
    expect(c.connectionNow()).toBe('wifi');
    expect(c.notOnWifi()).toBe(false);
  });
  it('a personal hotspot is Wi-Fi the system calls metered: mobile data', async () => {
    const c = await load(says('wifi', true));
    expect(c.connectionNow()).toBe('cellular');
    expect(c.notOnWifi()).toBe(true);
  });
  it('before the first answer nothing goes by itself; the answer is told', async () => {
    const c = await load();
    expect(c.connectionNow()).toBe('unknown');
    expect(c.notOnWifi()).toBe(true);
    const told = vi.fn();
    c.onConnectionChange(told);
    m.listener!(says('wifi'));
    expect(told).toHaveBeenCalledTimes(1);
    expect(c.notOnWifi()).toBe(false);
  });
  it('the change is told once, and it follows: Wi-Fi, none, mobile data', async () => {
    const c = await load(says('wifi'));
    const told = vi.fn();
    const off = c.onConnectionChange(told);
    m.listener!(says('wifi'));
    expect(told).not.toHaveBeenCalled();
    // Between the two there is a moment with none: a file started then would go on mobile data.
    m.listener!(says('none'));
    expect(c.notOnWifi()).toBe(true);
    m.listener!(says('cellular', true));
    expect(c.connectionNow()).toBe('cellular');
    off();
    const n = told.mock.calls.length;
    m.listener!(says('wifi'));
    expect(told).toHaveBeenCalledTimes(n);
  });
  it('a change that comes before the first answer is not covered by it', async () => {
    let answer: (s: State) => void = () => undefined;
    m.current.mockReturnValue(new Promise((r) => (answer = r)));
    const c = await load();
    m.listener!(says('cellular', true));
    answer(says('wifi'));
    await new Promise((r) => setTimeout(r, 0));
    expect(c.connectionNow()).toBe('cellular');
  });
  it('the reading fails, or it says something new: unknown, as before', async () => {
    m.current.mockRejectedValue(new Error('no'));
    const c = await load();
    expect(c.connectionNow()).toBe('unknown');
    expect(c.notOnWifi()).toBe(false);
    m.listener!({ type: 'satellite' });
    expect(c.connectionNow()).toBe('unknown');
    expect(c.notOnWifi()).toBe(false);
  });
});

describe('an app without the reading, or a browser', () => {
  it('what the web view says is taken; nothing said is unknown, and waits for nothing', async () => {
    m.has = false;
    const c = await load();
    expect(c.canTellWifi()).toBe(false);
    expect(c.connectionNow()).toBe('unknown');
    expect(c.notOnWifi()).toBe(false);
    const web = Object.assign(new EventTarget(), { type: 'cellular' });
    Object.defineProperty(navigator, 'connection', { value: web, configurable: true });
    expect(c.canTellWifi()).toBe(true);
    expect(c.notOnWifi()).toBe(true);
    const told = vi.fn();
    c.onConnectionChange(told);
    web.type = 'wifi';
    web.dispatchEvent(new Event('change'));
    expect(told).toHaveBeenCalledTimes(1);
    expect(c.notOnWifi()).toBe(false);
  });
});

describe('both apps have the reading', async () => {
  const NODE_FS = 'node:fs';
  const { readFileSync } = (await import(/* @vite-ignore */ NODE_FS)) as { readFileSync: (path: string, enc: 'utf8') => string };
  const { process } = globalThis as unknown as { process: { cwd(): string } };
  const read = (path: string) => readFileSync(`${process.cwd()}/${path}`, 'utf8');
  it('it is registered where the app starts, and built', () => {
    expect(read('ios/App/App/BandWithBridgeViewController.swift')).toContain('registerPluginInstance(ConnectionPlugin())');
    expect(read('ios/App/App.xcodeproj/project.pbxproj')).toContain('ConnectionPlugin.swift in Sources');
    expect(read('android/app/src/main/java/com/bandwith/app/MainActivity.java')).toContain('registerPlugin(ConnectionPlugin.class)');
    for (const f of ['ios/App/App/ConnectionPlugin.swift', 'android/app/src/main/java/com/bandwith/app/ConnectionPlugin.java']) expect(read(f)).toContain('"BwConnection"');
  });
});
