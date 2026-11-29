// The owner's home-screen widgets (iPhone: Scriptable; Android: HTTP
// Shortcuts) read owner-stats. Each script runs as pasted on the phone;
// here it is loaded without the phone's globals, so it only hands over its
// helpers. The repo is public: no token, no project URL in the scripts.
import { describe, expect, it } from 'vitest';
import iosSource from './bandwith-stats-ios.js?raw';
import androidSource from './bandwith-stats-android.js?raw';

type Stats = Record<string, unknown>;
interface IosHelpers {
  fmt(n: number | null | undefined): string;
  delta(today: number | null | undefined, ref: number | null | undefined): { text: string; dir: number } | null;
  levelHex(level: string | null | undefined): string;
  sparkPoints(series: number[], w: number, h: number): { x: number; y: number }[];
  detailLines(stats: Stats): string[];
  validUrl(url: string): boolean;
  THEMES: Record<string, { bg: string[]; text: string; accent: string }>;
  THEME: string;
}
interface AndroidHelpers {
  blocks(series: number[]): string;
  dot(level: string | null | undefined): string;
  widgetText(stats: Stats, now: Date): string;
}

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as new (...a: string[]) => () => Promise<void>;
async function load<T>(source: string, key: string): Promise<T> {
  delete (globalThis as Record<string, unknown>)[key];
  await new AsyncFunction(source)();
  return (globalThis as Record<string, unknown>)[key] as T;
}

const stats = (): Stats => ({
  v: 1,
  generated_at: '2026-11-29T19:30:00.000Z',
  tz: 'America/New_York',
  today: '2026-11-29',
  signups: {
    today: 3, yesterday: 4, yesterday_by_now: 2, d7: 14, d30: 52, series14: [0, 1, 0, 2, 1, 3, 1, 2, 4, 2, 5, 3, 7, 3],
    record_today: false, best_day: { day: '2026-11-27', count: 7 },
  },
  bands: { today: 1, yesterday: 0, yesterday_by_now: 0, d7: 4, d30: 15, series14: new Array(14).fill(0) },
  active_bands_7d: 9,
  activation_48h: { activated: 5, signups: 14 },
  at_risk: { count: 2, names: ['Alpha Quiet', 'Zebra Quiet'] },
  sources_7d: { languages: { en: 8, it: 4, unknown: 2 }, platforms: { ios: 6, android: 5, unknown: 3 } },
  invites_pending: 6,
  beta: { taken: 138, cap: 300, state: 'open', waitlist: 12 },
  live_week: { total: 3, rehearsals: 2, gigs: 1, since: '2026-11-23' },
  limits: {
    level: 'warn',
    email_24h: { used: 41, limit: 100, level: 'ok' },
    mau_30d: { used: 64, limit: 85, level: 'warn' },
  },
  excluded: { bands: 3, accounts: 7 },
  errors: [],
});

