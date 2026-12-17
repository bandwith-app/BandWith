import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import indexHtml from '../../../index.html?raw';
import { whenSplashGone } from '../splash';

/**
 * The launch splash in index.html ("Hidden in the meter", owner approved 12-17):
 * an inline SVG animated by a small script, no video. FULL (2200 ms) on the
 * first launch on a device, SHORT (1100 ms) on every launch after
 * (localStorage 'bw:launch-seen'), a still mark (475 ms) with reduced motion.
 * It tells the app once that it has gone, so Face ID waits for it
 * (src/lib/splash.ts).
 */
const page = new DOMParser().parseFromString(indexHtml, 'text/html');
const overlayHtml = page.getElementById('bw-splash')?.outerHTML ?? '';
const script = [...page.querySelectorAll('body script:not([src])')]
  .map((s) => s.textContent ?? '')
  .find((s) => s.includes('bw-splash')) ?? '';

const SEEN = 'bw:launch-seen';
type SplashWindow = Window & { __bwSplashGone?: boolean; Capacitor?: unknown };
const win = window as SplashWindow;

let gone: ReturnType<typeof vi.fn<(event: Event) => void>>;
let reduced = false;

function launch({ native = true }: { native?: boolean } = {}) {
  document.body.innerHTML = overlayHtml + '<div id="root"></div>';
  win.Capacitor = { isNativePlatform: () => native, getPlatform: () => (native ? 'ios' : 'web') };
  new Function('window', 'document', script)(window, document);
  return document.getElementById('bw-splash');
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'] });
  localStorage.clear();
  reduced = false;
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
    matches: reduced && query.includes('prefers-reduced-motion'),
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }) as unknown as MediaQueryList);
  delete win.__bwSplashGone;
  gone = vi.fn<(event: Event) => void>();
  window.addEventListener('bw:splash-gone', gone);
});

afterEach(() => {
  window.removeEventListener('bw:splash-gone', gone);
  vi.restoreAllMocks();
  vi.useRealTimers();
  delete win.Capacitor;
  delete win.__bwSplashGone;
  document.body.innerHTML = '';
});

describe('launch splash markup', () => {
  it('is drawn in code: no video or rendered animation files', () => {
    expect(overlayHtml).not.toBe('');
    expect(overlayHtml).not.toMatch(/<video|<img|\.webm|\.mp4|\.webp/);
    expect(script).not.toMatch(/\.webm|\.mp4|\.webp|bandwith-splash/);
    expect(page.querySelector('#bw-splash #bw-stage svg #bw-mark')?.children.length).toBe(7);
  });
});

describe('launch splash timing', () => {
  it('plays FULL on the first launch, then remembers the device', () => {
    const overlay = launch();
    expect(overlay?.hidden).toBe(false);
    expect(overlay?.getAttribute('data-cut')).toBe('full');
    expect(localStorage.getItem(SEEN)).toBe('1');
    vi.advanceTimersByTime(2100);
    expect(gone).not.toHaveBeenCalled();
    expect(document.getElementById('bw-splash')).not.toBeNull();
    vi.advanceTimersByTime(300);
    expect(gone).toHaveBeenCalledTimes(1);
    expect(win.__bwSplashGone).toBe(true);
    expect(document.getElementById('bw-splash')).toBeNull();
    vi.advanceTimersByTime(5000);
    expect(gone).toHaveBeenCalledTimes(1);
  });

  it('plays SHORT on every launch after the first', () => {
    localStorage.setItem(SEEN, '1');
    const overlay = launch();
    expect(overlay?.getAttribute('data-cut')).toBe('short');
    vi.advanceTimersByTime(1000);
    expect(gone).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    expect(gone).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5000);
    expect(gone).toHaveBeenCalledTimes(1);
  });

  it('plays SHORT when storage cannot be read', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    expect(launch()?.getAttribute('data-cut')).toBe('short');
    vi.advanceTimersByTime(1200);
    expect(gone).toHaveBeenCalledTimes(1);
  });

  it('honours reduced motion with the still mark, whatever the cut', () => {
    reduced = true;
    const overlay = launch();
    expect(overlay?.getAttribute('data-cut')).toBe('still');
    expect(overlay?.querySelector('#bw-field')?.children.length).toBe(0);
    vi.advanceTimersByTime(520);
    expect(gone).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5000);
    expect(gone).toHaveBeenCalledTimes(1);
  });

  it('never shows on the web, and leaves the launch history alone', () => {
    launch({ native: false });
    expect(gone).toHaveBeenCalledTimes(1);
    expect(document.getElementById('bw-splash')).toBeNull();
    expect(localStorage.getItem(SEEN)).toBeNull();
    vi.advanceTimersByTime(5000);
    expect(gone).toHaveBeenCalledTimes(1);
  });

  it('still lets the app in when frames never come (stalled playback)', () => {
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 0);
    launch();
    vi.advanceTimersByTime(2600);
    expect(gone).toHaveBeenCalledTimes(1);
    expect(document.getElementById('bw-splash')).toBeNull();
  });

  // iPhone Duo simulator under load, 12-17: the first frame came ~400 ms after
  // the script ran, and a cap counted from the script cut FULL before its fade.
  it('plays the whole cut when the first frame comes late', () => {
    const raf = window.requestAnimationFrame.bind(window);
    let first = true;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      if (!first) return raf(cb);
      first = false;
      return window.setTimeout(() => raf(cb), 800);
    });
    launch();
    vi.advanceTimersByTime(800 + 2100);
    expect(gone).not.toHaveBeenCalled();
    vi.advanceTimersByTime(400);
    expect(gone).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5000);
    expect(gone).toHaveBeenCalledTimes(1);
  });

  it('Face ID waits for the splash (whenSplashGone)', async () => {
    launch();
    let unlocked = false;
    void whenSplashGone().then(() => {
      unlocked = true;
    });
    await vi.advanceTimersByTimeAsync(1500);
    expect(unlocked).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(unlocked).toBe(true);
  });
});
