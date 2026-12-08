// The owner's home-screen widgets (iPhone: Scriptable; Android: HTTP
// Shortcuts) read owner-stats. Each script runs as pasted on the phone;
// here it is loaded without the phone's globals, so it only hands over its
// helpers. The repo is public: no token, no project URL in the scripts.
import { describe, expect, it } from 'vitest';
import iosSource from './bandwith-stats-ios.js?raw';
import androidSource from './bandwith-stats-android.js?raw';
// The iPhone script as it was before the monthly email limit (v4.1, #393):
// phones that still run it must read the new answer without a wrong number.
import legacyIosSource from './legacy/bandwith-stats-ios-v4.1.js?raw';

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
    email_24h: { used: null, limit: null, level: 'unknown' },
    email_month: { used: 41_250, limit: 50_000, level: 'warn', since: '2026-11-27', renews: '2026-12-27', source: 'header' },
    mau_30d: { used: 7_200, limit: 10_000, level: 'warn' },
  },
  emails_24h: 37,
  excluded: { bands: 3, accounts: 7 },
  errors: [],
  totals: { accounts: 86, accounts_in_band: 61, bands: 23, bands_active_7d: 9 },
  active_users: { d7: 31, d30: 64 },
  returning: { active: 4, signups: 11, from: '2026-11-16', to: '2026-11-22' },
  app_errors_24h: { count: 5, prev_24h: 2, top_screen: { name: 'Stage', count: 3 }, top_version: { name: '1.0.18', count: 4 }, platforms: { ios: 3, android: 2 } },
  platforms: {
    exact: true,
    people: { ios: 40, android: 25, web: 15, unknown: 6 },
    d30: { ios: 30, android: 20, web: 9 },
    versions: { ios: { name: '1.0.24', count: 22 }, android: { name: '1.0.24', count: 14 } },
  },
  multi_member_bands: { count: 8, of: 23 },
  founding: { candidates: 17, granted: 0 },
  client_events: { events: 5, bands: 3, over_free: 1, free_limit: 1 },
  public_gigs: { pages: 4, public: 3, new_7d: 2, views_24h: 41 },
  plans: { paying: 3, past_due: 1, trialing: 2, granted: 1, pro: 2, bandleader: 1, mrr_usd: 64.72 },
  users: { paying: 3, free: 83, pro: 2, bandleader: 1, in_paid_band: 9 },
  band_sizes: [{ name: 'The Hudson Line', members: 5 }, { name: 'Brooklyn Brass', members: 2 }, { name: 'Solo Act', members: 1 }],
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
    (s.limits as Record<string, unknown>).email_month = { used: null, limit: 50_000, level: 'unknown', since: '2026-11-27', renews: '2026-12-27', source: null };
    s.emails_24h = null;
    expect(w.detailLines(s).join('\n')).not.toMatch(/null|undefined|NaN/);
    expect(w.detailLines(s).join('\n')).toContain('Email del mese: – su 50.000, n/d');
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
      'Email del mese: 41.250 su 50.000, oltre 70% (dal 27 nov, rinnovo 27 dic)',
      'Email ultime 24 ore: 37 (nessun limite giornaliero)', 'Utenti 30 giorni (MAU): 7.200 su 10.000, oltre 70%',
    ]) {
      expect(text).toContain(bit);
    }
  });

  it('the detail of 12-08: platforms, paying and free, plans, bands and their people, clients, gig pages', async () => {
    const w = await load<IosHelpers>(iosSource, '__bwOwnerWidget');
    const text = w.detailLines(stats()).join('\n');
    for (const bit of [
      'PIATTAFORME', 'Persone: iOS 40 · Android 25 · solo web 15 · non noto 6',
      'Hanno aperto l\'app in 30 giorni: iOS 30 · Android 20 · web 9',
      'Ultima versione: iOS 1.0.24 (22) · Android 1.0.24 (14)',
      'PAGANTI E PIANI', 'Persone paganti: 3 (Pro 2, Bandleader 1) · free 83',
      'In una band con piano: 9', 'Band paganti: 3 (1 in ritardo) · in prova 2 · omaggio 1', 'MRR: $64,72',
      'BAND E MEMBRI', 'Con 2 o più persone: 8 su 23', 'Fondatrici (almeno un evento): 17 · con piano fondatore 0',
      '  The Hudson Line: 5', '  Brooklyn Brass: 2', '  Solo Act: 1',
      'CLIENTI (QUESTO MESE)', 'Eventi cliente: 5 in 3 band · band free oltre il limite (1): 1',
      'PAGINE GIG', 'Pagine: 4 (pubbliche 3, nuove in 7 giorni 2) · visite 24 ore: 41',
    ]) {
      expect(text).toContain(bit);
    }
  });

  it('before the app reports its opens the platforms are an estimate, and say so', async () => {
    const w = await load<IosHelpers>(iosSource, '__bwOwnerWidget');
    const s = stats();
    s.platforms = { exact: false, people: { ios: 1, android: 2, web: 3, unknown: 4 }, d30: null, versions: { ios: null, android: null } };
    const text = w.detailLines(s).join('\n');
    expect(text).toContain('Persone: iOS 1 · Android 2 · solo web 3 · non noto 4 (stima)');
    expect(text).not.toContain('Hanno aperto');
  });

  it('an answer from before 12-08 still reads, with no new section', async () => {
    const w = await load<IosHelpers>(iosSource, '__bwOwnerWidget');
    const s = stats();
    for (const k of ['platforms', 'multi_member_bands', 'founding', 'client_events', 'public_gigs', 'plans', 'users', 'band_sizes']) delete s[k];
    const text = w.detailLines(s).join('\n');
    expect(text).not.toMatch(/null|undefined|NaN|PIATTAFORME/);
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

  it('six labelled lines, in words, the totals and the phone apps among them', async () => {
    const a = await load<AndroidHelpers>(androidSource, '__bwOwnerAndroid');
    const text = a.widgetText(stats(), new Date(2026, 10, 29, 14, 32));
    expect(text.split('\n')).toEqual([
      'Oggi: 3 iscritti (+1 vs ieri) · 1 band',
      '7 giorni: 14 iscritti · 4 band',
      'Totale: 86 iscritti · 23 band',
      'Attivati: 5 su 14 nuovi · A rischio: 2',
      'iOS 40 · Android 25 · Paganti 3',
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
    s.limits = {
      level: 'ok',
      email_24h: { used: null, limit: null, level: 'unknown' },
      email_month: { used: 412, limit: 50_000, level: 'ok', since: '2026-11-27', renews: '2026-12-27', source: 'header' },
      mau_30d: { used: 18, limit: 10_000, level: 'ok' },
    };
    s.totals = { accounts: 1, accounts_in_band: 1, bands: 12, bands_active_7d: 9 };
    const text = a.widgetText(s, new Date(2026, 10, 29, 18, 12));
    expect(text.split('\n')).toEqual([
      'Oggi: 1 iscritto (+1 vs ieri) · 0 band',
      '7 giorni: 4 iscritti · 1 band',
      'Totale: 1 iscritto · 12 band',
      'Attivati: 1 su 4 nuovi · A rischio: 0',
      'iOS 40 · Android 25 · Paganti 3',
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
    // An answer from before v4 has no totals yet: a dash, not a crash.
    expect(text).toContain('Totale: – iscritti · – band');
    expect(text).toContain('⚪ Limiti n/d');
    expect(text).toContain('iOS – · Android – · Paganti –');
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

type Node = { kind: string; children: Node[]; text?: string; textColor?: { hex: string } | null };
// Just enough of Scriptable's API to run the drawing code: it catches a
// typo or an undefined value before the owner's phone does.
const fakes = () => {
    const widths: number[] = [];
    const paddings: number[][] = [];
    const drawnTexts: string[] = [];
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
      setFont() {}
      setTextColor() {}
      setTextAlignedLeft() {}
      setTextAlignedCenter() {}
      setTextAlignedRight() {}
      drawTextInRect(text: string) {
        if (typeof text !== 'string') throw new Error(`drawTextInRect(${String(text)})`);
        drawnTexts.push(text);
      }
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
      constructor(public hex: string, a?: number) {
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
    return { ListWidget, DrawContext, Path, Rect, Size, Point, Color, LinearGradient, Font, widths, paddings, drawnTexts };
};
const texts = (n: Node): string[] => [...(n.text !== undefined ? [n.text] : []), ...n.children.flatMap(texts)];
const textNodes = (n: Node): Node[] => [...(n.text !== undefined ? [n] : []), ...n.children.flatMap(textNodes)];
/** The colour of the number drawn right after a label. */
const colourAfter = (n: Node, label: string) => {
  const all = textNodes(n);
  return all[all.findIndex((t) => t.text === label) + 1]?.textColor?.hex;
};

type Built = Node & { sizes: number[] };
const drawn = async (fake: ReturnType<typeof fakes>) => {
  Object.assign(globalThis, fake);
  return load<IosHelpers & { buildWidget(s: Stats, f: string, stale: boolean): Built }>(iosSource, '__bwOwnerWidget');
};
const cleanup = () => {
  for (const k of Object.keys(fakes())) if (k !== 'drawnTexts') delete (globalThis as Record<string, unknown>)[k];
};
const live = (): Stats => {
  const s = stats();
  s.signups = { ...(s.signups as object), today: 1, yesterday_by_now: 0, d7: 4, d30: 17, series14: [0, 0, 1, 5, 1, 5, 1, 1, 0, 1, 1, 0, 0, 1] };
  s.bands = { ...(s.bands as object), today: 0, yesterday_by_now: 0, d7: 1, d30: 15 };
  s.activation_48h = { activated: 1, signups: 4 };
  s.at_risk = { count: 0, names: [] };
  s.limits = {
    level: 'ok',
    email_24h: { used: null, limit: null, level: 'unknown' },
    email_month: { used: 412, limit: 50_000, level: 'ok', since: '2026-11-27', renews: '2026-12-27', source: 'list' },
    mau_30d: { used: 18, limit: 10_000, level: 'ok' },
  };
  s.emails_24h = 3;
  s.totals = { accounts: 31, accounts_in_band: 24, bands: 12, bands_active_7d: 9 };
  s.active_users = { d7: 12, d30: 18 };
  s.returning = { active: 2, signups: 5, from: '2026-11-16', to: '2026-11-22' };
  s.app_errors_24h = { count: 0, prev_24h: 1, top_screen: null, top_version: null, platforms: {} };
  s.platforms = { exact: false, people: { ios: 12, android: 5, web: 10, unknown: 4 }, d30: null, versions: { ios: null, android: null } };
  s.multi_member_bands = { count: 4, of: 12, active_7d: 1 };
  s.founding = { candidates: 7, granted: 0 };
  s.plans = { paying: 0, past_due: 0, trialing: 0, granted: 0, pro: 0, bandleader: 0, mrr_usd: 0 };
  s.users = { paying: 0, free: 31, pro: 0, bandleader: 0, in_paid_band: 0 };
  s.band_sizes = [
    { name: 'The Hudson Line', members: 5, state: 'active' },
    { name: 'Brooklyn Brass', members: 3, state: 'quiet' },
    { name: 'Queens Quartet', members: 2, state: 'calm' },
    { name: 'Jersey Shore Trio', members: 2, state: 'new' },
    { name: 'Solo Act', members: 1, state: 'quiet' },
  ];
  return s;
};

describe('iPhone widget drawing v4 (a stand-in for Scriptable)', () => {
  for (const family of ['small', 'medium', 'large', 'tall']) {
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

  it('medium: today, the week and the total since the start, then activation and bands at risk in a line', async () => {
    try {
      const w = await drawn(fakes());
      const t = texts(w.buildWidget(live(), 'medium', false));
      for (const bit of [
        'Iscritti', '+1 vs ieri', 'Band', 'come ieri', 'Ultimi 7 giorni', '4 iscritti · 1 band', 'Totale', '31 iscritti · 12 band',
        'Attivati in 48 h: ', '1 su 4', ' · Band a rischio: ', '0', 'limiti ok',
      ]) {
        expect(t).toContain(bit);
      }
      // Everything else waits in the large size and in the detail.
      expect(t.join(' ')).not.toMatch(/beta|MAU|Live|Errori|Tornati/i);
    } finally {
      cleanup();
    }
  });

  it('large (direction A, 12-08): active bands big, the band funnel, the week against the one before', async () => {
    const fake = fakes();
    try {
      const w = await drawn(fake);
      const t = texts(w.buildWidget(live(), 'large', false));
      for (const bit of [
        'Band attive · 7 giorni', 'su 12', 'Persone attive', '12', 'su 31', 'IMBUTO DELLE BAND',
        'Nessuna band ferma', ' da 14 giorni', 'Iscritti 7 g ', '4', 'iOS 12 · Android 5',
      ]) {
        expect(t).toContain(bit);
      }
      // live(): 7 + 4 + 0 = this week 4 (last 7 days of the 14), the week before 13.
      expect(t).toContain('  ▼ 9 sulla precedente');
      // The funnel is one picture: its words are drawn, in order.
      expect(fake.drawnTexts).toEqual(['12', 'create', '7', 'con un evento', '4', 'con 2+ persone', '1', '2+ e attive 7 g', '0', 'paganti']);
      // No more grid of nine cards, no "today vs yesterday" on the big one.
      expect(t.join(' ')).not.toMatch(/vs ieri|Errori 24 h|Tornati|Live sett/);
    } finally {
      cleanup();
    }
  });

  it('large: quiet bands turn the chip orange, and say how many have 2+ people', async () => {
    const fake = fakes();
    try {
      const w = await drawn(fake);
      const s = live();
      s.at_risk = { count: 2, names: ['Brooklyn Brass', 'Solo Act'] };
      const t = textNodes(w.buildWidget(s, 'large', false));
      const strong = t.find((n) => n.text === '2 band ferme');
      expect(strong?.textColor?.hex).toBe(w.INK.warn);
      expect(t.map((n) => n.text)).toContain(' da 14 giorni, 1 con 2+ persone');
    } finally {
      cleanup();
    }
  });

  it('an answer from before v4 (no totals yet) still draws, with dashes', async () => {
    try {
      const w = await drawn(fakes());
      const old = live();
      for (const k of ['totals', 'active_users', 'returning', 'app_errors_24h']) delete old[k];
      for (const family of ['small', 'medium', 'large', 'tall']) {
        const t = texts(w.buildWidget(old, family, false)).join(' | ');
        expect(t).not.toMatch(/null|undefined|NaN/);
        if (family === 'medium') expect(t).toContain('– iscritti · – band');
      }
      expect(w.detailLines(old).join('\n')).not.toMatch(/null|undefined|NaN/);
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
      for (const f of ['small', 'medium']) expect(texts(w.buildWidget(rec, f, false))).toContain('★');
    } finally {
      cleanup();
    }
  });
});

// iOS 27 added an extra-large size (4 × 6, portrait). The script only knew
// small and large, so the owner's biggest widget drew the medium layout in a
// tall box, mostly empty (11-30).
describe('iPhone widget, extra-large size of iOS 27 (11-30)', () => {
  type Layout = { layoutFor(family: unknown, isPad: boolean, parameter?: unknown): string; share(used: unknown, limit: unknown): number; shortDay(day: unknown): string };
  const helpers = () => load<IosHelpers & Layout>(iosSource, '__bwOwnerWidget');

  it('each size gets its own drawing; the extra-large one of the iPhone is the tall one', async () => {
    const w = await helpers();
    expect(w.layoutFor('small', false)).toBe('small');
    expect(w.layoutFor('medium', false)).toBe('medium');
    expect(w.layoutFor('large', false)).toBe('large');
    expect(w.layoutFor('extraLarge', false)).toBe('tall');
    expect(w.layoutFor('extraLargePortrait', false)).toBe('tall');
    expect(w.layoutFor('extraLargePortrait', true)).toBe('tall');
    // The iPad's extra large is wide and as high as the large one.
    expect(w.layoutFor('extraLarge', true)).toBe('large');
    // In the app (no size) and on the lock screen: as before.
    expect(w.layoutFor(null, false)).toBe('medium');
    expect(w.layoutFor(undefined, true)).toBe('medium');
    expect(w.layoutFor('accessoryRectangular', false)).toBe('medium');
  });

  it("the widget's Parameter field can ask for a drawing by name, whatever iOS says", async () => {
    const w = await helpers();
    expect(w.layoutFor('medium', false, 'alto')).toBe('tall');
    expect(w.layoutFor(null, false, ' Alto ')).toBe('tall');
    expect(w.layoutFor('extraLarge', false, 'grande')).toBe('large');
    expect(w.layoutFor('large', false, 'medio')).toBe('medium');
    expect(w.layoutFor('large', false, 'piccolo')).toBe('small');
    expect(w.layoutFor('large', false, 'boh')).toBe('large');
    expect(w.layoutFor('large', false, '')).toBe('large');
  });

  it('on the home screen an extra-large widget draws the tall layout, not the medium one', async () => {
    const fake = fakes();
    const set: Node[] = [];
    const phone = {
      Script: { setWidget: (x: Node) => set.push(x), complete() {} },
      config: { runsInWidget: true, widgetFamily: 'extraLarge' },
      args: { widgetParameter: null },
      Device: { isPad: () => false },
      Keychain: { contains: () => true, get: () => 'https://example.test/functions/v1/owner-stats' },
      FileManager: { local: () => ({ documentsDirectory: () => '/d', joinPath: (a: string, b: string) => a + '/' + b, writeString() {}, fileExists: () => false, readString: () => '' }) },
      Request: class {
        headers = {};
        timeoutInterval = 0;
        response = { statusCode: 200 };
        async loadString() {
          return JSON.stringify(live());
        }
      },
    };
    try {
      Object.assign(globalThis, fake, phone);
      await new AsyncFunction(iosSource)();
      expect(set).toHaveLength(1);
      const t = texts(set[0]);
      // Only the tall drawing has the people's funnel and the limits as bars.
      expect(t).toContain('Posti beta');
      expect(t).toContain('IMBUTO DELLE PERSONE');
      expect(t).not.toContain('Attivati in 48 h: '); // the medium size's foot line
    } finally {
      cleanup();
      for (const k of Object.keys(phone)) delete (globalThis as Record<string, unknown>)[k];
    }
  });

  it('tall: the large one, then the people, the apps, the two weeks and two limits', async () => {
    const fake = fakes();
    try {
      const w = await drawn(fake);
      const built = w.buildWidget(live(), 'tall', false);
      const t = texts(built);
      for (const bit of [
        'Band attive · 7 giorni', 'su 12', 'Persone attive', 'IMBUTO DELLE BAND', 'IMBUTO DELLE PERSONE',
        'iOS 12', 'Android 5', 'web 10', '? 4', 'stima',
        'settimana prima 13', 'questa 4 · record 7 (27 nov)',
        'Posti beta', '138 su 300', 'Email del mese', '412 su 50.000', 'Nessuna band ferma',
      ]) {
        expect(t).toContain(bit);
      }
      expect(fake.drawnTexts.slice(10)).toEqual(['31', 'iscritte', '24', 'in una band', '0', 'paganti']);
      // MAU far from its limit: the beta seats take the bar.
      expect(t).not.toContain('Utenti 30 giorni');
      // Mark, dot, two funnels, the app bar, the 14 days, two limits, the chip's dot.
      const images = (n: Node): number => (n.kind === 'image' ? 1 : 0) + n.children.reduce((a, c) => a + images(c), 0);
      expect(images(built)).toBe(9);
    } finally {
      cleanup();
    }
  });

  it('tall: the 30-day users take the place of the beta seats past 70%, in their colour', async () => {
    try {
      const w = await drawn(fakes());
      const quiet = w.buildWidget(live(), 'tall', false);
      expect(colourAfter(quiet, 'Email del mese')).toBe(w.INK.text);
      expect(colourAfter(quiet, 'Posti beta')).toBe(w.INK.text);
      const busy = stats(); // MAU 7,200 of 10,000: over 70%
      (busy.limits as Record<string, unknown>).email_month = { used: 46_000, limit: 50_000, level: 'alert', since: '2026-11-27', renews: '2026-12-27', source: 'header' };
      const b = w.buildWidget(busy, 'tall', false);
      expect(colourAfter(b, 'Utenti 30 giorni')).toBe(w.levelHex('warn'));
      expect(colourAfter(b, 'Email del mese')).toBe(w.levelHex('alert'));
      expect(texts(b)).not.toContain('Posti beta');
    } finally {
      cleanup();
    }
  });

  it('the share of a bar stays between nothing and full; an unknown number is an empty bar', async () => {
    const w = await helpers();
    expect(w.share(0, 100)).toBe(0);
    expect(w.share(41, 100)).toBe(0.41);
    expect(w.share(120, 100)).toBe(1);
    expect(w.share(null, 100)).toBe(0);
    expect(w.share(5, 0)).toBe(0);
    expect(w.share(5, null)).toBe(0);
  });

  it('a day is written short, in Italian', async () => {
    const w = await helpers();
    expect(w.shortDay('2026-11-27')).toBe('27 nov');
    expect(w.shortDay('2026-01-05')).toBe('5 gen');
    expect(w.shortDay(null)).toBe('');
    expect(w.shortDay('boh')).toBe('');
  });
});

describe('Resend Pro: emails of the month on the phones (11-30)', () => {
  type Email = { num(n: unknown): string; emailMonthWords(em: unknown): string };
  const helpers = () => load<IosHelpers & Email>(iosSource, '__bwOwnerWidget');

  it('big numbers with Italian thousands', async () => {
    const w = await helpers();
    expect(w.num(50_000)).toBe('50.000');
    expect(w.num(1_234_567)).toBe('1.234.567');
    expect(w.num(412)).toBe('412');
    expect(w.num(0)).toBe('0');
    expect(w.num(null)).toBe('–');
  });

  it('"X su 50.000", "almeno" when the server stopped counting, the plan as fallback', async () => {
    const w = await helpers();
    expect(w.emailMonthWords({ used: 412, limit: 50_000, source: 'header' })).toBe('412 su 50.000');
    expect(w.emailMonthWords({ used: 2_000, limit: 50_000, source: 'list_capped' })).toBe('almeno 2.000 su 50.000');
    // An owner-stats deployed before this change has no email_month.
    expect(w.emailMonthWords(undefined)).toBe('– su 50.000');
  });

  it('no "24 h" limit left in the new script', async () => {
    const w = await helpers();
    const text = w.detailLines(stats()).join('\n');
    expect(text).not.toMatch(/Email 24 h:|su 100\b/);
  });
});

describe('phones that still run the script before v4.2 (#393) and get the new answer', () => {
  const answer = (): Stats => {
    // What owner-stats answers from now on (email_24h kept empty for them).
    const s = live();
    s.limits = { ...(s.limits as object), level: 'alert', email_month: { used: 46_000, limit: 50_000, level: 'alert', since: '2026-11-27', renews: '2026-12-27', source: 'header' } };
    return s;
  };

  it('the detail shows a dash for the 24 h emails, never the month under that label', async () => {
    const w = await load<IosHelpers>(legacyIosSource, '__bwOwnerWidget');
    const line = w.detailLines(answer()).find((l) => l.startsWith('Email 24 h'));
    expect(line).toBeDefined();
    expect(line).toMatch(/^Email 24 h: – su /);
    expect(line).not.toMatch(/46\.?000|50\.?000/);
    expect(line).toContain('n/d');
  });

  it('the extra-large drawing: a dash beside "Email 24 ore", the dot still red from the month', async () => {
    try {
      Object.assign(globalThis, fakes());
      const w = await load<IosHelpers & { buildWidget(s: Stats, f: string, stale: boolean): Built }>(legacyIosSource, '__bwOwnerWidget');
      const t = texts(w.buildWidget(answer(), 'tall', false));
      const i = t.indexOf('Email 24 ore');
      expect(i).toBeGreaterThan(-1);
      expect(t[i + 1]).toMatch(/^– su /);
      expect(t.join(' ')).not.toMatch(/46\.?000|50\.?000/);
      expect(t).toContain('limiti oltre 90%');
    } finally {
      cleanup();
    }
  });
});

describe('the 30-day users against Supabase Pro (11-30)', () => {
  // owner-stats now sends limit 10,000 (Pro egress ÷ ~23 MB per user); the
  // old free-plan 85 must never show again, on new or old phone scripts.
  const noLimit = (): Stats => {
    const s = live();
    s.limits = { ...(s.limits as object), mau_30d: { used: 18, level: 'ok' } };
    return s;
  };

  it('the script falls back to 10.000, not 85, when an answer has no limit', async () => {
    const w = await load<IosHelpers>(iosSource, '__bwOwnerWidget');
    const line = w.detailLines(noLimit()).find((l) => l.startsWith('Utenti 30 giorni'));
    expect(line).toBe('Utenti 30 giorni (MAU): 18 su 10.000, ok');
    try {
      Object.assign(globalThis, fakes());
      const d = await load<IosHelpers & { buildWidget(s: Stats, f: string, stale: boolean): Built }>(iosSource, '__bwOwnerWidget');
      // The 30-day users sit in the tall one's bar only past 70% (12-08), and in the tap page.
      expect(texts(d.buildWidget(noLimit(), 'large', false)).join(' ')).not.toMatch(/\b85\b/);
      const busy = noLimit();
      busy.limits = { ...(busy.limits as object), mau_30d: { used: 7_200, level: 'warn' } };
      expect(texts(d.buildWidget(busy, 'tall', false))).toContain('7.200 su 10.000');
      const page = (d as unknown as { detailPage(s: Stats, stale: boolean): string }).detailPage(noLimit(), false);
      expect(page).toContain('18 / 10.000');
    } finally {
      cleanup();
    }
  });

  it('a phone still on the v4.1 script shows the limit the function sends, never 85', async () => {
    const w = await load<IosHelpers>(legacyIosSource, '__bwOwnerWidget');
    const line = w.detailLines(live()).find((l) => l.startsWith('Utenti 30 giorni'));
    expect(line).toMatch(/^Utenti 30 giorni \(MAU\): 18 su 10\.?000, /);
    try {
      Object.assign(globalThis, fakes());
      const d = await load<IosHelpers & { buildWidget(s: Stats, f: string, stale: boolean): Built }>(legacyIosSource, '__bwOwnerWidget');
      for (const f of ['large', 'tall']) {
        const t = texts(d.buildWidget(live(), f, false)).join(' ');
        expect(t).toMatch(/10\.?000/);
        expect(t).not.toMatch(/\/85\b|su 85\b/);
      }
    } finally {
      cleanup();
    }
  });
});

describe("the owner's Mac helper (owner-stats.sh)", () => {
  // pbcopy reads its input in the caller's locale; without one (an agent's
  // shell has no LANG) it takes UTF-8 bytes as Mac Roman, and the widget
  // showed "BandWith ¬∑ oggi" for "BandWith · oggi" (11-30).
  it('every pbcopy / pbpaste in the repo scripts runs with a UTF-8 locale', async () => {
    const { readdirSync, readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const shells: string[] = [];
    const walk = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
        const p = join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.(sh|bash|zsh|command)$/.test(e.name)) shells.push(p);
      }
    };
    walk(join(process.cwd(), 'scripts'));
    let seen = 0;
    for (const file of shells) {
      readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
        if (/^\s*#/.test(line)) return;
        for (const m of line.matchAll(/\bpb(copy|paste)\b/g)) {
          seen++;
          expect(line.slice(0, m.index), `${file}:${i + 1}`).toMatch(/LC_ALL=en_US\.UTF-8 $/);
        }
      });
    }
    expect(seen).toBeGreaterThanOrEqual(5); // owner-stats.sh: token ×2, url, iOS, Android
  });

  it('copy-ios and copy-android hand the clipboard UTF-8, "·" as C2 B7', async () => {
    const { execFileSync } = await import('node:child_process');
    const { mkdtempSync, readFileSync, writeFileSync, chmodSync, rmSync } = await import('node:fs');
    const { join } = await import('node:path');
    const { tmpdir } = await import('node:os');
    const dir = mkdtempSync(join(tmpdir(), 'bw-pbcopy-'));
    try {
      // A stand-in pbcopy that records its locale and the bytes it got.
      const fake = join(dir, 'pbcopy');
      writeFileSync(fake, `#!/bin/sh\nprintf '%s' "$LC_ALL" > "${dir}/locale"\ncat > "${dir}/clip"\n`);
      chmodSync(fake, 0o755);
      const script = `${process.cwd()}/scripts/owner-widget/owner-stats.sh`;
      for (const [cmd, source] of [['copy-ios', 'bandwith-stats-ios.js'], ['copy-android', 'bandwith-stats-android.js']]) {
        execFileSync('bash', [script, cmd], { env: { PATH: `${dir}:/usr/bin:/bin`, HOME: dir }, stdio: 'pipe' });
        expect(readFileSync(join(dir, 'locale'), 'utf8')).toBe('en_US.UTF-8');
        const clip = readFileSync(join(dir, 'clip'));
        expect(clip.equals(readFileSync(`${process.cwd()}/scripts/owner-widget/${source}`))).toBe(true);
        expect(clip.includes(Buffer.from([0xc2, 0xb7]))).toBe(true);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("the partner's token: its own Keychain item and secret, the owner's untouched, never printed", async () => {
    const { execFileSync } = await import('node:child_process');
    const { mkdtempSync, readFileSync, writeFileSync, chmodSync, rmSync, existsSync } = await import('node:fs');
    const { join } = await import('node:path');
    const { tmpdir } = await import('node:os');
    const dir = mkdtempSync(join(tmpdir(), 'bw-partner-'));
    const SECRET = 'feedc0de'.repeat(6);
    const tool = (name: string, body: string) => {
      writeFileSync(join(dir, name), `#!/bin/sh\n${body}\n`);
      chmodSync(join(dir, name), 0o755);
    };
    try {
      // Stand-ins: a Keychain kept in files, openssl, the Supabase CLI and pbcopy that record what they got.
      tool('security', [
        'cmd="$1"; shift; echo "$cmd $*" >> "' + dir + '/security.log"',
        'svc=""; pw=""; show=""',
        'while [ $# -gt 0 ]; do case "$1" in -s) svc="$2"; shift;; -w) if [ $# -gt 1 ]; then pw="$2"; shift; else show=1; fi;; esac; shift; done',
        'kc="' + dir + '/kc-$svc"',
        'case "$cmd" in',
        '  find-generic-password) [ -f "$kc" ] || exit 44; [ -n "$show" ] && cat "$kc"; exit 0 ;;',
        '  add-generic-password) printf "%s" "$pw" > "$kc" ;;',
        '  delete-generic-password) rm -f "$kc" ;;',
        'esac',
      ].join('\n'));
      tool('openssl', `printf '%s\\n' '${SECRET}'`);
      tool('npx', 'echo "$*" >> "' + dir + '/npx.log"; f=""; while [ $# -gt 0 ]; do [ "$1" = "--env-file" ] && f="$2"; shift; done; [ -n "$f" ] && cat "$f" >> "' + dir + '/secrets.log"; exit 0');
      tool('pbcopy', `cat > "${dir}/clip"`);
      writeFileSync(join(dir, 'env'), 'VITE_SUPABASE_URL=https://abcdefghijklmnopqrst.supabase.co\n');
      writeFileSync(join(dir, 'kc-bandwith-owner-stats'), 'owner-token-stays');
      const script = `${process.cwd()}/scripts/owner-widget/owner-stats.sh`;
      const run = (cmd: string) =>
        execFileSync('bash', [script, cmd], { env: { PATH: `${dir}:/usr/bin:/bin`, HOME: dir, USER: 'owner', BW_ENV_FILE: join(dir, 'env') }, stdio: 'pipe' }).toString();

      const out = run('new-partner-token');
      expect(readFileSync(join(dir, 'kc-bandwith-owner-stats-partner'), 'utf8')).toBe(SECRET);
      expect(readFileSync(join(dir, 'secrets.log'), 'utf8')).toBe(`OWNER_STATS_PARTNER_TOKEN=${SECRET}\n`);
      expect(readFileSync(join(dir, 'clip'), 'utf8')).toBe(SECRET);
      expect(out).not.toContain(SECRET);
      expect(readFileSync(join(dir, 'kc-bandwith-owner-stats'), 'utf8')).toBe('owner-token-stays');

      writeFileSync(join(dir, 'clip'), '');
      expect(run('copy-partner-token')).not.toContain(SECRET);
      expect(readFileSync(join(dir, 'clip'), 'utf8')).toBe(SECRET);

      run('revoke-partner-token');
      expect(readFileSync(join(dir, 'npx.log'), 'utf8')).toMatch(/secrets unset OWNER_STATS_PARTNER_TOKEN --project-ref abcdefghijklmnopqrst --yes/);
      expect(readFileSync(join(dir, 'npx.log'), 'utf8')).toMatch(/secrets set --env-file \S+ --project-ref abcdefghijklmnopqrst --yes/);
      expect(existsSync(join(dir, 'kc-bandwith-owner-stats-partner'))).toBe(false);
      expect(readFileSync(join(dir, 'kc-bandwith-owner-stats'), 'utf8')).toBe('owner-token-stays');
      expect(readFileSync(join(dir, 'npx.log'), 'utf8')).not.toMatch(/OWNER_STATS_TOKEN\b/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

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

describe('v4 (11-30): totals, active users, who comes back and app errors, in the detail', () => {
  it('a section for each, with every number in words', async () => {
    const w = await load<IosHelpers>(iosSource, '__bwOwnerWidget');
    const text = w.detailLines(stats()).join('\n');
    for (const head of ['TOTALI', 'UTENTI ATTIVI', 'CHI TORNA', "ERRORI DELL'APP (24 ORE)"]) expect(text).toContain(head);
    for (const bit of [
      'Iscritti in totale: 86 (61 in almeno una band)',
      'Band in totale: 23 (9 attive negli ultimi 7 giorni)',
      'Ultimi 7 giorni: 31 · ultimi 30 giorni: 64',
      'Tornati: 4 su 11 iscritti della settimana scorsa',
      'Segnalati: 5 (nelle 24 ore prima: 2)',
      'Schermata con più errori: Stage (3)',
      'Versione con più errori: 1.0.18 (4)',
      'Per piattaforma: ios 3 · android 2',
    ]) {
      expect(text).toContain(bit);
    }
  });

  it('a day with no errors says so in one line', async () => {
    const w = await load<IosHelpers>(iosSource, '__bwOwnerWidget');
    const s = stats();
    s.app_errors_24h = { count: 0, prev_24h: 0, top_screen: null, top_version: null, platforms: {} };
    const text = w.detailLines(s).join('\n');
    expect(text).toContain('Segnalati: 0 (nelle 24 ore prima: 0)');
    expect(text).not.toContain('Schermata con più errori');
    expect(text).not.toContain('Per piattaforma');
  });
});

// A tap on the widget opens one page (12-08): what to read first, then
// three tabs. Band names are typed by people: they are escaped.
describe('the page behind a tap (12-08)', () => {
  type Page = {
    weekCompare(s: Stats): { cur: number; prev: number; diff: number } | null;
    weekDiffWords(w: unknown): string;
    bandFunnel(s: Stats): { n: number | null; label: string; share: number }[];
    peopleFunnel(s: Stats): { n: number | null; label: string; share: number }[];
    appSplit(s: Stats): { parts: { label: string; n: number }[]; known: boolean; exact: boolean };
    riskNote(s: Stats): { level: string; strong: string; rest: string };
    insights(s: Stats): { level: string; html: string }[];
    esc(v: unknown): string;
    detailPage(s: Stats, stale: boolean): string;
  };
  const helpers = () => load<Page>(iosSource, '__bwOwnerWidget');

  it('this week against the one before, from the 14 days', async () => {
    const w = await helpers();
    expect(w.weekCompare(stats())).toEqual({ cur: 26, prev: 8, diff: 18 });
    expect(w.weekDiffWords({ diff: 18 })).toBe('▲ 18 sulla precedente');
    expect(w.weekDiffWords({ diff: -2 })).toBe('▼ 2 sulla precedente');
    expect(w.weekDiffWords({ diff: 0 })).toBe('come la precedente');
    expect(w.weekCompare({})).toBe(null);
  });

  it('the band funnel: each step a share of all bands, a missing number a dash', async () => {
    const w = await helpers();
    const s = stats();
    (s.multi_member_bands as Record<string, unknown>).active_7d = 4;
    const f = w.bandFunnel(s);
    expect(f.map((r) => r.n)).toEqual([23, 17, 8, 4, 3]);
    expect(f[0].share).toBe(1);
    expect(f[4].share).toBeCloseTo(3 / 23);
    const old = w.bandFunnel({ totals: { bands: 10 } });
    expect(old.map((r) => r.n)).toEqual([10, null, null, null, null]);
    expect(old.every((r) => r.share >= 0 && r.share <= 1)).toBe(true);
  });

  it('the people funnel and the apps split', async () => {
    const w = await helpers();
    expect(w.peopleFunnel(stats()).map((r) => r.n)).toEqual([86, 61, 3]);
    const a = w.appSplit(stats());
    expect(a.parts.map((p) => p.label + ' ' + p.n)).toEqual(['iOS 40', 'Android 25', 'web 15', '? 6']);
    expect(a.exact).toBe(true);
    expect(w.appSplit({}).known).toBe(false);
  });

  it('the warning: quiet bands, and those with 2+ people among them', async () => {
    const w = await helpers();
    const s = stats();
    s.band_sizes = [
      { name: 'A', members: 4, state: 'quiet' },
      { name: 'B', members: 1, state: 'quiet' },
      { name: 'C', members: 3, state: 'active' },
    ];
    expect(w.riskNote(s)).toEqual({ level: 'warn', strong: '2 band ferme', rest: ' da 14 giorni, 1 con 2+ persone' });
    s.at_risk = { count: 0, names: [] };
    expect(w.riskNote(s).level).toBe('ok');
    expect(w.riskNote({}).level).toBe('unknown');
  });

  it('the page: insights first, three tabs, every band with its people and state, settings links', async () => {
    const w = await helpers();
    const s = stats();
    s.band_sizes = [
      { name: 'The Hudson Line', members: 5, state: 'active' },
      { name: 'Brooklyn Brass', members: 3, state: 'quiet' },
      { name: 'Solo Act', members: 1, state: 'quiet' },
    ];
    const html = w.detailPage(s, false);
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    for (const bit of [
      '>Oggi</button>', '>Band</button>', '>Soldi</button>',
      '1 band con 2+ persone è ferma', 'Brooklyn Brass', "5 errori dell'app",
      'The Hudson Line', 'attiva', 'ferma', '$64,72', 'bw://settings', 'bw://preview', 'bw://forget',
      'settimana prima · 8', 'questa · 26',
    ]) {
      expect(html).toContain(bit);
    }
    expect(html).not.toMatch(/null|undefined|NaN/);
    // People are never named: no e-mail, no account.
    expect(html).not.toMatch(/@/);
  });

  it('a band name cannot break the page', async () => {
    const w = await helpers();
    expect(w.esc('<img src=x onerror=alert(1)>')).toBe('&lt;img src=x onerror=alert(1)&gt;');
    const s = stats();
    s.band_sizes = [{ name: '<script>alert(1)</script>', members: 2, state: 'quiet' }];
    const html = w.detailPage(s, false);
    expect(html).not.toContain('<script>alert(1)');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('an empty or old answer still makes a page, with dashes', async () => {
    const w = await helpers();
    for (const s of [{}, { limits: {} }, live()]) {
      const html = w.detailPage(s, true);
      expect(html).not.toMatch(/null|undefined|NaN/);
      expect(html).toContain('offline');
    }
  });
});

// A tap on the widget opened the Scriptable app, not the page (12-08): with
// "When Interacting" left on "Open App" iOS only opens the host app. The
// widget now carries the link that runs the script itself, whatever the setting.
describe('a tap runs the script and opens the full page (12-08)', () => {
  it('every widget, the error one too, links to running this script', async () => {
    const fake = fakes();
    const run = 'scriptable:///run/BandWith';
    try {
      Object.assign(globalThis, fake, { URLScheme: { forRunningScript: () => run } });
      const w = await load<IosHelpers & { buildWidget(s: Stats, f: string, stale: boolean): Built; messageWidget(t: string): Built }>(iosSource, '__bwOwnerWidget');
      for (const family of ['small', 'medium', 'large', 'tall']) {
        expect((w.buildWidget(live(), family, false) as unknown as { url?: string }).url).toBe(run);
      }
      expect((w.messageWidget('Token sbagliato') as unknown as { url?: string }).url).toBe(run);
    } finally {
      cleanup();
      delete (globalThis as Record<string, unknown>).URLScheme;
    }
  });

  it('outside Scriptable (no URLScheme) the widget still draws', async () => {
    try {
      const w = await drawn(fakes());
      expect((w.buildWidget(live(), 'large', false) as unknown as { url?: string }).url).toBeUndefined();
    } finally {
      cleanup();
    }
  });
});