describe('iPhone widget (Scriptable)', () => {
  it('loads outside Scriptable and hands over its helpers', async () => {
    const w = await load<IosHelpers>(iosSource, '__bwOwnerWidget');
    expect(typeof w.delta).toBe('function');
  });

  it('deltas compare today with yesterday by this hour', async () => {
    const w = await load<IosHelpers>(iosSource, '__bwOwnerWidget');
    expect(w.delta(3, 2)).toEqual({ text: '▲1', dir: 1 });
    expect(w.delta(1, 4)).toEqual({ text: '▼3', dir: -1 });
    expect(w.delta(2, 2)).toEqual({ text: '=', dir: 0 });
    expect(w.delta(2, null)).toBe(null);
  });

  it('a missing number shows a dash, never "null"', async () => {
    const w = await load<IosHelpers>(iosSource, '__bwOwnerWidget');
    expect(w.fmt(null)).toBe('–');
    expect(w.fmt(undefined)).toBe('–');
    expect(w.fmt(0)).toBe('0');
    const s = stats();
    (s.limits as Record<string, unknown>).email_24h = { used: null, limit: 100, level: 'unknown' };
    expect(w.detailLines(s).join('\n')).not.toMatch(/null|undefined|NaN/);
  });

  it('dot colours: green ok, orange warn, red alert, grey unknown', async () => {
    const w = await load<IosHelpers>(iosSource, '__bwOwnerWidget');
    expect(w.levelHex('ok')).toBe('#2fbf71');
    expect(w.levelHex('warn')).toBe('#ff9f1a');
    expect(w.levelHex('alert')).toBe('#ff4d3d');
    expect(w.levelHex('unknown')).toBe('#8a8a8a');
    expect(w.levelHex(undefined)).toBe('#8a8a8a');
  });

  it('the sparkline spans the width, highest day at the top, flat series in the middle', async () => {
    const w = await load<IosHelpers>(iosSource, '__bwOwnerWidget');
    const pts = w.sparkPoints([0, 5, 10], 100, 20);
    expect(pts.map((p) => p.x)).toEqual([0, 50, 100]);
    expect(pts[2].y).toBeLessThan(pts[0].y);
    expect(Math.min(...pts.map((p) => p.y))).toBeGreaterThanOrEqual(0);
    expect(Math.max(...pts.map((p) => p.y))).toBeLessThanOrEqual(20);
    const flat = w.sparkPoints([0, 0, 0], 100, 20);
    expect(new Set(flat.map((p) => p.y)).size).toBe(1);
  });

  it('the detail lists every number, in Italian', async () => {
    const w = await load<IosHelpers>(iosSource, '__bwOwnerWidget');
    const text = w.detailLines(stats()).join('\n');
    for (const bit of ['Iscritti', '3', '14', '52', 'Band', 'attive', '9', '138/300', '12', 'Live', 'email', '41/100', 'MAU', '64/85']) {
      expect(text).toContain(bit);
    }
  });

  it('only an https address is accepted as the endpoint', async () => {
    const w = await load<IosHelpers>(iosSource, '__bwOwnerWidget');
    expect(w.validUrl('https://abc.supabase.co/functions/v1/owner-stats')).toBe(true);
    expect(w.validUrl('http://abc.supabase.co/functions/v1/owner-stats')).toBe(false);
    expect(w.validUrl('owner-stats')).toBe(false);
  });

  it('has both looks, Lime and Ink, in BandWith colours', async () => {
    const w = await load<IosHelpers>(iosSource, '__bwOwnerWidget');
    expect(Object.keys(w.THEMES).sort()).toEqual(['ink', 'lime']);
    expect(w.THEMES.lime.bg).toContain('#d5fb46');
    expect(w.THEMES.ink.bg).toContain('#050505');
    expect(w.THEME).toBe('ink'); // the owner's choice (B · Ink, 11-29)
  });
});

describe('Android widget (HTTP Shortcuts)', () => {
  it('blocks sparkline: one character per day, highest is a full block', async () => {
    const a = await load<AndroidHelpers>(androidSource, '__bwOwnerAndroid');
    expect(a.blocks([0, 1, 2, 4])).toBe('▁▂▄█');
    expect(a.blocks([0, 0, 0])).toBe('▁▁▁');
    expect([...a.blocks(new Array(14).fill(1))]).toHaveLength(14);
  });

  it('dots by level', async () => {
    const a = await load<AndroidHelpers>(androidSource, '__bwOwnerAndroid');
    expect([a.dot('ok'), a.dot('warn'), a.dot('alert'), a.dot('unknown'), a.dot(null)]).toEqual(['🟢', '🟠', '🔴', '⚪', '⚪']);
  });

  it('the widget text: the same numbers, short lines', async () => {
    const a = await load<AndroidHelpers>(androidSource, '__bwOwnerAndroid');
    const text = a.widgetText(stats(), new Date(2026, 10, 29, 14, 32));
    expect(text.split('\n')[0]).toBe('🟠 BandWith · 14:32');
    expect(text).toContain('3 iscritti ▲1 · 1 band ▲1');
    expect(text).toContain('7g 14 · 4 band · 30g 52 · 15');
    expect(text).toContain('beta 138/300 · attesa 12 · Live 3');
    expect(text).toContain('email 41/100 · MAU 64/85');
    for (const line of text.split('\n')) expect([...line].length).toBeLessThanOrEqual(38);
  });

  it('missing numbers show a dash', async () => {
    const a = await load<AndroidHelpers>(androidSource, '__bwOwnerAndroid');
    const s = stats();
    (s.limits as Record<string, unknown>).email_24h = { used: null, limit: 100, level: 'unknown' };
    s.beta = { taken: null, cap: null, state: null, waitlist: null };
    const text = a.widgetText(s, new Date(2026, 10, 29, 9, 5));
    expect(text).toContain('email –/100');
    expect(text).toContain('beta –/– · attesa –');
    expect(text).not.toMatch(/null|undefined|NaN/);
  });
});

