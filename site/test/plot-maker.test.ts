/**
 * The free stage plot maker (/stage-plot-maker/): the bands to start from, the desk order (the same as the app's),
 * the plot inside a link (round trip, and whatever a stranger may put there), the plots kept in the browser, and the
 * one-page PDF. How it feels under a finger: looked at by hand and, for the page, site/test/guides.test.ts.
 */
import { readFileSync } from 'fs';
import { JSDOM } from 'jsdom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { englishPage } from '../tools/pages';
import { finalizePage } from '../tools/i18n';
import { initPlotMaker } from '../src/ui/plotMaker';
import { makerHtml } from '../src/ui/plotMaker/view';
import * as M from '../src/ui/plotMaker/model';
import { fileName, fit, sheetPage, widthOf, wrap, type Op } from '../src/ui/plotMaker/sheet';
import { picturePdf, wordsPdf, writable } from '../src/ui/plotMaker/pdf';
import { drop, keep, kept, open, ROOM, SHARED, SHELF, type Box } from '../src/ui/plotMaker/shelf';
import { makeTranslator } from '../src/i18n/translate';
import { SAME } from '../src/i18n/same';
import { it as IT } from '../src/i18n/dict/it';
import { es as ES } from '../src/i18n/dict/es';

const en: M.Say = (s) => s;
const rock = () => M.fromTemplate('rock4', en, false);
const list = (s: M.PlotSheet) => s.inputs.map((c) => `${c.source}/${c.mic}`);
const strip = (s: M.PlotSheet) => ({ ...s, items: s.items.map(({ id: _, ...i }) => i), inputs: s.inputs.map(({ id: _, itemId, ...c }) => ({ ...c, on: s.items.findIndex((i) => i.id === itemId) })) });

describe('the bands to start from', () => {
  it('a four-piece: its channels in desk order, a numbered wedge for each player', () => {
    const s = rock();
    expect(list(s)).toEqual(['Kick/Beta 52', 'Snare/SM57', 'OH L/C414', 'OH R/C414', 'Bass/DI', 'Guitar/SM57', 'Lead vox/Beta 58', 'Vox (Guitar)/SM58']);
    expect(M.mixes(s).map((i) => i.who)).toEqual(['Lead vox', 'Guitar', 'Bass', 'Drums']);
    expect(M.mixNumber(s, M.mixes(s)[2].id)).toBe(3);
  });
  it('every band fits its stage: nobody stands on somebody else, every mix has a name, one lead voice at most', () => {
    for (const t of M.TEMPLATES) for (const metric of [false, true]) {
      const s = M.fromTemplate(t.id, en, metric);
      expect(s.items, t.id).toHaveLength(t.put.length);
      const w = 520, h = (w * s.depth) / s.width, on = s.items.filter((i) => i.kind !== 'riser');
      for (const a of on) for (const b of on) if (a !== b) expect(Math.hypot((a.x - b.x) * w, (a.y - b.y) * h), `${t.id}: ${a.label || a.kind} and ${b.label || b.kind}`).toBeGreaterThan(29);
      for (const m of M.mixes(s)) expect(m.who, t.id).toBeTruthy();
      expect(s.items.filter((i) => i.lead).length, t.id).toBeLessThanOrEqual(1);
      expect([s.width, s.depth].every((v) => v >= M.SIZE.min && (!metric || v % 50 === 0)), t.id).toBe(true);
    }
  });
  it('a trio whose guitarist is the lead singer', () => {
    expect(list(M.fromTemplate('trio', en, false)).slice(4)).toEqual(['Bass/DI', 'Guitar/SM57', 'Lead vox/Beta 58', 'Vox (Bass)/SM58']);
  });
  it('another band keeps what you wrote about yours', () => {
    const s = M.fromTemplate('duo', en, false, { ...rock(), band: 'Velvet Static', notes: 'No smoke' });
    expect([s.band, s.notes, s.items.length]).toEqual(['Velvet Static', 'No smoke', 4]);
  });
});

