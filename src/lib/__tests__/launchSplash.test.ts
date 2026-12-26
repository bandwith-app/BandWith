import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import indexHtml from '../../../index.html?raw';
import launchScreen from '../../../ios/App/App/Base.lproj/LaunchScreen.storyboard?raw';
import androidStyles from '../../../android/app/src/main/res/values/styles.xml?raw';
import androidColors from '../../../android/app/src/main/res/values/colors.xml?raw';
import androidMark from '../../../android/app/src/main/res/drawable/launch_mark.xml?raw';
import config from '../../../capacitor.config.ts?raw';
import { resetSplashForTests, splashAppMounted, splashHold, splashPark, splashWait, whenSplashStill } from '../splash';

/**
 * The launch splash in index.html ("All in", chosen by the owner 12-25): the
 * mark's pieces come in one by one, the finished logo holds still like a closed
 * door, and the tall bar opens onto the app. FULL on the first launch of the
 * day, SHORT on the later ones (localStorage 'bw:launch-day'), a still mark
 * that fades with reduced motion. With App lock on, Face ID comes over the
 * still logo and the unlock is what opens the bar (src/lib/splash.ts).
 */
const page = new DOMParser().parseFromString(indexHtml, 'text/html');
const overlayHtml = page.getElementById('bw-splash')?.outerHTML ?? '';
const script = [...page.querySelectorAll('body script:not([src])')]
  .map((s) => s.textContent ?? '')
  .find((s) => s.includes('bw-splash')) ?? '';
const css = [...page.querySelectorAll('style')].map((s) => s.textContent ?? '').join('\n');

const DAY = 'bw:launch-day';
/** The end of the opening: the bar needs 540 ms (FULL) or 480 ms (SHORT), plus the frames before it. */
const OPENING = 800;
type SplashWindow = Window & { __bwSplashGone?: boolean; __bwSplash?: unknown; Capacitor?: unknown };
const win = window as SplashWindow;

let gone: ReturnType<typeof vi.fn<(event: Event) => void>>;
let hideNative: ReturnType<typeof vi.fn>;
let reduced = false;
/** Every rounded shape the opening drew, one list per frame. */
let frames: { op: string; w: number; h: number }[][] = [];

function fakeCanvas() {
  let op = 'source-over';
  let shape = { w: 0, h: 0 };
  const ctx = {
    set globalCompositeOperation(v: string) { op = v; },
    get globalCompositeOperation() { return op; },
    setTransform: () => void frames.push([]),
    roundRect: (_x: number, _y: number, w: number, h: number) => { shape = { w, h }; },
    fill: () => void frames[frames.length - 1].push({ op, ...shape }),
    clearRect() {}, fillRect() {}, beginPath() {}, translate() {}, save() {}, restore() {},
    moveTo() {}, arcTo() {}, closePath() {},
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ctx) as never);
}

function launch({ native = true, search = '', platform = 'ios' }: { native?: boolean; search?: string; platform?: string } = {}) {
  document.body.innerHTML = overlayHtml + '<div id="root"></div>';
  window.history.replaceState(null, '', '/' + search);
  win.Capacitor = {
    isNativePlatform: () => native,
    getPlatform: () => (native ? platform : 'web'),
    nativePromise: hideNative,
  };
  new Function('window', 'document', script)(window, document);
  return document.getElementById('bw-splash');
}
const laterToday = () => {
  const d = new Date();
  localStorage.setItem(DAY, `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`);
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'] });
  localStorage.clear();
  reduced = false;
  frames = [];
  hideNative = vi.fn(async () => undefined);
  fakeCanvas();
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
  delete win.__bwSplash;
  resetSplashForTests();
  gone = vi.fn<(event: Event) => void>();
  window.addEventListener('bw:splash-gone', gone);
});

afterEach(() => {
  window.removeEventListener('bw:splash-gone', gone);
  vi.restoreAllMocks();
  vi.useRealTimers();
  delete win.Capacitor;
  delete win.__bwSplashGone;
  delete win.__bwSplash;
  window.history.replaceState(null, '', '/');
  document.body.innerHTML = '';
});