describe('no secrets in the public repo', () => {
  it('the scripts carry no token and no project address', () => {
    for (const src of [iosSource, androidSource]) {
      expect(src).not.toMatch(/[a-z]{20}\.supabase\.co/);
      expect(src).not.toMatch(/sb_(secret|publishable)_/);
      expect(src).not.toMatch(/\b[0-9a-f]{40,}\b/);
    }
  });
});

type Node = { kind: string; children: Node[]; text?: string };
// Just enough of Scriptable's API to run the drawing code: it catches a
// typo or an undefined value before the owner's phone does.
const fakes = () => {
    class Stack {
      kind = 'stack';
      children: Node[] = [];
      size: unknown;
      backgroundColor: unknown;
      cornerRadius = 0;
      layoutHorizontally() {}
      layoutVertically() {}
      centerAlignContent() {}
      bottomAlignContent() {}
      topAlignContent() {}
      setPadding() {}
      addSpacer() {
        this.children.push({ kind: 'spacer', children: [] });
      }
      addStack() {
        const s = new Stack();
        this.children.push(s);
        return s;
      }
      addText(text: string) {
        if (typeof text !== 'string') throw new Error(`addText(${String(text)})`);
        const t = { kind: 'text', text, children: [], font: null, textColor: null, textOpacity: 1, lineLimit: 0, minimumScaleFactor: 1 };
        this.children.push(t);
        return t;
      }
      addImage(img: unknown) {
        if (!img) throw new Error('addImage without an image');
        const i = { kind: 'image', children: [], imageSize: null };
        this.children.push(i);
        return i;
      }
    }
    class ListWidget extends Stack {
      backgroundGradient: unknown;
      refreshAfterDate: unknown;
    }
    class DrawContext {
      size: unknown;
      opaque = true;
      respectScreenScale = false;
      setFillColor() {}
      setStrokeColor() {}
      setLineWidth() {}
      addPath() {}
      fillPath() {}
      strokePath() {}
      fillRect() {}
      fillEllipse() {}
      getImage() {
        return { image: true };
      }
    }
    class Path {
      move() {}
      addLine() {}
      addRoundedRect() {}
      closeSubpath() {}
    }
    const num = (...a: unknown[]) => {
      for (const n of a) if (typeof n !== 'number' || !Number.isFinite(n)) throw new Error(`not a number: ${String(n)}`);
    };
    class Rect { constructor(x: number, y: number, w: number, h: number) { num(x, y, w, h); } }
    class Size { constructor(w: number, h: number) { num(w, h); } }
    class Point { constructor(public x: number, public y: number) { num(x, y); } }
    class Color {
      constructor(hex: string, a?: number) {
        if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`bad colour ${hex}`);
        if (a !== undefined) num(a);
      }
    }
    class LinearGradient { colors: unknown; locations: unknown; startPoint: unknown; endPoint: unknown; }
    const f = () => ({ font: true });
    const Font = Object.assign(function Font() {}, {
      heavySystemFont: f, boldSystemFont: f, mediumSystemFont: f, boldMonospacedSystemFont: f, mediumMonospacedSystemFont: f,
    });
    return { ListWidget, DrawContext, Path, Rect, Size, Point, Color, LinearGradient, Font };
};
const texts = (n: Node): string[] => [...(n.text !== undefined ? [n.text] : []), ...n.children.flatMap(texts)];

describe('iPhone widget drawing (a stand-in for Scriptable)', () => {
  for (const theme of ['lime', 'ink']) {
    for (const family of ['small', 'medium']) {
      it(`${theme}, ${family}: draws, with the numbers and no "null"`, async () => {
        const fake = fakes();
        Object.assign(globalThis, fake);
        try {
          const w = await load<IosHelpers & { buildWidget(s: Stats, f: string, stale: boolean): Node }>(
            iosSource.replace("const THEME = 'ink';", `const THEME = '${theme}';`),
            '__bwOwnerWidget',
          );
          const all = texts(w.buildWidget(stats(), family, false)).join(' ');
          expect(all).toContain('3');
          expect(all).toContain('14');
          if (family === 'medium') {
            expect(all).toContain('138');
            expect(all).toContain('64');
          }
          expect(all).not.toMatch(/null|undefined|NaN/);
          // Missing numbers and an empty answer still draw.
          const bare = texts(w.buildWidget({ limits: {} }, family, true)).join(' ');
          expect(bare).not.toMatch(/null|undefined|NaN/);
        } finally {
          for (const k of Object.keys(fake)) delete (globalThis as Record<string, unknown>)[k];
        }
      });
    }
  }
});

