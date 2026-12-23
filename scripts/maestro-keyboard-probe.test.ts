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
type Place = {
  top: number;
  h: number;
  k?: 0 | 1;
  /** What a timer reads between two frames, before the app has corrected it for the next one. */
  unpainted?: number;
  /** A busy device: no frame is drawn while the field is here. */
  noFrames?: boolean;
  ms?: number;
};

/** Focuses a field that is at each place for 300 ms, then rests at the last: the probe's verdict. */
function follow(places: Place[]): string {
  vi.useFakeTimers();
  let at = places[0];
  let painted = false;
  const topNow = () => (painted ? at.top : at.unpainted ?? at.top);
  const requestAnimationFrame = (fn: () => void) => {
    setTimeout(function frame() {
      if (at.noFrames) return void setTimeout(frame, 16);
      fn();
      painted = true;
      setTimeout(() => { painted = false; }, 5);
    }, 16);
  };
  const noop = () => {};
  const listeners: Record<string, (e: { target: unknown }) => void> = {};
  const box = (top: number, height: number) => ({ top, height, bottom: top + height, left: 16, right: 396, width: 380 });
  const plain = () => ({ addEventListener: noop, setAttribute: noop, getAttribute: () => null, querySelector: () => null, querySelectorAll: () => [], appendChild: noop, style: {} as Record<string, string>, textContent: '', getBoundingClientRect: () => box(0, at.h) });
  const field = { ...plain(), tagName: 'INPUT', getAttribute: (n: string) => (n === 'placeholder' ? 'Your password' : null), contains: () => false, getBoundingClientRect: () => box(topNow(), 48) };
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
    Date, URL, URLSearchParams, JSON, Math, Object, Array, String, Number, Function, setTimeout, clearTimeout, setInterval, clearInterval, requestAnimationFrame,
  };
  win.window = win;
  vm.runInNewContext(code, win);
  listeners.focusin({ target: field });
  for (const p of places) { at = p; vi.advanceTimersByTime(p.ms ?? 300); }
  vi.advanceTimersByTime(3000);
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

describe('Maestro keyboard probe: what is on the screen (the gate of 12-23)', () => {
  it('a place read between two frames, corrected before it is drawn, is no jump', () => {
    expect(follow([{ top: 862, h: 956, k: 0 }, { top: 549, h: 956, unpainted: 515 }, { top: 549, h: 609 }])).toMatch(/^bw-kb ok/);
  });
  it('the same place drawn is still a jump', () => {
    expect(follow([{ top: 862, h: 956, k: 0 }, { top: 515, h: 956 }, { top: 549, h: 609 }])).toMatch(/jumped/);
  });
  it('a second with no frame drawn is no rest: the verdict waits for where the field lands', () => {
    expect(follow([{ top: 638, h: 636, noFrames: true, ms: 1500 }, { top: 638, h: 636, ms: 100 }, { top: 350, h: 636 }])).toMatch(/^bw-kb ok/);
  });
  it('a field drawn under the keyboard for longer than a second fails', () => {
    expect(follow([{ top: 638, h: 636, ms: 1500 }, { top: 350, h: 636 }])).toMatch(/out of sight/);
  });
  it('the view shrinks to the keyboard late, the field goes up right after: in sight', () => {
    // The Mac's trace: flag +428, view 636 at +1165, field up at +1266. Slower on GitHub: over a second.
    expect(follow([{ top: 638, h: 956, k: 0, ms: 400 }, { top: 638, h: 956, ms: 1000 }, { top: 638, h: 636, ms: 100 }, { top: 350, h: 636 }])).toMatch(/^bw-kb ok/);
  });
  it('a field left there once the view has shrunk still fails, with its path', () => {
    expect(follow([{ top: 638, h: 956, k: 0 }, { top: 638, h: 636, ms: 1500 }, { top: 350, h: 636 }])).toMatch(/out of sight .*\(top 638 h956/);
  });
});