describe('launch splash markup', () => {
  it('is drawn in code from the seven pieces of the mark: no video, no pictures', () => {
    expect(overlayHtml).not.toBe('');
    expect(overlayHtml).not.toMatch(/<video|<img|\.webm|\.mp4|\.webp/);
    expect(script).not.toMatch(/\.webm|\.mp4|\.webp/);
    expect(page.querySelectorAll('#bw-splash #bw-mark > i').length).toBe(7);
  });

  it('only uses black and lime', () => {
    const own = css.slice(css.indexOf('#bw-splash')) + script;
    const colors = new Set((own.match(/#[0-9A-Fa-f]{6}\b/g) ?? []).map((c) => c.toUpperCase()));
    expect([...colors].sort()).toEqual(['#050505', '#D5FB46']);
  });
});

describe('the launch screen of the phone is the first frame of the splash', () => {
  it('iOS: a black page with the lime mark, sized like the web page draws it', () => {
    const board = launchScreen;
    expect(board).toMatch(/key="backgroundColor" red="0\.0196\d*" green="0\.0196\d*" blue="0\.0196\d*"/);
    expect(board).toMatch(/image="LaunchMark"/);
    expect(board).toMatch(/multiplier="0\.24"/);
    expect(board).not.toMatch(/image="Splash"/);
  });

  it('Android: the same black page and mark, then the app theme', () => {
    const styles = androidStyles;
    const theme = styles.slice(styles.indexOf('AppTheme.NoActionBarLaunch'));
    expect(theme).toMatch(/windowSplashScreenBackground">@color\/launch_background</);
    expect(theme).toMatch(/windowSplashScreenAnimatedIcon">@drawable\/launch_mark</);
    expect(theme).toMatch(/postSplashScreenTheme">@style\/AppTheme\.NoActionBar</);
    expect(androidColors).toMatch(/launch_background">#050505</);
    expect(androidMark).toMatch(/#D5FB46/);
  });

  it('stays up until the page has drawn that frame, and never for good', () => {
    const duration = Number(/launchShowDuration:\s*(\d+)/.exec(config)?.[1]);
    expect(duration).toBeGreaterThanOrEqual(8000); // a slow start must not end in plain black
    expect(duration).toBeLessThanOrEqual(12_000);
    expect(config).toMatch(/launchAutoHide:\s*true/);
    launch();
    expect(hideNative).not.toHaveBeenCalled();
    vi.advanceTimersByTime(120);
    expect(hideNative).toHaveBeenCalledExactlyOnceWith('SplashScreen', 'hide', { fadeOutDuration: 80 });
  });
});

describe('launch splash timing', () => {
  it('plays FULL on the first launch of the day, SHORT on the later ones', () => {
    expect(launch()?.getAttribute('data-cut')).toBe('full');
    vi.advanceTimersByTime(200);
    expect(launch()?.getAttribute('data-cut')).toBe('short');
    vi.setSystemTime(Date.now() + 24 * 3600 * 1000);
    expect(launch()?.getAttribute('data-cut')).toBe('full');
  });

  it('makes the whole of act one before the app\'s script runs, and it stands on its first frame until it may play', () => {
    const films: Keyframe[][] = [];
    const pause = vi.fn();
    const play = vi.fn();
    const proto = HTMLElement.prototype as unknown as { animate?: unknown };
    proto.animate = (frames: Keyframe[]) => { films.push(frames); return { currentTime: null, cancel() {}, pause, play }; };
    try {
      const overlay = launch(); // no timer and no frame has run yet
      expect(films.length).toBe(7);
      expect(pause).toHaveBeenCalledTimes(7);
      expect(play).not.toHaveBeenCalled();
      films.forEach((f, n) => {
        const piece = overlay?.querySelectorAll<HTMLElement>('#bw-mark > i')[n];
        for (const frame of f.slice(0, 9)) expect(frame.transform).toBe(piece?.style.transform);
        expect(f[f.length - 1].offset).toBe(1);
      });
      // Its clock never starts (no frames): the app still gets in.
      vi.advanceTimersByTime(9000);
      expect(gone).toHaveBeenCalledTimes(1);
    } finally {
      delete proto.animate;
    }
  });

  it('the launch screen leaves only once the same picture is on screen behind it', () => {
    let painted: (list: unknown) => void = () => {};
    class Observer {
      static supportedEntryTypes = ['paint'];
      constructor(cb: (list: unknown) => void) { painted = cb; }
      observe() {}
    }
    vi.stubGlobal('PerformanceObserver', Observer);
    try {
      for (const tells of [true, false]) {
        hideNative.mockClear();
        launch();
        vi.advanceTimersByTime(1000);
        expect(hideNative).not.toHaveBeenCalled();
        if (tells) {
          painted({ getEntriesByName: () => [{}] });
          expect(hideNative).not.toHaveBeenCalled();
          vi.advanceTimersByTime(17);
          expect(hideNative).not.toHaveBeenCalled(); // painted, not up yet
          vi.advanceTimersByTime(17);
        } else vi.advanceTimersByTime(3100); // the browser never says
        expect(hideNative).toHaveBeenCalledTimes(1);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('Android: the pieces wait until the launch screen is really gone, however long it takes', () => {
    let from: number | null = null;
    const play = vi.fn(() => { from = performance.now(); });
    const proto = HTMLElement.prototype as unknown as { animate?: unknown };
    proto.animate = () => ({ get currentTime() { return from === null ? 0 : performance.now() - from; }, cancel() {}, pause() {}, play });
    try {
      launch({ platform: 'android' });
      splashAppMounted();
      vi.advanceTimersByTime(3000);
      expect(hideNative).toHaveBeenCalledTimes(1);
      expect(play).not.toHaveBeenCalled();
      expect(frames.length).toBe(0);
      (win.__bwSplash as { shown(): void }).shown();
      expect(play).toHaveBeenCalledTimes(7);
      vi.advanceTimersByTime(1750);
      expect(frames.length).toBe(0); // all the pieces are seen coming in
      vi.advanceTimersByTime(300 + OPENING);
      expect(gone).toHaveBeenCalledTimes(1);

      const opened = frames.filter((f) => f.length).length;
      launch({ platform: 'android' }); // SHORT, and never told
      splashAppMounted();
      vi.advanceTimersByTime(5500);
      expect(frames.filter((f) => f.length).length).toBe(opened); // not under the launch screen
      vi.advanceTimersByTime(1700); // it starts by itself
      expect(gone).toHaveBeenCalledTimes(2);
    } finally {
      delete proto.animate;
    }
  });

  it('plays SHORT when storage cannot be read', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    expect(launch()?.getAttribute('data-cut')).toBe('short');
  });

  it('FULL: a ready app never cuts the pieces short, and the bar opens as soon as they are in', () => {
    launch();
    splashAppMounted();
    vi.advanceTimersByTime(1750);
    expect(frames.length).toBe(0);
    vi.advanceTimersByTime(300 + OPENING);
    expect(gone).toHaveBeenCalledTimes(1);
    expect(win.__bwSplashGone).toBe(true);
    expect(document.getElementById('bw-splash')).toBeNull();
    vi.advanceTimersByTime(9000);
    expect(gone).toHaveBeenCalledTimes(1);
  });

  it('SHORT: a ready app is in within a second', () => {
    laterToday();
    launch();
    splashAppMounted();
    vi.advanceTimersByTime(1000);
    expect(gone).toHaveBeenCalledTimes(1);
  });

  it('holds the logo while the app loads, then opens: never onto an empty page', () => {
    laterToday();
    launch();
    const loaded = splashWait();
    splashAppMounted();
    vi.advanceTimersByTime(2500);
    expect(frames.length).toBe(0);
    expect(gone).not.toHaveBeenCalled();
    loaded();
    vi.advanceTimersByTime(OPENING);
    expect(gone).toHaveBeenCalledTimes(1);
  });

  it('one loading page after another is still loading', () => {
    laterToday();
    launch();
    const first = splashWait();
    splashAppMounted();
    vi.advanceTimersByTime(600);
    first();
    const second = splashWait();
    vi.advanceTimersByTime(1500);
    expect(frames.length).toBe(0);
    second();
    vi.advanceTimersByTime(OPENING);
    expect(gone).toHaveBeenCalledTimes(1);
  });

  it('opens by itself when the app never says it is ready', () => {
    launch();
    vi.advanceTimersByTime(4900);
    expect(gone).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1100);
    expect(gone).toHaveBeenCalledTimes(1);
  });

  it('a slow start keeps the logo up instead of an empty page, for 12 seconds at most', () => {
    for (const loads of [true, false]) {
      gone.mockClear();
      laterToday();
      resetSplashForTests();
      launch();
      vi.advanceTimersByTime(700);
      const loaded = splashWait();
      splashAppMounted();
      vi.advanceTimersByTime(9000);
      expect(gone).not.toHaveBeenCalled();
      expect(frames.length).toBe(0);
      if (loads) loaded();
      vi.advanceTimersByTime(loads ? OPENING : 4500);
      expect(gone).toHaveBeenCalledTimes(1);
      frames = [];
    }
  });

  it('the keyboard closing under the right password does not make the logo jump', () => {
    const film: Keyframe[][] = [];
    const proto = HTMLElement.prototype as unknown as { animate?: unknown };
    const height = window.innerHeight;
    proto.animate = (f: Keyframe[]) => { film.push(f); return { currentTime: null, cancel() {}, pause() {}, play() {} }; };
    try {
      laterToday();
      launch();
      const release = splashHold();
      vi.advanceTimersByTime(700);
      splashPark({ x: 200, y: 100, side: 112 });
      vi.advanceTimersByTime(600);
      release();
      vi.advanceTimersByTime(100);
      film.length = 0;
      (window as { innerHeight: number }).innerHeight = height + 300;
      window.dispatchEvent(new Event('resize'));
      const mine = film.slice(-7); // earlier launches in this file listen too
      expect(mine.length).toBe(7); // it goes on moving, from where it is
      const [x, y] = (/translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(String(mine[0][0].transform)) ?? []).slice(1).map(Number);
      const end = (/translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(String(mine[0][24].transform)) ?? []).slice(1).map(Number);
      expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
      expect(y).toBeLessThan(end[1] - 100);
    } finally {
      delete proto.animate;
      (window as { innerHeight: number }).innerHeight = height;
    }
  });

  it('is black behind too until it opens: no flash of the page as the web view grows', () => {
    laterToday();
    const behind = () => document.documentElement.style.backgroundColor;
    launch();
    expect(behind()).toBe('rgb(5, 5, 5)');
    window.addEventListener('bw:splash-open', () => expect(behind()).toBe(''), { once: true });
    splashAppMounted();
    vi.advanceTimersByTime(1000);
    expect(gone).toHaveBeenCalledTimes(1);
    expect(behind()).toBe('');
    launch({ native: false });
    expect(behind()).toBe('');
  });

  it('still lets the app in when frames never come', () => {
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 0);
    launch();
    vi.advanceTimersByTime(8000);
    expect(gone).toHaveBeenCalledTimes(1);
    expect(document.getElementById('bw-splash')).toBeNull();
  });

  it('is out of the way at once when nothing can be drawn', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => null) as never);
    laterToday();
    launch();
    splashAppMounted();
    vi.advanceTimersByTime(1000);
    expect(gone).toHaveBeenCalledTimes(1);
  });

  it('never shows on the web or over a sign-in link, and leaves the history alone', () => {
    launch({ native: false });
    expect(gone).toHaveBeenCalledTimes(1);
    expect(document.getElementById('bw-splash')).toBeNull();
    launch({ search: '?code=abc' });
    expect(gone).toHaveBeenCalledTimes(2);
    expect(localStorage.getItem(DAY)).toBeNull();
    expect(launch({ native: false, search: '?splash=1' })?.hidden).toBe(false);
  });

  it('honours reduced motion: the still mark fades, nothing moves', () => {
    reduced = true;
    const overlay = launch();
    expect(overlay?.getAttribute('data-cut')).toBe('still');
    splashAppMounted();
    vi.advanceTimersByTime(1000);
    expect(frames.length).toBe(0);
    expect(gone).toHaveBeenCalledTimes(1);
  });
});

describe('the bar opens onto the app', () => {
  it('grows from the bar to the whole screen without ever closing again', () => {
    laterToday();
    launch();
    splashAppMounted();
    vi.advanceTimersByTime(1000);
    const holes = frames.map((f) => f.find((s) => s.op === 'destination-out')).filter((s) => !!s);
    expect(holes.length).toBeGreaterThan(15);
    for (let i = 1; i < holes.length; i++) {
      expect(holes[i]!.w).toBeGreaterThanOrEqual(holes[i - 1]!.w);
      expect(holes[i]!.h).toBeGreaterThanOrEqual(holes[i - 1]!.h);
    }
    expect(holes[0]!.w).toBeLessThan(window.innerWidth * 0.2);
    expect(holes[holes.length - 1]!.w).toBeGreaterThanOrEqual(window.innerWidth);
    expect(holes[holes.length - 1]!.h).toBeGreaterThanOrEqual(window.innerHeight);
  });

  it('a phone at four frames a second still sees the bar open, all the way, in under two seconds', () => {
    launch();
    splashAppMounted();
    while (!frames.length) vi.advanceTimersByTime(8);
    const before = frames.length;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => window.setTimeout(() => cb(performance.now()), 250));
    vi.advanceTimersByTime(1900);
    expect(gone).toHaveBeenCalledTimes(1);
    expect(frames.length - before).toBeGreaterThanOrEqual(5);
    const width = (n: number) => Math.max(...frames[n].map((s) => s.w));
    expect(width(frames.length - 1)).toBeGreaterThanOrEqual(window.innerWidth); // not cut halfway
  });

  it('a frame that comes late does not skip the opening', () => {
    laterToday();
    launch();
    splashAppMounted();
    while (!frames.length) vi.advanceTimersByTime(8);
    const before = frames.length;
    const raf = window.requestAnimationFrame.bind(window);
    vi.spyOn(window, 'requestAnimationFrame').mockImplementationOnce((cb) => window.setTimeout(() => raf(cb), 250));
    vi.advanceTimersByTime(330);
    expect(gone).not.toHaveBeenCalled();
    vi.advanceTimersByTime(700);
    expect(gone).toHaveBeenCalledTimes(1);
    expect(frames.length - before).toBeGreaterThan(12);
  });
});

describe('the unlock opens the app', () => {
  it('Face ID waits for the finished logo: 1.7 s in FULL, at once in SHORT', async () => {
    for (const [cut, notYet, by] of [['full', 1550, 1900], ['short', 0, 200]] as const) {
      localStorage.clear();
      if (cut === 'short') laterToday();
      launch();
      const asked = vi.fn();
      void whenSplashStill().then(asked);
      await vi.advanceTimersByTimeAsync(notYet);
      expect(asked).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(by - notYet);
      expect(asked).toHaveBeenCalledTimes(1);
    }
  });

  it('holds as long as the check takes, and opens only on the app behind it', () => {
    laterToday();
    launch();
    const release = splashHold();
    splashAppMounted();
    vi.advanceTimersByTime(60_000);
    expect(gone).not.toHaveBeenCalled();
    expect(document.getElementById('bw-splash')?.hasAttribute('data-held')).toBe(true);
    // Unlocked: the app mounts and is still loading.
    release();
    const loaded = splashWait();
    vi.advanceTimersByTime(1000);
    expect(frames.length).toBe(0);
    expect(gone).not.toHaveBeenCalled();
    loaded();
    vi.advanceTimersByTime(OPENING);
    expect(gone).toHaveBeenCalledTimes(1);
  });

  it('the page failsafe never uncovers a locked app', () => {
    expect(css).toMatch(/#bw-splash\s*\{[^}]*animation:\s*bw-splash-failsafe 0s linear 8s forwards/);
    expect(css).toMatch(/#bw-splash\[data-held\], #bw-splash\[data-loading\]\s*\{[^}]*animation:\s*none/);
  });

  it('unlocked, but the app never gets ready: it opens anyway', () => {
    launch();
    const release = splashHold();
    vi.advanceTimersByTime(20_000);
    release();
    splashWait();
    vi.advanceTimersByTime(14_000);
    expect(gone).toHaveBeenCalledTimes(1);
  });

  it('with no splash on the page nothing waits', async () => {
    launch({ native: false });
    await expect(whenSplashStill()).resolves.toBeUndefined();
    splashHold()();
    splashWait()();
  });
});
