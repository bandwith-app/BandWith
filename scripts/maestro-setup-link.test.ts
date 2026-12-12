// The Maestro setup link (maestro/setup/bw-maestro-setup.js) must survive two
// races seen on the Android emulator (12-12, 4 failed runs in a row):
// 1. right after clearState the link arrives before the app has seeded its
//    demo database, and the change was written to an empty object and lost;
// 2. the app keeps the database in memory and can write it back after the
//    link changed it, before the reload.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it, vi, afterEach } from 'vitest';

const code = readFileSync(resolve(__dirname, '../maestro/setup/bw-maestro-setup.js'), 'utf8');
const DB_KEY = 'bw-demo-db-v7';
const ME = '10000001-0000-4000-8000-000000000001';

const storage = (seed: Record<string, string> = {}) => {
  const data = new Map(Object.entries(seed));
  return {
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
    key: (i: number) => [...data.keys()][i] ?? null,
    get length() {
      return data.size;
    },
    keys: () => [...data.keys()],
  };
};

const seeded = (role: string) => JSON.stringify({ band_members: [{ user_id: ME, role }], events: [], event_members: [] });
const roleIn = (ls: ReturnType<typeof storage>) => JSON.parse(ls.getItem(DB_KEY)!).band_members[0].role;

// Runs the script once, as a page load, against the given localStorage.
function load(ls: ReturnType<typeof storage>) {
  let urlListener: ((d: { url: string }) => void) | null = null;
  const reload = vi.fn();
  const noop = () => {};
  const el = { addEventListener: noop, removeEventListener: noop, querySelector: () => null, querySelectorAll: () => [], appendChild: noop, style: {} };
  const win: Record<string, unknown> = {
    localStorage: new Proxy(ls, { ownKeys: () => ls.keys(), getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) }),
    sessionStorage: storage(),
    location: { reload },
    document: { ...el, documentElement: el, body: el, activeElement: null, createElement: () => ({ ...el }) },
    indexedDB: { deleteDatabase: () => ({}) },
    navigator: { userAgent: 'test' },
    MutationObserver: class { observe() {} disconnect() {} },
    fetch: vi.fn(),
    addEventListener: noop,
    innerHeight: 800,
    innerWidth: 400,
    scrollY: 0,
    Capacitor: { Plugins: { App: { addListener: (_: string, fn: (d: { url: string }) => void) => (urlListener = fn) } } },
    Date, URL, URLSearchParams, JSON, Math, Object, Array, String, Number, Function, setTimeout, clearTimeout, setInterval, clearInterval,
  };
  win.window = win;
  vm.runInNewContext(code, win);
  vi.advanceTimersByTime(150); // the App listener is registered on a 100 ms poll
  return { open: (url: string) => urlListener!({ url }), reload };
}

afterEach(() => vi.useRealTimers());

describe('Maestro setup link', () => {
  it('waits for the demo database when the link arrives before the app seeded it', () => {
    vi.useFakeTimers();
    const ls = storage({ 'bw-maestro': '1' });
    const page = load(ls);
    page.open('com.bandwith.app://auth/maestro?role=member&keep=1');
    expect(ls.getItem(DB_KEY)).toBeNull(); // nothing written to an empty database
    ls.setItem(DB_KEY, seeded('admin')); // the app seeds it a moment later
    vi.advanceTimersByTime(300);
    expect(roleIn(ls)).toBe('member');
    vi.advanceTimersByTime(300);
    expect(page.reload).toHaveBeenCalled();
  });

  it('applies the link again on the next load when the app wrote its old copy back', () => {
    vi.useFakeTimers();
    const ls = storage({ 'bw-maestro': '1', [DB_KEY]: seeded('admin') });
    const page = load(ls);
    page.open('com.bandwith.app://auth/maestro?role=member&keep=1');
    expect(roleIn(ls)).toBe('member');
    ls.setItem(DB_KEY, seeded('admin')); // the running app saves its in-memory copy
    load(ls); // the reload: this script runs before the app reads the database
    expect(roleIn(ls)).toBe('member');
    expect(ls.getItem('bw-maestro-pending')).toBeNull();
  });
});