describe("the owner's Mac helper (owner-stats.sh)", () => {
  it('is valid bash and never prints the token', async () => {
    const { execFileSync } = await import('node:child_process');
    const { readFileSync } = await import('node:fs');
    const path = `${process.cwd()}/scripts/owner-widget/owner-stats.sh`;
    execFileSync('bash', ['-n', path]);
    const sh = readFileSync(path, 'utf8');
    expect(sh).toMatch(/set -euo pipefail/);
    // Printed nowhere: only into pbcopy, a QR code, a header or the env file.
    expect(sh).not.toMatch(/echo[^\n]*\$\(token\)/);
    expect(sh).not.toMatch(/echo[^\n]*\$t\b/);
    expect(sh).not.toMatch(/secrets set [^\n]*OWNER_STATS_TOKEN=/);
    expect(sh).toContain('--env-file');
    // The project comes from the local env file, not from the repo.
    expect(sh).not.toMatch(/[a-z]{20}\.supabase\.co/);
  });
});


describe('the four extra numbers (11-29)', () => {
  it('iPhone detail: activation, bands at risk by name, languages, platforms, record, invites', async () => {
    const w = await load<IosHelpers>(iosSource, '__bwOwnerWidget');
    const text = w.detailLines(stats()).join('\n');
    expect(text).toContain('Attivati in 48 h (iscritti 7 giorni): 5/14');
    expect(text).toContain('Band a rischio (14 giorni ferme): 2');
    expect(text).toContain('Alpha Quiet, Zebra Quiet');
    expect(text).toContain('Lingue 7 giorni: en 8 · it 4 · unknown 2');
    expect(text).toContain('Piattaforme 7 giorni: ios 6 · android 5 · unknown 3');
    expect(text).toContain('Giorno migliore: 7 (2026-11-27)');
    expect(text).toContain('Inviti in attesa: 6');
    const rec = stats();
    (rec.signups as Record<string, unknown>).record_today = true;
    expect(w.detailLines(rec).join('\n')).toContain('★ record');
  });

  it('iPhone medium (Ink): activation and bands at risk are in the grid; a lime star on a record day', async () => {
    Object.assign(globalThis, fakes());
    try {
      const w = await load<IosHelpers & { buildWidget(s: Stats, f: string, stale: boolean): Node }>(iosSource, '__bwOwnerWidget');
      const all = texts(w.buildWidget(stats(), 'medium', false));
      expect(all).toContain('5');
      expect(all.join(' ')).toMatch(/ATTIVATI/);
      expect(all.join(' ')).toMatch(/A RISCHIO/);
      expect(all).not.toContain('★');
      const rec = stats();
      (rec.signups as Record<string, unknown>).record_today = true;
      expect(texts(w.buildWidget(rec, 'medium', false))).toContain('★');
      expect(texts(w.buildWidget(rec, 'small', false))).toContain('★');
    } finally {
      for (const k of Object.keys(fakes())) delete (globalThis as Record<string, unknown>)[k];
    }
  });

  it('Android text: activation and at-risk line, star on a record day, at most 7 short lines', async () => {
    const a = await load<AndroidHelpers>(androidSource, '__bwOwnerAndroid');
    const text = a.widgetText(stats(), new Date(2026, 10, 29, 14, 32));
    expect(text).toContain('attivati 5/14 · a rischio 2 · attive 9');
    expect(text).not.toContain('★');
    const rec = stats();
    (rec.signups as Record<string, unknown>).record_today = true;
    const recText = a.widgetText(rec, new Date(2026, 10, 29, 14, 32));
    expect(recText.split('\n')[1]).toBe('3 iscritti ▲1 ★ · 1 band ▲1');
    expect(recText.split('\n').length).toBeLessThanOrEqual(7);
    for (const line of recText.split('\n')) expect([...line].length).toBeLessThanOrEqual(38);
  });
});