describe('what you do to it', () => {
  it('a musician added goes to a free spot and their channels to their place at the desk', () => {
    const a = M.add(rock(), { key: 'keys' }, en)!, b = M.add(a.sheet, { key: 'trombone' }, en)!, c = M.add(b.sheet, { key: 'acoustic' }, en)!;
    expect(list(c.sheet).slice(4)).toEqual(['Bass/DI', 'Guitar/SM57', 'Acoustic guitar/DI', 'Keys L/DI', 'Keys R/DI', 'Trombone/SM57', 'Lead vox/Beta 58', 'Vox (Guitar)/SM58']);
    const spots = c.sheet.items.filter((i) => i.kind !== 'riser').map((i) => `${i.x},${i.y}`);
    expect(new Set(spots).size).toBe(spots.length);
  });
  it('taken off, a musician takes the channels along; the rest keeps your edits', () => {
    let s = rock();
    s = M.editChannel(s, s.inputs[4].id, { mic: 'Radial J48' });
    s = M.remove(s, s.items.find((i) => i.key === 'drums')!.id);
    expect(list(s)).toEqual(['Bass/Radial J48', 'Guitar/SM57', 'Lead vox/Beta 58', 'Vox (Guitar)/SM58']);
  });
  it('sings: the microphone comes and goes, the first voice is the lead, a new name goes on the microphone', () => {
    let s = M.emptySheet();
    s = M.add(s, { key: 'guitar' }, en)!.sheet;
    const id = s.items[0].id;
    s = M.setSings(s, id, true, en);
    expect([list(s), s.items[0].lead]).toEqual([['Guitar/SM57', 'Lead vox/Beta 58'], true]);
    expect(list(M.setSings(s, id, false, en))).toEqual(['Guitar/SM57']);
    const r = M.rename(rock(), rock().items[0].id, 'x', en); // an id from another plot changes nothing
    expect(strip(r)).toEqual(strip(rock()));
    const q = rock(), g = q.items.find((i) => i.key === 'guitar')!;
    expect(list(M.rename(q, g.id, 'Nico', en)).at(-1)).toBe('Vox (Nico)/SM58');
  });
  it('"Other musician" has no channel and takes its letters from the name', () => {
    const a = M.add(M.emptySheet(), { key: '' }, en)!;
    expect(a.sheet.inputs).toEqual([]);
    expect(M.codeOf(a.sheet.items[0])).toBe('+');
    expect(M.codeOf(M.rename(a.sheet, a.id, 'Élodie', en).items[0])).toBe('ÉL');
  });
  it('stops at 40 on stage and 48 channels', () => {
    let s = M.emptySheet();
    for (let i = 0; i < 60; i++) s = M.add(s, { key: 'drums' }, en)?.sheet ?? s;
    expect([s.items.length, s.inputs.length]).toEqual([M.MAX.items, M.MAX.inputs]);
    expect(M.addChannel(s)).toBe(s);
  });
  it('feet in English, half meters elsewhere', () => {
    expect(M.lengthOf(M.cmOf(24, false), false)).toBe(24);
    expect(M.lengthOf(M.cmOf(7.5, true), true)).toBe(7.5);
    expect(M.stageOf(24, 16, true)).toEqual({ width: 750, depth: 500 });
    expect([M.cmOf(0, false), M.cmOf(9999, true)]).toEqual([M.SIZE.min, M.SIZE.max]);
  });
});

