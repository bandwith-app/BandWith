/**
 * The stylesheet side of the keyboard on iOS (found by the emulator check on
 * an iPhone 17 Pro Max: a gig's title sheet went 388 → 422 → 205, the chat's
 * message box 862 → 896 → 549, instead of one move).
 *
 * - --safe-bottom (the home indicator's 34 px) is zeroed with the keyboard up
 *   on Android only. On iOS env(safe-area-inset-bottom) drops to 0 by itself
 *   when the web view ends above the home indicator; zeroing it from
 *   keyboardWillShow, half a second before the web view shrinks, dropped every
 *   bottom sheet and bottom bar by 34 px first.
 * - In the iOS app, bottom sheets and full-screen layers are pinned to the
 *   bottom of 100vh: right after the web view shrinks WKWebView keeps fixed
 *   layers on the old bottom for a few frames while vh and env() are new.
 *
 * Browsers and jsdom don't lay out native WebView states, so this checks the
 * rules as written (like RehearsalPollModal.keyboard.test.tsx does).
 */
import { describe, expect, it } from 'vitest';

const FS = 'node:fs';
const readCss = async (name: string): Promise<string> => {
  const { readFileSync } = (await import(/* @vite-ignore */ FS)) as { readFileSync: (p: string, enc: 'utf8') => string };
  const cwd = (globalThis as unknown as { process: { cwd: () => string } }).process.cwd();
  return readFileSync(`${cwd}/src/styles/${name}`, 'utf8');
};
/** Rules (selector → body) of a stylesheet, comments dropped. */
const rules = (css: string) =>
  [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1].trim(), body: m[2] }));

describe('keyboard up: the home-indicator inset', () => {
  it('is zeroed on Android with the keyboard flag, on iOS only once the keyboard covers the view', async () => {
    const zeroing = rules(await readCss('theme.css')).filter((r) => /data-keyboard="open"/.test(r.selector) && /--safe-bottom:\s*0/.test(r.body));
    expect(zeroing.length).toBeGreaterThan(0);
    for (const r of zeroing) {
      for (const part of r.selector.split(',')) {
        // Never from the keyboard flag alone on iOS (keyboardWillShow comes
        // half a second before anything moves).
        expect(/\[data-platform="android"\]/.test(part) || /\[data-keyboard-covers\]/.test(part), part).toBe(true);
      }
    }
    // iOS (keyboardInsets.covers.test.ts): 100vh can reach the keyboard a
    // frame before env() does; the message box rose on the inset, then fell.
    expect(zeroing.some((r) => /is-native:not\(\.is-android\).*\[data-keyboard-covers\]/.test(r.selector))).toBe(true);
  });
});

describe('iOS app: fixed layers pinned to the bottom of 100vh', () => {
  it('bottom sheets and full-screen layers', async () => {
    const pin = rules(await readCss('index.css')).find((r) => /bottom:\s*max\(0px,\s*calc\(100% - 100vh\)\)/.test(r.body));
    expect(pin, 'a rule pinning fixed layers to 100vh').toBeTruthy();
    expect(pin!.selector).toMatch(/is-native:not\(\.is-android\)/);
    expect(pin!.selector).toMatch(/\.bw-sheet\.fixed\.bottom-0/);
    expect(pin!.selector).toMatch(/\.bw-pane-detail\.fixed\.inset-0/);
  });
});

describe("keyboard up: a gig's bottom bar (Open Live, the answer)", () => {
  it('steps aside, on iOS only once the keyboard covers the view: with a keyboard of its own it stays', async () => {
    const away = rules(await readCss('index.css')).filter((r) => /bw-ed-primary-bar/.test(r.selector) && /display:\s*none/.test(r.body));
    expect(away).toHaveLength(1);
    expect(away[0].selector).toMatch(/bw-ed-answer-bar/);
    for (const part of away[0].selector.split(/,\s*(?=:root)/)) {
      expect(/\[data-platform="android"\]/.test(part) || /\[data-keyboard-covers\]/.test(part), part).toBe(true);
    }
  });
});

describe('keyboard up: the room at the foot of a page', () => {
  /** Every rule with the @media it stands in, comments dropped. */
  const walk = (css: string) => {
    const out: { selector: string; body: string; media: string }[] = [];
    const open: { head: string; from: number }[] = [];
    let from = 0;
    const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
    for (let i = 0; i < text.length; i++) {
      if (text[i] === '{') {
        open.push({ head: text.slice(from, i).trim(), from: i + 1 });
        from = i + 1;
      } else if (text[i] === ';') from = i + 1;
      else if (text[i] === '}') {
        const rule = open.pop();
        from = i + 1;
        if (rule && !rule.head.startsWith('@')) out.push({ selector: rule.head, body: text.slice(rule.from, i), media: open.map((o) => o.head).join(' ') });
      }
    }
    return out;
  };

  // Emulator check, iPad upright, "Ask the band" scrolled to its end: the tab bar's 90 px went with the first event of
  // the keys (keyboardWillShow) and the view shrank half a second later, so the field went 845 > 935 > 615. On a phone
  // the same with the Publish bar (147 > 298 > 147) and with the song editor's three parts (415 > 524 > 304).
  it('goes with the keys (data-keyboard-covers), never at their first event', async () => {
    const early: string[] = [];
    for (const name of ['index.css', 'tablet.css', 'song-editing.css', 'large-text.css', 'duo-panes.css', 'theme.css']) {
      for (const r of walk(await readCss(name))) {
        // A low view (max-height) is one the keys have already made low.
        if (/max-height/.test(r.media)) continue;
        if (!/(^|[;\s])(display|position|flex|overflow|overflow-y|bottom|height|min-height|padding|padding-bottom|scroll-padding-bottom|--bw-nav-bottom|--bw-nav-clear)\s*:/.test(r.body)) continue;
        for (const part of r.selector.split(/,\s*(?=:root|html|\[data)/)) {
          if (!/data-keyboard="open"/.test(part) || /data-keyboard-covers|data-platform="android"/.test(part)) continue;
          // The Duo half folded: a sheet or a list goes up to the Display once and stays (616 > 182). Not a page with its bar at
          // the foot, where the field left the screen until the view shrank (contract 380 > 747 > 153, song 505 > 1060 > 380).
          if (/data-bw-posture="tabletop"/.test(part) && name !== 'song-editing.css' && !/\.bw-fold-form\.flex-col/.test(part)) continue;
          // The rail of a tablet on its side stays.
          if (/data-bw-nav-dock="left"/.test(part)) continue;
          early.push(`${name}: ${part.replace(/\s+/g, ' ').slice(0, 160)}`);
        }
      }
    }
    expect(early).toEqual([]);
  });

  it('a tablet held upright: the tab bar and the room under every page go together', async () => {
    const nav = walk(await readCss('tablet.css')).filter((r) => /--bw-nav-bottom:\s*calc|bottom:\s*var\(--bw-nav-bottom\)/.test(r.body));
    expect(nav).toHaveLength(2);
    for (const r of nav) expect(r.selector).toContain(':not([data-keyboard-covers])');
    const bar = walk(await readCss('index.css')).filter((r) => /\.bw-nav-bar$/.test(r.selector) && /display:\s*none/.test(r.body));
    expect(bar.map((r) => r.selector)).toEqual(['html[data-keyboard-covers] .bw-nav-bar']);
  });
});
