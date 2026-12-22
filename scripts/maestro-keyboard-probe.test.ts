// The keyboard probe (maestro/setup/bw-maestro-setup.js): a field that goes one
// way and then back jumped. Not when the keyboard itself changed height under it:
// Sign in on Android, 12-21 and 12-22: from the email to the password the keyboard
// drops its "Suggest contact names?" strip (40 px). The page is scrolled to its
// end, so the field comes down by those 40 px with the view, if the strip goes
// after the field has moved; the same app passed when it went before.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { afterEach, describe, expect, it, vi } from 'vitest';

const code = readFileSync(resolve(__dirname, '../maestro/setup/bw-maestro-setup.js'), 'utf8');
type Place = { top: number; h: number; k?: 0 | 1 };

/** Focuses a field that is at each place for 300 ms, then rests at the last: the probe's verdict. */
function follow(places: Place[]): string {
  vi.useFakeTimers();
  let at = places[0];
  const noop = () => {};
  const listeners: Record<string, (e: { target: unknown }) => void> = {};
  const box = (top: number, height: number) => ({ top, height, bottom: top + height, left: 16, right: 396, width: 380 });
  const plain = () => ({ addEventListener: noop, setAttribute: noop, getAttribute: () => null, querySelector: () => null, querySelectorAll: () => [], appendChild: noop, style: {} as Record<string, string>, textContent: '', getBoundingClientRect: () => box(0, at.h) });
  const field = { ...plain(), tagName: 'INPUT', getAttribute: (n: string) => (n === 'placeholder' ? 'Your password' : null), contains: () => false, getBoundingClientRect: () => box(at.top, 48) };
  const made: ReturnType<typeof plain>[] = [];
  const root = { ...plain(), getAttribute: (n: string) => (n === 'data-keyboard' && at.k !== 0 ? 'open' : null) };
  const store = { getItem: () => null, setItem: noop, removeItem: noop, key: () => null, length: 0 };
  const win: Record<string, unknown> = {
    localStorage: store, sessionStorage: store, location: { reload: noop },
    document: {
      ...plain(), documentElement: root, body: plain(), activeElement: field, elementFromPoint: () => field,
      createElement: () => { const el = plain(); made.push(el); return el; },
      addEventListener: (type: string, fn: (e: { target: unknown }) => void) => { if (type === 'focusin') listeners.focusin = fn; },
    },
    indexedDB: { deleteDatabase: () => ({}) }, navigator: { userAgent: 'test' }, MutationObserver: class { observe() {} disconnect() {} },
    fetch: noop, addEventListener: noop, getComputedStyle: () => ({ paddingBottom: '0px' }), performance: { now: () => Date.now() },
    get innerHeight() { return at.h; }, innerWidth: 412, scrollY: 0,
    Capacitor: { Plugins: { App: { addListener: noop } } },
    Date, URL, URLSearchParams, JSON, Math, Object, Array, String, Number, Function, setTimeout, clearTimeout, setInterval, clearInterval,
  };
  win.window = win;
  vm.runInNewContext(code, win);
  listeners.focusin({ target: field });
  for (const p of places) { at = p; vi.advanceTimersByTime(300); }
  vi.advanceTimersByTime(2000);
  return made.map((el) => el.textContent).find((s) => s.startsWith('bw-kb')) ?? 'no verdict';
}

afterEach(() => vi.useRealTimers());

describe('Maestro keyboard probe: jumps', () => {
  it('one move to its place passes', () => {
    expect(follow([{ top: 480, h: 520 }, { top: 288, h: 520 }])).toMatch(/^bw-kb ok/);
  });
  it('the keyboard drops its suggestion strip under a field already moved: no jump (the gate\'s trace)', () => {
    expect(follow([{ top: 480, h: 520 }, { top: 288, h: 520 }, { top: 328, h: 560 }])).toMatch(/^bw-kb ok/);
  });
  it('the same way back with the keyboard still: a jump', () => {
    expect(follow([{ top: 480, h: 520 }, { top: 288, h: 520 }, { top: 328, h: 520 }])).toMatch(/^bw-kb fail: "Your password" jumped/);
  });
  it('further back than the strip is tall: a jump', () => {
    expect(follow([{ top: 480, h: 520 }, { top: 288, h: 520 }, { top: 350, h: 560 }])).toMatch(/jumped/);
    expect(follow([{ top: 480, h: 520 }, { top: 288, h: 520 }, { top: 388, h: 560 }])).toMatch(/jumped/);
  });
  it('a keyboard that goes away and comes back, or is only coming up, excuses nothing', () => {
    expect(follow([{ top: 480, h: 520 }, { top: 288, h: 520 }, { top: 480, h: 863 }, { top: 288, h: 520 }])).toMatch(/jumped/);
    expect(follow([{ top: 480, h: 560, k: 0 }, { top: 288, h: 520 }, { top: 328, h: 520 }])).toMatch(/jumped/);
  });
});