describe('the plot in a link', () => {
  const code = (v: unknown) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(v)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  it('comes back as it was, accents and all', () => {
    let s: M.PlotSheet = { ...M.fromTemplate('party', en, true), band: 'Città & “Señal” 夜 🎺', event: 'Sat', contact: 'Leo · (555) 010-0142', notes: 'One\nTwo' };
    s = M.turn(M.setMix(M.addChannel(s), M.mixes(s)[0].id, { who: 'Sara', wants: 'More vox' }), M.mixes(s)[1].id);
    const back = M.fromHash(new URL(M.linkOf('https://bandwith.fun/stage-plot-maker/?utm_source=x#top', s)).hash)!;
    expect(strip(back)).toEqual(strip(s));
    expect(M.linkOf('https://bandwith.fun/it/stage-plot-maker/?a=1#b', s)).toMatch(/^https:\/\/bandwith\.fun\/it\/stage-plot-maker\/#plot=[\w-]+$/);
  });
  it('the biggest plot still opens, and a usual one is a short link', () => {
    let s = rock();
    expect(M.encode(s).length).toBeLessThan(1500);
    while (s.items.length < 40) s = M.add(s, { kind: 'wedge' }, en)!.sheet;
    while (s.inputs.length < 48) s = M.addChannel(s);
    s = { ...s, notes: '夜'.repeat(300), items: s.items.map((i) => ({ ...i, label: '夜'.repeat(40), who: '夜'.repeat(40), wants: '夜'.repeat(60) })), inputs: s.inputs.map((c) => ({ ...c, source: '夜'.repeat(40), mic: '夜'.repeat(40) })) };
    expect(M.decode(M.encode(s))?.inputs).toHaveLength(48);
  });
  it('anything that is no plot opens nothing', () => {
    for (const bad of ['', '#', '#plot=', '#plot=%3Cscript%3E', '#plot=!!!!', '#plot=AAAA', `#plot=${'A'.repeat(M.MAX.code + 1)}`, `#plot=${code({})}`, `#plot=${code([1])}`, `#plot=${code([2, '', '', '', '', 1, 1, [], []])}`, `#plot=${code(null)}`, null, 7]) expect(M.fromHash(bad), String(bad).slice(0, 30)).toBeNull();
  });
  it('a hostile one is cut to size: counts, lengths, numbers, kinds, hidden characters', () => {
    const s = M.decode(code([1, 'a'.repeat(9999), { x: 1 }, 'b\u202e\u0000c\nd', 'n\n'.repeat(50), 1e99, -5,
      [...Array(200).fill([0, '__proto__', '<img src=x onerror=alert(1)>', NaN, 1e9, 77.5, 255]), 'x'], [...Array(200).fill([1, null, -3, 'z'])]]))!;
    expect([s.band.length, s.event, s.contact]).toEqual([M.MAX.line, '', 'bc d']);
    expect(s.notes.split('\n').length).toBeLessThanOrEqual(M.MAX.noteLines);
    expect([s.width, s.depth, s.items.length, s.inputs.length]).toEqual([M.SIZE.max, M.SIZE.min, M.MAX.items, M.MAX.inputs]);
    expect(s.items[0]).toMatchObject({ kind: 'player', key: '', x: 0.5, y: 0.97, rot: 7 });
    expect(s.inputs[0]).toMatchObject({ source: '', mic: '', itemId: '', group: 9 });
    expect(M.decode(code([1, '', '', '', '', 700, 500, [[99, '', '', 1, 1], [1.5], 'q', null], []]))!.items).toEqual([]);
  });
});

describe('the plots kept in this browser', () => {
  const box = (start: Record<string, string> = {}, broken = false): Box & { m: Record<string, string> } => ({ m: start, get(k) { return this.m[k] ?? null; }, set(k, v) { if (broken) return false; this.m[k] = v; return true; } });
  it('keeps several, the newest first, and opens the one you ask for', () => {
    const b = box(), one = M.encode({ ...rock(), band: 'One' }), two = M.encode({ ...rock(), band: 'Two' });
    keep(b, 'a', one, 1); keep(b, 'b', two, 2); keep(b, 'a', one, 3);
    expect(kept(b).map((k) => k.id)).toEqual(['a', 'b']);
    expect(open(b, 'b')?.band).toBe('Two');
    drop(b, 'a');
    expect(kept(b).map((k) => k.id)).toEqual(['b']);
  });
  it('a full shelf throws nothing away, and says so', () => {
    const b = box(), c = M.encode(rock());
    for (let i = 0; i < ROOM; i++) expect(keep(b, `p${i}`, c, i)).toBe('ok');
    const before = b.m[SHELF];
    expect(keep(b, 'new', c, 99)).toBe('full');
    expect(b.m[SHELF]).toBe(before);
    expect(keep(b, 'p3', c, 100)).toBe('ok');
    expect(keep(box({}, true), 'a', c, 1)).toBe('blocked');
  });
  it('what isn’t a shelf is an empty one', () => {
    for (const bad of ['', '{}', 'null', '[1,{"id":"x"},{"id":"<b>","at":1,"code":"AA"}]', 'nope']) expect(kept(box({ [SHELF]: bad }))).toEqual([]);
  });
});

describe('the sheet and its PDF', () => {
  const latin = (b: Uint8Array) => Array.from(b, (x) => String.fromCharCode(x)).join('');
  const us = { metric: false, locale: 'en-US' }, eu = { metric: true, locale: 'it-IT' };
  const right = (o: Op) => (o.k === 'text' ? o.x + widthOf(o.s, o.size, o.bold) : o.k === 'rect' ? o.x + o.w : o.k === 'dot' ? o.x + o.r : Math.max(...o.at.map((p) => p[0])));
  const bottom = (o: Op) => (o.k === 'text' ? o.y : o.k === 'rect' ? o.y + o.h : o.k === 'dot' ? o.y + o.r : Math.max(...o.at.map((p) => p[1])));

  it('Letter with feet, A4 with meters, everything the reader needs written on it', () => {
    const s = { ...rock(), band: 'Velvet Static', event: 'Sat, Jan 16', contact: 'Leo (555) 010-0142', notes: 'Bass on the left.' };
    const p = sheetPage(s, en, us), words = p.ops.flatMap((o) => (o.k === 'text' ? [o.s] : []));
    expect([p.w, p.h]).toEqual([612, 792]);
    for (const w of ['Velvet Static', 'Stage plot · Sat, Jan 16', 'Leo (555) 010-0142', 'Audience', '24 × 16 ft', 'Input list', 'Kick', 'Beta 52', 'Monitor mixes', 'Notes', 'Bass on the left.']) expect(words).toContain(w);
    const it = sheetPage(M.fromTemplate('rock4', en, true), (x) => (x === 'ft' ? 'm' : x), eu);
    expect([it.w, it.h]).toEqual([595, 842]);
    expect(it.ops.some((o) => o.k === 'text' && o.s === '7,5 × 5 m')).toBe(true);
  });
  it('one page, whatever is on it: nothing past the edges, the lists never on the stage', () => {
    let full = M.fromTemplate('party', en, false);
    while (full.items.length < 40) full = M.add(full, { kind: full.items.length % 2 ? 'iem' : 'wedge' }, en)!.sheet;
    while (full.inputs.length < 48) full = M.addChannel(full);
    full = { ...full, band: 'W'.repeat(60), event: 'W'.repeat(60), contact: 'W'.repeat(60), notes: M.cleanNotes(`${'W'.repeat(120)}\n${'word '.repeat(60)}`), inputs: full.inputs.map((c) => ({ ...c, source: 'W'.repeat(40), mic: 'W'.repeat(40) })), items: full.items.map((i) => ({ ...i, x: Math.min(0.9, Math.max(0.1, i.x)), wants: 'W'.repeat(60) })) };
    for (const s of [full, { ...full, width: 3000, depth: 200 }, { ...full, width: 200, depth: 3000 }, M.emptySheet(), rock()]) for (const o of [us, eu]) {
      const p = sheetPage(s, en, o), stage = p.ops.find((x) => x.k === 'rect')! as Extract<Op, { k: 'rect' }>;
      if (s.depth <= s.width) for (const op of p.ops) { expect(right(op), JSON.stringify(op)).toBeLessThanOrEqual(p.w - 8); }
      for (const op of p.ops) expect(bottom(op), JSON.stringify(op)).toBeLessThanOrEqual(p.h - 20);
      const head = p.ops.find((x) => x.k === 'text' && x.s === 'Input list');
      if (head) expect((head as { y: number }).y).toBeGreaterThan(stage.y + stage.h + 15);
    }
  });
  it('long names get smaller, then an ellipsis; notes break between words', () => {
    expect(fit('Kick', 10, 100)).toEqual({ s: 'Kick', size: 10 });
    const f = fit('A very long name for a very small place', 10, 60);
    expect(f.s).toMatch(/…$/);
    expect(widthOf(f.s, f.size)).toBeLessThanOrEqual(60);
    expect(wrap('one two three', 10, 40)).toEqual(['one two', 'three']);
  });
  it('a valid file: header, a cross-reference that points at each object, and the title', () => {
    const f = latin(wordsPdf(sheetPage({ ...rock(), band: 'Leo (& the \\ Señal)' }, en, us)));
    expect(f.startsWith('%PDF-1.4\n')).toBe(true);
    expect(f.trimEnd().endsWith('%%EOF')).toBe(true);
    const xref = Number(/startxref\n(\d+)/.exec(f)![1]);
    expect(f.slice(xref, xref + 4)).toBe('xref');
    const at = [...f.slice(xref).matchAll(/^(\d{10}) 00000 n /gm)].map((m) => Number(m[1]));
    expect(at).toHaveLength(7);
    at.forEach((a, i) => expect(f.slice(a, a + 7)).toBe(`${i + 1} 0 obj`));
    const [, len, body] = /\/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/.exec(f)!;
    expect(body.length).toBe(Number(len));
    expect(body).toContain('(Leo \\(& the \\\\ Se\xf1al\\)) Tj');
    expect(f).toContain('/MediaBox [0 0 612 792]');
    expect(f).not.toMatch(/bandwith/i); // nobody's name but the band's
  });
  it('a name Helvetica can’t write sends the sheet in as a picture, never as question marks', () => {
    expect(writable(sheetPage({ ...rock(), band: 'Città Señal “Één” – €5' }, en, us))).toBe(true);
    for (const band of ['Łódź', 'Кино', '夜', 'Horns 🎺']) expect(writable(sheetPage({ ...rock(), band }, en, us)), band).toBe(false);
    const f = latin(picturePdf(sheetPage(rock(), en, us), new Uint8Array([255, 216, 255, 0, 40, 41]), 10, 20));
    expect(f).toContain('/Filter /DCTDecode /Length 6 >>\nstream\n\xff\xd8\xff\x00()\nendstream');
  });
  it('the file is named after the band', () => {
    expect([fileName({ ...rock(), band: 'Città & Co. / ../x' }), fileName(rock()), fileName({ ...rock(), band: '夜' }), fileName({ ...rock(), band: 'Łódź' })]).toEqual(['stage-plot-citta-co-x', 'stage-plot', 'stage-plot', 'stage-plot-lodz']);
  });
});

describe('in Italian and in Spanish', () => {
  const words = [...M.MUSICIANS.map((m) => m[1]), ...M.GEAR.map((g) => g[1]), ...M.TEMPLATES.map((t) => t.name), 'Lead vox', 'Vox', 'Stage plot', 'Contact', 'Audience', 'ft', 'Input list', 'Ch', 'Source', 'Mic / DI', 'Monitor mixes', 'Notes'];
  for (const [lang, dict] of [['it', IT], ['es', ES]] as const) {
    const t = makeTranslator(lang, dict, SAME);
    it(`${lang}: every name on the stage and on the sheet`, () => {
      const seen = new Set<string>();
      const say: M.Say = (s) => { const v = t.text(s); if (v == null && !t.skip(s)) seen.add(s); return v ?? s; };
      for (const x of M.TEMPLATES) sheetPage({ ...M.fromTemplate(x.id, say, true), notes: 'x', contact: 'x' }, say, eu);
      for (const [key] of M.MUSICIANS) M.add(M.emptySheet(true), { key }, say);
      M.add(M.emptySheet(true), { kind: 'di' }, say);
      expect([...seen, ...words.filter((w) => !t.skip(w) && t.text(w) == null)]).toEqual([]);
    });
  }
  const eu = { metric: true, locale: 'it-IT' };
  it('every sentence the maker says', () => {
    const said = ['index.ts', 'view.ts', 'sheet.ts'].flatMap((f) => [...readFileSync(`site/src/ui/plotMaker/${f}`, 'utf8').matchAll(/\b(?:t|say)\(([^\n]*)/g)].flatMap((m) => [...m[1].matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((x) => x[1]).filter((x) => /^[A-Z].*[a-z]/.test(x))));
    expect(said.length).toBeGreaterThan(60);
    for (const [lang, dict] of [['it', IT], ['es', ES]] as const) {
      const t = makeTranslator(lang, dict, SAME);
      expect([...new Set(said)].filter((x) => !t.skip(x) && t.text(x) == null), lang).toEqual([]);
      expect(t.text('Bass is on stage'), lang).not.toMatch(/Bass\b|stage/);
    }
  });
});

describe('in the page', () => {
  const link = (s: M.PlotSheet) => new URL(M.linkOf('https://bandwith.fun/stage-plot-maker/', s)).hash;
  const start = () => {
    document.body.innerHTML = makerHtml(rock(), en);
    const root = document.querySelector<HTMLElement>('[data-pm]')!;
    initPlotMaker(root);
    const $ = (q: string) => root.querySelector<HTMLElement>(q)!;
    return { root, $, click: (q: string) => $(q).click(), type: (q: string, v: string) => { const f = $(q) as HTMLInputElement; f.value = v; f.dispatchEvent(new Event('input', { bubbles: true })); }, names: () => [...root.querySelectorAll('.pmk small')].map((x) => x.textContent) };
  };
  const bands = () => kept({ get: (k) => localStorage.getItem(k), set: () => false }).map((k) => M.decode(k.code)!.band);
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear(); sessionStorage.clear();
    globalThis.CSS ??= {} as typeof CSS;
    CSS.escape ??= (x: string) => x;
    delete (window as { __bwPlot?: string }).__bwPlot;
  });

  it('opens with a four-piece and keeps nothing until you change something', () => {
    const p = start();
    vi.runAllTimers();
    expect(p.names()).toEqual(['Riser', 'Drums', 'Bass', 'Guitar', 'Lead vox']);
    expect(localStorage.getItem(SHELF)).toBeNull();
    p.type('[data-f=band]', 'Velvet Static');
    vi.runAllTimers();
    expect(bands()).toEqual(['Velvet Static']);
  });
  it('add, take off, undo', () => {
    const p = start(), rows = () => p.root.querySelectorAll('[data-inputs] li').length;
    p.click('[data-add=keys]');
    expect(rows()).toBe(10);
    p.click('[data-off]');
    expect(rows()).toBe(8);
    p.click('[data-undo]');
    expect([rows(), p.names().includes('Keys')]).toEqual([10, true]);
    p.click('[data-t=jazz]'); p.click('[data-undo]');
    expect(rows()).toBe(10);
  });
  it('typing a name goes back in one Undo', () => {
    const p = start();
    for (const v of ['V', 'Ve', 'Vel']) p.type('[data-f=band]', v);
    p.click('[data-undo]');
    expect((p.$('[data-f=band]') as HTMLInputElement).value).toBe('');
  });
  it('somebody’s link never touches your own plots: looking keeps nothing, a change makes a new one, and yours is a tap away', () => {
    start().type('[data-f=band]', 'Mine');
    vi.runAllTimers();
    const before = localStorage.getItem(SHELF);
    (window as { __bwPlot?: string }).__bwPlot = link({ ...rock(), band: 'Theirs <img src=x onerror=alert(1)>', items: rock().items.map((i) => ({ ...i, label: '<img src=x onerror=alert(1)>' })) });
    let p = start();
    vi.runAllTimers();
    expect((p.$('[data-f=band]') as HTMLInputElement).value).toMatch(/^Theirs/);
    expect([p.$('[data-shared]').hidden, p.root.querySelector('img'), localStorage.getItem(SHELF)]).toEqual([false, null, before]);
    // The page loaded again, or in another language: still their plot.
    p = start();
    expect((p.$('[data-f=band]') as HTMLInputElement).value).toMatch(/^Theirs/);
    p.type('[data-f=band]', 'Theirs, changed');
    vi.runAllTimers();
    expect(bands().sort()).toEqual(['Mine', 'Theirs, changed']);
    expect([p.$('[data-shared]').hidden, sessionStorage.getItem(SHARED)]).toEqual([true, '']);
    (window as { __bwPlot?: string }).__bwPlot = link({ ...rock(), band: 'Another' });
    p = start();
    p.click('[data-back]');
    expect((p.$('[data-f=band]') as HTMLInputElement).value).toBe('Theirs, changed');
  });
  it('a broken link says so and opens your plot', () => {
    (window as { __bwPlot?: string }).__bwPlot = '#plot=nonsense';
    const p = start();
    expect(p.$('[data-say]').textContent).toMatch(/doesn’t hold a plot/);
    expect(p.names()).toContain('Drums');
  });
  it('deleting asks twice, and only then', () => {
    const p = start();
    p.type('[data-f=band]', 'Mine');
    vi.runAllTimers();
    p.click('[data-drop]');
    expect(bands()).toEqual(['Mine']);
    p.click('[data-drop]');
    vi.runAllTimers();
    expect(bands()).toEqual([]);
  });
  it('the plot leaves the address before analytics can read it, in every language', () => {
    for (const lang of ['en', 'it', 'es'] as const) {
      const html = finalizePage(englishPage('stage-plot-maker/index.html'), 'stage-plot-maker/index.html', lang);
      const take = html.indexOf('data-plot-link');
      expect(take, lang).toBeGreaterThan(0);
      expect(take, lang).toBeLessThan(html.indexOf('googletagmanager'));
      const dom = new JSDOM('<!doctype html><title>x</title>', { url: `https://bandwith.fun/stage-plot-maker/?utm_source=a${link(rock())}`, runScripts: 'outside-only' });
      dom.window.eval(/<script data-plot-link[^>]*>([\s\S]*?)<\/script>/.exec(html)![1]);
      expect(dom.window.location.href, lang).toBe('https://bandwith.fun/stage-plot-maker/?utm_source=a');
      expect(M.fromHash((dom.window as unknown as { __bwPlot: string }).__bwPlot), lang).not.toBeNull();
    }
  });
});
