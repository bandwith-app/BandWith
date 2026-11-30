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
  limitWords(level: string | null | undefined): string;
  plural(n: number | null | undefined, one: string, many: string): string;
  sparkBars(series: number[], w: number, h: number): { x: number; y: number; w: number; h: number; today: boolean }[];
  detailLines(stats: Stats): string[];
  validUrl(url: string): boolean;
  INK: Record<string, string>;
}
interface AndroidHelpers {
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

  it('deltas say it in words against yesterday by this hour, never "="', async () => {
    const w = await load<IosHelpers>(iosSource, '__bwOwnerWidget');
    expect(w.delta(3, 2)).toEqual({ text: '+1 vs ieri', dir: 1 });
    expect(w.delta(1, 4)).toEqual({ text: '−3 vs ieri', dir: -1 });
    expect(w.delta(2, 2)).toEqual({ text: 'come ieri', dir: 0 });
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

  it('singular and plural in Italian', async () => {
    const w = await load<IosHelpers>(iosSource, '__bwOwnerWidget');
    expect(w.plural(1, 'iscritto', 'iscritti')).toBe('1 iscritto');
    expect(w.plural(0, 'iscritto', 'iscritti')).toBe('0 iscritti');
    expect(w.plural(4, 'iscritto', 'iscritti')).toBe('4 iscritti');
    expect(w.plural(null, 'iscritto', 'iscritti')).toBe('– iscritti');
  });

  it('dot colours and words: green ok, orange from 70%, red from 90%, grey unknown', async () => {
    const w = await load<IosHelpers>(iosSource, '__bwOwnerWidget');
    expect(w.levelHex('ok')).toBe('#2fbf71');
    expect(w.levelHex('warn')).toBe('#ff9f1a');
    expect(w.levelHex('alert')).toBe('#ff4d3d');
    expect(w.levelHex(undefined)).toBe('#8a8a8a');
    expect(w.limitWords('ok')).toBe('limiti ok');
    expect(w.limitWords('warn')).toBe('limiti oltre 70%');
    expect(w.limitWords('alert')).toBe('limiti oltre 90%');
    expect(w.limitWords(null)).toBe('limiti n/d');
  });

  it('sparkline: no bar on a zero day, the highest day full height, today marked', async () => {
    const w = await load<IosHelpers>(iosSource, '__bwOwnerWidget');
    const bars = w.sparkBars([0, 0, 1, 5, 0, 1], 120, 30);
    expect(bars).toHaveLength(3); // zero days draw nothing (only the baseline)
    expect(bars.map((b) => b.h)).toEqual([6, 30, 6]);
    for (const b of bars) {
      expect(b.y + b.h).toBe(30);
      expect(b.x + b.w).toBeLessThanOrEqual(120);
    }
    expect(bars.filter((b) => b.today)).toHaveLength(1);
    expect(bars[2].today).toBe(true);
    expect(w.sparkBars([0, 0, 0], 120, 30)).toEqual([]);
  });

  it('the detail is grouped in sections and lists every number, in Italian', async () => {
    const w = await load<IosHelpers>(iosSource, '__bwOwnerWidget');
    const text = w.detailLines(stats()).join('\n');
    for (const head of ['OGGI', 'ULTIMI 7 GIORNI', 'ULTIMI 30 GIORNI', 'SALUTE DELLE BAND', 'PROVENIENZA', 'BETA E LIMITI']) {
      expect(text).toContain(head);
    }
    for (const bit of [
      'Iscritti: 3', 'ieri a quest\'ora 2', 'Band nuove: 1', '14 iscritti', '52 iscritti', 'Band attive: 9',
      'Posti beta: 138 su 300', 'lista d\'attesa 12', 'Live da lunedì: 3 (prove 2, concerti 1)',
      'Email 24 h: 41 su 100', 'Utenti 30 giorni (MAU): 64 su 85, oltre 70%',
    ]) {
      expect(text).toContain(bit);
    }
  });

  it('only an https address is accepted as the endpoint', async () => {
    const w = await load<IosHelpers>(iosSource, '__bwOwnerWidget');
    expect(w.validUrl('https://abc.supabase.co/functions/v1/owner-stats')).toBe(true);
    expect(w.validUrl('http://abc.supabase.co/functions/v1/owner-stats')).toBe(false);
    expect(w.validUrl('owner-stats')).toBe(false);
  });

  it('Ink look in BandWith colours (the owner\'s choice, 11-29)', async () => {
    const w = await load<IosHelpers>(iosSource, '__bwOwnerWidget');
    expect(w.INK.bg).toBe('#050505');
    expect(w.INK.lime).toBe('#d5fb46');
  });
});

describe('Android widget (HTTP Shortcuts)', () => {
  it('dots by level', async () => {
    const a = await load<AndroidHelpers>(androidSource, '__bwOwnerAndroid');
    expect([a.dot('ok'), a.dot('warn'), a.dot('alert'), a.dot('unknown'), a.dot(null)]).toEqual(['🟢', '🟠', '🔴', '⚪', '⚪']);
  });

  it('four labelled lines, in words', async () => {
    const a = await load<AndroidHelpers>(androidSource, '__bwOwnerAndroid');
    const text = a.widgetText(stats(), new Date(2026, 10, 29, 14, 32));
    expect(text.split('\n')).toEqual([
      'Oggi: 3 iscritti (+1 vs ieri) · 1 band',
      '7 giorni: 14 iscritti · 4 band',
      'Attivati: 5 su 14 nuovi · A rischio: 2',
      '🟠 Limiti oltre 70% · aggiornato 14:32',
    ]);
  });

  it('the live numbers of 11-29: singular, "come ieri", never "="', async () => {
    const a = await load<AndroidHelpers>(androidSource, '__bwOwnerAndroid');
    const s = stats();
    s.signups = { ...(s.signups as object), today: 1, yesterday_by_now: 0, d7: 4 };
    s.bands = { ...(s.bands as object), today: 0, d7: 1 };
    s.activation_48h = { activated: 1, signups: 4 };
    s.at_risk = { count: 0, names: [] };
    s.limits = { level: 'ok', email_24h: { used: 3, limit: 100, level: 'ok' }, mau_30d: { used: 18, limit: 85, level: 'ok' } };
    const text = a.widgetText(s, new Date(2026, 10, 29, 18, 12));
    expect(text.split('\n')).toEqual([
      'Oggi: 1 iscritto (+1 vs ieri) · 0 band',
      '7 giorni: 4 iscritti · 1 band',
      'Attivati: 1 su 4 nuovi · A rischio: 0',
      '🟢 Limiti ok · aggiornato 18:12',
    ]);
    (s.signups as Record<string, unknown>).yesterday_by_now = 1;
    expect(a.widgetText(s, new Date()).split('\n')[0]).toBe('Oggi: 1 iscritto (come ieri) · 0 band');
    expect(a.widgetText(s, new Date())).not.toContain('=');
  });

  it('a record day gets a star; every line stays short', async () => {
    const a = await load<AndroidHelpers>(androidSource, '__bwOwnerAndroid');
    const rec = stats();
    (rec.signups as Record<string, unknown>).record_today = true;
    const text = a.widgetText(rec, new Date(2026, 10, 29, 14, 32));
    expect(text.split('\n')[0]).toBe('Oggi: 3 iscritti ★ (+1 vs ieri) · 1 band');
    for (const line of text.split('\n')) expect([...line].length).toBeLessThanOrEqual(42);
  });

  it('missing numbers show a dash', async () => {
    const a = await load<AndroidHelpers>(androidSource, '__bwOwnerAndroid');
    const text = a.widgetText({ limits: {} }, new Date(2026, 10, 29, 9, 5));
    expect(text).toContain('Oggi: – iscritti');
    expect(text).toContain('⚪ Limiti n/d');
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
    const widths: number[] = [];
    const paddings: number[][] = [];
    class Stack {
      kind = 'stack';
      children: Node[] = [];
      private _size: unknown;
      get size() {
        return this._size;
      }
      set size(v: unknown) {
        widths.push((v as { w: number }).w);
        this._size = v;
      }
      backgroundColor: unknown;
      cornerRadius = 0;
      layoutHorizontally() {}
      layoutVertically() {}
      centerAlignContent() {}
      bottomAlignContent() {}
      topAlignContent() {}
      setPadding(...p: number[]) {
        paddings.push(p);
      }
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
        const i = { kind: 'image', children: [], imageSize: null, resizable: true, applyFittingContentMode() {}, applyFillingContentMode() {} };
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
    class Size { constructor(public w: number, public h: number) { num(w, h); } }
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
      heavySystemFont: f, boldSystemFont: f, semiboldSystemFont: f, mediumSystemFont: f, systemFont: f, regularSystemFont: f,
      boldMonospacedSystemFont: f, mediumMonospacedSystemFont: f,
    });
    return { ListWidget, DrawContext, Path, Rect, Size, Point, Color, LinearGradient, Font, widths, paddings };
};
const texts = (n: Node): string[] => [...(n.text !== undefined ? [n.text] : []), ...n.children.flatMap(texts)];

type Built = Node & { sizes: number[] };
const drawn = async (fake: ReturnType<typeof fakes>) => {
  Object.assign(globalThis, fake);
  return load<IosHelpers & { buildWidget(s: Stats, f: string, stale: boolean): Built }>(iosSource, '__bwOwnerWidget');
};
const cleanup = () => {
  for (const k of Object.keys(fakes())) delete (globalThis as Record<string, unknown>)[k];
};
const live = (): Stats => {
  const s = stats();
  s.signups = { ...(s.signups as object), today: 1, yesterday_by_now: 0, d7: 4, d30: 17, series14: [0, 0, 1, 5, 1, 5, 1, 1, 0, 1, 1, 0, 0, 1] };
  s.bands = { ...(s.bands as object), today: 0, yesterday_by_now: 0, d7: 1, d30: 15 };
  s.activation_48h = { activated: 1, signups: 4 };
  s.at_risk = { count: 0, names: [] };
  s.limits = { level: 'ok', email_24h: { used: 3, limit: 100, level: 'ok' }, mau_30d: { used: 18, limit: 85, level: 'ok' } };
  return s;
};

describe('iPhone widget drawing v3 (a stand-in for Scriptable)', () => {
  for (const family of ['small', 'medium', 'large']) {
    it(`${family}: draws, no "null", no "=", no fixed widths, even padding`, async () => {
      const fake = fakes();
      try {
        const w = await drawn(fake);
        const built = w.buildWidget(live(), family, false);
        const all = texts(built).join(' | ');
        expect(all).not.toMatch(/null|undefined|NaN/);
        expect(texts(built)).not.toContain('=');
        // Fixed widths overflowed the padding on the open Duo (v2): none now.
        expect(fake.widths.filter((x) => x > 2)).toEqual([]);
        expect(fake.paddings).toContainEqual([16, 16, 16, 16]);
        const bare = texts(w.buildWidget({ limits: {} }, family, true)).join(' ');
        expect(bare).not.toMatch(/null|undefined|NaN/);
        expect(bare).toContain('offline');
      } finally {
        cleanup();
      }
    });
  }

  it("small: today's two numbers with words, then the week in a line", async () => {
    try {
      const w = await drawn(fakes());
      const t = texts(w.buildWidget(live(), 'small', false));
      for (const bit of ['Iscritti', '1', '+1 vs ieri', 'Band', '0', 'come ieri', 'Ultimi 7 giorni', '4 iscritti · 1 band']) expect(t).toContain(bit);
    } finally {
      cleanup();
    }
  });

  it('medium: four labelled numbers, the week in words, the limit in words', async () => {
    try {
      const w = await drawn(fakes());
      const t = texts(w.buildWidget(live(), 'medium', false));
      for (const bit of ['Iscritti oggi', '+1 vs ieri', 'Band oggi', 'come ieri', 'Attivati in 48 h', ' su 4 nuovi', 'Band a rischio', ' ferme 14 g', 'Ultimi 7 giorni: ', '4 iscritti · 1 band nuova', 'limiti ok']) {
        expect(t).toContain(bit);
      }
      // Everything else waits in the detail.
      expect(t.join(' ')).not.toMatch(/beta|MAU|Live/i);
    } finally {
      cleanup();
    }
  });

  it('large: the full set with labels', async () => {
    try {
      const w = await drawn(fakes());
      const t = texts(w.buildWidget(live(), 'large', false));
      for (const bit of [
        'Ultimi 7 giorni', '4 iscritti · 1 band', 'Ultimi 30 giorni', '17 iscritti · 15 band', 'Iscritti al giorno · ultimi 14 giorni',
        'Attivati', 'A rischio', 'Band attive', '9', 'Live', '3', 'Posti beta', '138', ' /300', 'Utenti 30 g', '18', ' /85',
      ]) {
        expect(t).toContain(bit);
      }
    } finally {
      cleanup();
    }
  });

  it("a lime star next to today's sign-ups on a record day only", async () => {
    try {
      const w = await drawn(fakes());
      expect(texts(w.buildWidget(live(), 'medium', false))).not.toContain('★');
      const rec = live();
      (rec.signups as Record<string, unknown>).record_today = true;
      for (const f of ['small', 'medium', 'large']) expect(texts(w.buildWidget(rec, f, false))).toContain('★');
    } finally {
      cleanup();
    }
  });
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


describe('the four extra numbers (11-29), in the detail', () => {
  it('activation, bands at risk by name, languages, platforms, record, invites', async () => {
    const w = await load<IosHelpers>(iosSource, '__bwOwnerWidget');
    const text = w.detailLines(stats()).join('\n');
    expect(text).toContain('Attivati in 48 h: 5 su 14 nuovi iscritti');
    expect(text).toContain('A rischio (ferme da 14 giorni): 2');
    expect(text).toContain('Alpha Quiet, Zebra Quiet');
    expect(text).toContain('Lingue: en 8 · it 4 · unknown 2');
    expect(text).toContain('Piattaforme: ios 6 · android 5 · unknown 3');
    expect(text).toContain('Giorno migliore: 7 (2026-11-27)');
    expect(text).toContain('Inviti alle band in attesa: 6');
    const rec = stats();
    (rec.signups as Record<string, unknown>).record_today = true;
    expect(w.detailLines(rec).join('\n')).toContain('★ Record: 3 iscritti oggi');
  });
});
