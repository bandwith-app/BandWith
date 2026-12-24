/**
 * The free setlist maker (/setlist-maker/): reading a pasted list without losing or inventing anything, the times,
 * moving songs with Undo, the list inside a link (round trip, and whatever a stranger may put there), the sheets
 * (every title whole, one page a set), the text and the table to paste elsewhere.
 */
import { readFileSync } from 'fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { it as IT } from '../src/i18n/dict/it';
import { es as ES } from '../src/i18n/dict/es';
import { SAME } from '../src/i18n/same';
import { makeTranslator } from '../src/i18n/translate';
import { POOL } from '../src/content/guides/setlistSongs';
import { englishPage } from '../tools/pages';
import { running } from '../src/content/guides/math';
import * as M from '../src/ui/setlistMaker/model';
import { heard, parseLine, parseList } from '../src/ui/setlistMaker/paste';
import { bandPages, blankPage, fileName, stagePages, tableOf, textOf } from '../src/ui/setlistMaker/sheet';
import { makerHtml, setsHtml, tabsHtml, totalHtml } from '../src/ui/setlistMaker/view';
import { initSetlistMaker } from '../src/ui/setlistMaker';
import { setlists, SHARED, SHELF } from '../src/ui/setlistMaker/shelf';
import { initInAppBar } from '../src/ui/inAppBar';
import { inAppBar } from '../src/content/render';
import { finalizePage } from '../tools/i18n';
import { bookPdf, writable } from '../src/ui/maker/pdf';
import { widthOf, type Op, type Page } from '../src/ui/maker/paper';

const en: M.Say = (s) => s;
const first = () => M.fromTemplate('original', en);
const songs = (s: M.Show) => s.sets.flatMap((x) => x.rows).filter(M.isSong);
const titles = (s: M.Show, n = 0) => s.sets[n].rows.map((r) => (M.isSong(r) ? r.title : '*'));
const strip = (s: M.Show) => ({ ...s, sets: s.sets.map(({ id: _, ...x }) => ({ ...x, rows: x.rows.map(({ id: _r, ...r }) => r) })) });
const empty = (...names: string[]) => { let s = M.fromTemplate('blank', en); for (const n of names) s = M.addSong(s, s.sets[0].id, { title: n }).show; return s; };

describe('one line of a pasted list', () => {
  const read = (line: string) => { const r = parseLine(line); return [r.title, r.len, r.key, r.bpm, r.note]; };
  it('a title alone stays as it is, whatever it looks like', () => {
    for (const t of ['Harbor Lights', '25 Miles to Montauk', '4:44', '22', 'Vitamin C', 'Here I Am', 'Plan B', 'Minuet in G', 'Nocturne in Eb', 'Song - Band', 'Room 101', 'Before 10.30', '120', 'E', 'Am', 'Città (Live)', 'What? (No!)', 'Do Re Mi', 'Paper, Ink', 'Bpm'])
      expect(read(t), t).toEqual([t, null, '', null, '']);
  });
  it('a length at the end, the ways people write it', () => {
    for (const [line, len] of [['Harbor Lights 3:45', 225], ['Harbor Lights - 3:45', 225], ['Harbor Lights (3:45)', 225], ['Harbor Lights [03:45]', 225], ['Harbor Lights, 3:45', 225], ['Harbor Lights 3’45”', 225], ["Harbor Lights 3'45\"", 225], ['Harbor Lights 3m45s', 225], ['Harbor Lights – 12:05', 725]] as const)
      expect(read(line), line).toEqual(['Harbor Lights', len, '', null, '']);
  });
  it('what isn’t clearly a length stays in the title: nothing is guessed and nothing is lost', () => {
    for (const t of ['Harbor Lights 3.45', 'Harbor Lights 345', 'Harbor Lights 4', 'Harbor Lights 3:75', 'Harbor Lights 0:00', 'Harbor Lights 1:75:00', 'Harbor Lights 24:00:00']) expect(read(t), t).toEqual([t, null, '', null, '']);
    expect(read('Midnight 12:00 3:45')).toEqual(['Midnight 12:00', 225, '', null, '']);
  });
  it('a tempo when it says BPM, a key when it stands on its own', () => {
    expect(read('Harbor Lights 120 BPM')).toEqual(['Harbor Lights', null, '', 120, '']);
    expect(read('Harbor Lights 120')).toEqual(['Harbor Lights 120', null, '', null, '']);
    expect(read('Harbor Lights 900 bpm')).toEqual(['Harbor Lights 900 bpm', null, '', null, '']);
    expect(read('Harbor Lights (Am) 112bpm 3:45')).toEqual(['Harbor Lights', 225, 'Am', 112, '']);
    expect(read('Harbor Lights - F#m - 3:45')).toEqual(['Harbor Lights', 225, 'F#m', null, '']);
    expect(read('Harbor Lights Bb 3:45')).toEqual(['Harbor Lights', 225, 'Bb', null, '']);
    expect(read('Harbor Lights, G, 3:45')).toEqual(['Harbor Lights', 225, 'G', null, '']);
    expect(read('Harbor Lights (G, 98 BPM, 4:10)')).toEqual(['Harbor Lights', 250, 'G', 98, '']);
    expect(read('Luci del porto (Sol) 3:45')).toEqual(['Luci del porto', 225, 'Sol', null, '']);
    // A letter after a space, before a length: it may be the title's last word.
    expect(read('Vitamin C 3:45')).toEqual(['Vitamin C', 225, '', null, '']);
    expect(read('Here I Am 3:45')).toEqual(['Here I Am', 225, '', null, '']);
  });
  it('cells (tab, · or |): what isn’t a length, a key or a tempo goes to the note', () => {
    expect(read('Harbor Lights\tG\t112 BPM\t3:45\tcapo 2')).toEqual(['Harbor Lights', 225, 'G', 112, 'capo 2']);
    expect(read('Harbor Lights · Maya starts · 3:45 · 112')).toEqual(['Harbor Lights', 225, '', null, 'Maya starts · 112']);
    expect(read('Harbor Lights | 3:45 | 4:10')).toEqual(['Harbor Lights', 225, '', null, '4:10']);
  });
});

describe('a pasted list', () => {
  const said = (text: string) => parseList(text).map((x) => ('title' in x ? x.title : 'set' in x ? `[${x.set}]` : 'rest' in x ? `{${x.rest}}` : 'encore' in x ? '*' : `!${x.left}`));
  it('one song a line; numbers and bullets go only when they count', () => {
    expect(said('1. One\n2. Two\r\n\n  3) Three\n')).toEqual(['One', 'Two', 'Three']);
    expect(said('- One\n• Two\n* Three')).toEqual(['One', 'Two', 'Three']);
    expect(said('99. Bottles\n22. Hours')).toEqual(['99. Bottles', '22. Hours']);
    expect(said('1. One\n7. Seven')).toEqual(['One', '7. Seven']);
    expect(said('50 Miles\n1999')).toEqual(['50 Miles', '1999']);
  });
  it('Set 2, Encore and Break, 15 min are not songs', () => {
    expect(said('Set 1:\n1. One\nBreak, 15 min\nSET 2 (44:10)\n1. Two\nEncore\n2. Three\nSet 3: Late\nBis')).toEqual(['[]', 'One', '{15}', '[]', 'Two', '*', 'Three', '[Late]', '*']);
    expect(said('Encore une fois\nSet Fire 2\nBreak')).toEqual(['Encore une fois', 'Set Fire 2', 'Break']);
  });
  it('columns with their names on top, in any of the three languages', () => {
    const rows = parseList('#\tBrano\tTonalità\tBPM\tDurata\tNote\n1\tLuci\tSol\t112\t3:45\tcapo 2\n2\t22\t\t\t\t\n3\tTreno\tx\tveloce\t4 min\t');
    expect(rows).toMatchObject([
      { title: 'Luci', len: 225, key: 'Sol', bpm: 112, note: 'capo 2' }, { title: '22', len: null, key: '', bpm: null, note: '' }, { title: 'Treno', len: null, key: 'x', bpm: null, note: 'veloce · 4 min' },
    ]);
  });
  it('no line is ever dropped: every word that went in comes out somewhere', () => {
    const lines = ['1. Ça plane', '«Señal» 3:45', '???', 'a', '- ', '12', 'Set', '\tindented', 'x\t\t\ty', '(3:45)', '3:45 - 4:10', '夜 🎺 2:59', 'W'.repeat(300), `T · ${'n'.repeat(200)}`];
    const out = JSON.stringify(parseList(lines.join('\n')));
    expect(parseList(lines.join('\n'))).toHaveLength(lines.length);
    for (const l of lines) for (const w of l.replace(/\d:\d\d|[«»1.()·-]/g, ' ').split(/\s+/).filter((x) => /[\p{L}\p{N}]/u.test(x))) expect(out, w).toContain(w);
    expect(parseList('W'.repeat(300))).toEqual([{ left: 'W'.repeat(300) }]);
  });
  it('goes into the set you chose, starts new ones, and hands back what doesn’t fit', () => {
    const s = empty('Zero');
    const r = M.addList(s, s.sets[0].id, parseList('One\nEncore\nTwo\nSet 2: Late\nThree'));
    expect([titles(r.show), titles(r.show, 1), r.show.sets[1].name, r.songs, r.sets, r.left]).toEqual([['Zero', 'One', '*', 'Two'], ['Three'], 'Late', 3, 1, []]);
    const many = M.addList(s, s.sets[0].id, parseList(Array.from({ length: 75 }, (_, i) => `Song ${i}`).join('\n')));
    expect([many.show.sets[0].rows.length, many.songs, many.left.length, many.left[0]]).toEqual([M.MAX.rows, 59, 16, 'Song 59']);
    const nothing = M.addList(s, s.sets[0].id, parseList('  \n\n'));
    expect(nothing.show).toBe(s);
  });
  it('the maker’s own text and table, pasted back, are the same songs', () => {
    for (const t of M.TEMPLATES.filter((x) => x.id !== 'blank')) {
      const s = M.fromTemplate(t.id, en), blank = M.fromTemplate('blank', en);
      for (const text of [textOf(s, en), tableOf(s, en).text]) {
        const back = M.addList(blank, blank.sets[0].id, parseList(text));
        expect(strip(back.show).sets.map((x) => x.rows), t.id).toEqual(strip(s).sets.map((x) => x.rows));
        expect(back.show.sets.map((x) => x.name), t.id).toEqual(s.sets.map((x) => x.name));
      }
    }
  });
});

describe('the times', () => {
  it('the gap goes between songs: none after the last', () => {
    expect(running([200, 100, 60], 30)).toBe(420);
    expect(running([200], 30)).toBe(200);
    expect(running([], 30)).toBe(0);
  });
  it('a set adds up, and a song with no length is counted, never taken as zero', () => {
    let s = empty('One 3:00', 'Two');
    s = { ...s, gap: 30 };
    s = M.addSong(s, s.sets[0].id, { title: 'Three', len: 120 }).show;
    s = M.addSong(s, s.sets[0].id, { title: 'Four', len: 60 }).show;
    expect(M.timeOf(s.sets[0], 30)).toMatchObject({ songs: 4, missing: 2, secs: 180 + 90 });
    const zero = M.decode(M.encode({ ...s, sets: [{ ...s.sets[0], rows: [{ id: 'x', title: 'Z', len: 0, key: '', bpm: null, note: '' }] }] }))!;
    expect(M.timeOf(zero.sets[0], 30).missing).toBe(1);
  });
  it('against the target: to spare, over, or not known yet', () => {
    const s = { ...empty(), gap: 0 }, id = s.sets[0].id;
    const at = (len: number | null, target: number | null) => { const x = M.addSong({ ...s, sets: [{ ...s.sets[0], target }] }, id, { title: 'A', len }).show; return M.against(x.sets[0], 0); };
    expect(at(2400, 45)).toEqual({ left: 300 });
    expect(at(2800, 45)).toEqual({ left: -100 });
    expect(at(2700, 45)).toEqual({ left: 0 });
    expect(at(null, 45)).toBeNull();
    expect(at(2400, null)).toBeNull();
    // Over the target already: true whatever the missing songs last.
    const over = M.addSong(M.addSong({ ...s, sets: [{ ...s.sets[0], target: 30 }] }, id, { title: 'A', len: 2000 }).show, id, { title: 'B' }).show;
    expect(M.against(over.sets[0], 0)).toEqual({ left: -200 });
  });
  it('the show: the music, the breaks between the sets, start to finish', () => {
    const s = M.fromTemplate('bar', en), t = M.showTime(s);
    expect(t.breaks).toBe(30 * 60);
    expect(t.music).toBe(s.sets.reduce((n, x) => n + M.timeOf(x, s.gap).secs, 0));
    expect(t.total).toBe(t.music + t.breaks);
    expect(M.showTime(first()).breaks).toBe(0);
  });
  it('reads and writes a length', () => {
    for (const [v, n] of [['3:45', 225], ['3.45', 225], ['3,45', 225], ['3 45', 225], ['345', 225], ['1230', 750], ['4', 240], ['12', 720], ['0:50', 50], ['3’45”', 225], ['', null]] as const) expect(M.parseLen(v), v).toBe(n);
    for (const v of ['3:75', '375', 'abc', '3:4', '0', '0:00', '-3:00', '99999', '10:45:10', '3:45:1']) expect(M.parseLen(v), v).toBeUndefined();
    expect([M.clock(225), M.clock(50), M.clock(3599), M.clock(3600), M.clock(5025)]).toEqual(['3:45', '0:50', '59:59', '1:00:00', '1:23:45']);
  });
  it('every example fits its time, says no real song twice, and has every length', () => {
    for (const t of M.TEMPLATES.filter((x) => x.id !== 'blank')) {
      const s = M.fromTemplate(t.id, en);
      for (const x of s.sets) { const a = M.against(x, s.gap)!; expect(a.left, `${t.id} ${x.name}`).toBeGreaterThanOrEqual(0); expect(a.left, `${t.id} ${x.name}`).toBeLessThan(180); }
      expect(new Set(songs(s).map((r) => r.title)).size).toBe(songs(s).length);
    }
    expect(M.fromTemplate('bar', en).sets.map((s) => s.target)).toEqual([45, 45, 45]);
    expect(first().sets.map((s) => s.target)).toEqual([45]);
    expect(M.fromTemplate('opener', en).sets.map((s) => s.target)).toEqual([30]);
  });
});

describe('what you do to it', () => {
  const abc = () => { const s = empty('A', 'B', 'C'); return M.addSet(s); };
  const id = (s: M.Show, t: string) => songs(s).find((x) => x.title === t)!.id;
  it('one step up or down, across the sets, and no further than the ends', () => {
    let s = abc();
    s = M.step(s, id(s, 'A'), 1);
    expect(titles(s)).toEqual(['B', 'A', 'C']);
    s = M.step(s, id(s, 'C'), 1);
    expect([titles(s), titles(s, 1)]).toEqual([['B', 'A'], ['C']]);
    s = M.step(s, id(s, 'C'), -1);
    expect(titles(s)).toEqual(['B', 'A', 'C']);
    expect(M.step(s, id(s, 'B'), -1)).toBe(s);
    s = M.step(M.step(s, id(s, 'C'), 1), id(s, 'C'), 1);
    expect(titles(s, 1)).toEqual(['C']);
  });
  it('dropped anywhere: the place is where it lands once it is lifted', () => {
    let s = abc();
    s = M.move(s, id(s, 'A'), s.sets[0].id, 2);
    expect(titles(s)).toEqual(['B', 'C', 'A']);
    s = M.move(s, id(s, 'C'), s.sets[1].id, 9);
    expect([titles(s), titles(s, 1)]).toEqual([['B', 'A'], ['C']]);
    expect(M.move(s, id(s, 'B'), s.sets[0].id, 0)).toBe(s);
    expect(M.move(s, 'nobody', s.sets[0].id, 0)).toBe(s);
  });
  it('a full set takes nobody in', () => {
    let s = M.addSet(empty(...Array.from({ length: M.MAX.rows }, (_, i) => `S${i}`)));
    expect(M.addSong(s, s.sets[0].id, { title: 'More' }).show).toBe(s);
    s = M.addSong(s, s.sets[1].id, { title: 'Other' }).show;
    expect(M.move(s, id(s, 'Other'), s.sets[0].id, 0)).toBe(s);
    expect(M.step(s, id(s, 'Other'), -1)).toBe(s);
  });
  it('a new name, taken off, and the encore line', () => {
    let s = abc();
    s = M.edit(s, id(s, 'B'), { title: 'Bee', len: 200, note: 'capo 2' });
    expect(s.sets[0].rows[1]).toMatchObject({ title: 'Bee', len: 200, note: 'capo 2' });
    s = M.remove(s, id(s, 'A'));
    expect(titles(s)).toEqual(['Bee', 'C']);
    s = M.addEncore(s, s.sets[0].id);
    expect(titles(s)).toEqual(['Bee', '*', 'C']);
    expect(M.addEncore(s, s.sets[0].id)).toBe(s);
    expect(titles(M.addEncore(empty(), empty().sets[0].id))).toEqual([]);
  });
  it('sets come and go; one always stays', () => {
    let s = abc();
    expect(s.sets).toHaveLength(2);
    s = M.removeSet(s, s.sets[0].id);
    expect(s.sets).toHaveLength(1);
    expect(M.removeSet(s, s.sets[0].id)).toBe(s);
    for (let i = 0; i < 20; i++) s = M.addSet(s);
    expect(s.sets).toHaveLength(M.MAX.sets);
  });
  it('another example keeps the band and the date you wrote, not the ones of the example', () => {
    expect(M.fromTemplate('bar', en, { ...first(), band: 'Mine' }).band).toBe('Mine');
    expect(M.fromTemplate('blank', en, first()).band).toBe('');
    expect(M.fromTemplate('bar', en, { ...first(), event: 'Fri' }).event).toBe('Fri');
  });
});

describe('the list in a link', () => {
  const code = (v: unknown) => btoa(Array.from(new TextEncoder().encode(JSON.stringify(v)), (b) => String.fromCharCode(b)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  it('comes back as it was, accents and all', () => {
    let s: M.Show = { ...M.fromTemplate('wedding', en), band: 'Città & “Señal” 夜 🎺', event: 'Sab 16', keys: false, notes: true, gap: 25 };
    s = M.addSong(M.addSet(s), s.sets[0].id, { title: 'Perché no? ¡Olé! #plot=x', note: '¿Quién empieza?' }).show;
    const url = M.linkOf('https://bandwith.fun/it/setlist-maker/?utm_source=x#top', s);
    expect(url).toMatch(/^https:\/\/bandwith\.fun\/it\/setlist-maker\/#setlist=[\w-]+$/);
    expect(strip(M.fromHash(new URL(url).hash)!)).toEqual(strip(s));
  });
  it('a usual one is a short link, the biggest still opens', () => {
    expect(M.encode(M.fromTemplate('bar', en)).length).toBeLessThan(2500);
    let s = empty();
    while (s.sets.length < M.MAX.sets) s = M.addSet(s);
    const row = { title: '🎺'.repeat(M.MAX.title), len: 5999, key: '夜'.repeat(M.MAX.key), bpm: 400, note: '🎺'.repeat(M.MAX.note) };
    for (let i = 0; i < 400; i++) s = M.addSong(s, s.sets[i % 8].id, row).show;
    expect(songs(s)).toHaveLength(M.MAX.songs);
    expect(songs(M.decode(M.encode(s))!)).toHaveLength(M.MAX.songs);
  });
  it('anything that is no list opens nothing', () => {
    for (const bad of ['', '#', '#setlist=', '#setlist=%3Cscript%3E', '#setlist=AAAA', `#plot=${M.encode(first())}`, `#setlist=${'A'.repeat(M.MAX.code + 1)}`, `#setlist=${code({})}`, `#setlist=${code([1])}`, `#setlist=${code([2, '', '', 0, 0, []])}`, `#setlist=${code(null)}`, null, 7]) expect(M.fromHash(bad), String(bad).slice(0, 30)).toBeNull();
  });
  it('a hostile one is cut to size: counts, lengths, numbers, hidden characters', () => {
    const s = M.decode(code([1, 'a'.repeat(9999), { x: 1 }, 1e99, 'x', [...Array(10).fill(['__proto__\u202e', -5, 1e9, [...Array(70).fill(['<img src=x onerror=alert(1)>\u0000\nb', -3, 'k'.repeat(99), 1e5, 'n'.repeat(99)]), 'x', null, 5]]), 'z']]))!;
    expect([s.band.length, s.event, s.gap, s.sets.length]).toEqual([M.MAX.line, '', M.MAX.gap, M.MAX.sets]);
    expect(songs(s).length).toBeLessThanOrEqual(M.MAX.songs);
    expect(s.sets[0].rows.length).toBeLessThanOrEqual(M.MAX.rows);
    expect(s.sets[0]).toMatchObject({ name: '__proto__', target: null, rest: M.MAX.rest });
    expect(songs(s)[0]).toMatchObject({ title: '<img src=x onerror=alert(1)> b', len: null, bpm: null });
    expect([songs(s)[0].key.length, songs(s)[0].note.length]).toEqual([M.MAX.key, M.MAX.note]);
    expect(M.decode(code([1, '', '', 30, 0, []]))!.sets).toHaveLength(1);
  });
});

describe('the sheets', () => {
  const us = { metric: false }, eu = { metric: true };
  const words = (p: Page) => p.ops.flatMap((o) => (o.k === 'text' ? [o] : []));
  const right = (o: Op) => (o.k === 'text' ? o.x + widthOf(o.s, o.size, o.bold) : o.k === 'rect' ? o.x + o.w : o.k === 'dot' ? o.x + o.r : Math.max(...o.at.map((p) => p[0])));
  const bottom = (o: Op) => (o.k === 'text' ? o.y + o.size * 0.22 : o.k === 'rect' ? o.y + o.h : o.k === 'dot' ? o.y + o.r : Math.max(...o.at.map((p) => p[1])));
  const all = (p: Page) => words(p).map((o) => o.s).join('').replace(/\s/g, '');
  const inside = (p: Page) => { for (const o of p.ops) { expect(right(o), JSON.stringify(o)).toBeLessThanOrEqual(p.w - 20); expect(bottom(o), JSON.stringify(o)).toBeLessThanOrEqual(p.h - 16); if (o.k === 'text') expect(o.x).toBeGreaterThanOrEqual(20); } };
  const long = (n: number, title: string, more: Partial<M.Song> = {}) => { let s = empty(); for (let i = 0; i < n; i++) s = M.addSong(s, s.sets[0].id, { title: `${title}${i}`, ...more }).show; return s; };

  it('one page a set, Letter or A4, black on white, in letters you read standing up', () => {
    const p = stagePages(M.fromTemplate('bar', en), en, us);
    expect(p).toHaveLength(3);
    expect([p[0].w, p[0].h]).toEqual([612, 792]);
    expect([stagePages(first(), en, eu)[0].w, stagePages(first(), en, eu)[0].h]).toEqual([595, 842]);
    for (const page of [...p, ...stagePages(first(), en, us), ...stagePages(M.fromTemplate('opener', en), en, us)]) { inside(page); const s = words(page).filter((o) => o.size > 20); expect(s.length).toBeGreaterThan(4); expect(s.every((o) => !o.ink || o.ink.every((v) => v === 0) || o.ink.every((v) => v === 255))).toBe(true); }
    for (const r of songs(first())) expect(all(stagePages(first(), en, us)[0])).toContain(r.title.replace(/\s/g, ''));
    // An empty set has no page.
    expect(stagePages(M.addSet(first()), en, us)).toHaveLength(1);
  });
  it('fewer songs, bigger letters', () => {
    const big = (n: number) => Math.max(...words(stagePages(long(n, 'Song '), en, us)[0]).map((o) => o.size));
    expect(big(5)).toBeGreaterThan(big(12));
    expect(big(12)).toBeGreaterThan(big(30));
    expect(big(12)).toBeGreaterThan(36);
  });
  for (const [notes, o] of [[false, eu], [true, us]] as const) it(`a long title gets smaller or takes two lines, ${notes ? 'with' : 'without'} notes: it is never cut, whatever is on the sheet`, () => {
    const wild = ['Everything We Ever Said on the Last Train Out to Ronkonkoma, Part ', 'W'.repeat(97), `${'word '.repeat(19)}`, 'ñ'.repeat(97)];
    for (const n of [1, 3, 12, 25, 60]) for (const t of wild) {
      const s = { ...long(n, t, { len: 5999, key: 'W'.repeat(M.MAX.key), bpm: 400, note: 'W'.repeat(M.MAX.note) }), keys: true, notes, band: 'W'.repeat(60), event: 'W'.repeat(60) };
      const pages = stagePages(s, en, o);
      expect(pages).toHaveLength(1);
      inside(pages[0]);
      const said = all(pages[0]);
      expect(said).not.toContain('…');
      expect(songs(s).filter((r) => !said.includes(r.title.replace(/\s/g, '')) || (notes && !said.includes(r.note)))).toEqual([]);
      // No line of a title on top of another one.
      const rows = words(pages[0]).filter((w) => w.bold).sort((a, b) => a.y - b.y);
      const wide = rows.map((w) => widthOf(w.s, w.size, true));
      const over = rows.flatMap((a, i) => rows.slice(i + 1).flatMap((b, k) => (Math.abs(a.y - b.y) < Math.min(a.size, b.size) * 0.7 && a.x + wide[i] > b.x + 0.5 && b.x + wide[i + 1 + k] > a.x + 0.5 ? [`${a.s} / ${b.s}`] : [])));
      expect(over).toEqual([]);
    }
  });
  it('the band’s sheet has everything, on as many pages as it needs', () => {
    const p = bandPages(first(), en, us);
    expect(p).toHaveLength(1);
    const said = words(p[0]).map((o) => o.s);
    for (const w of ['The Late Trains', 'Key', 'BPM', 'Length', 'Notes', ...songs(first()).map((r) => r.key).filter(Boolean)]) expect(said, w).toContain(w);
    const full = { ...long(60, 'Everything We Ever Said on the Last Train Out to Ronkonkoma, Part ', { len: 5999, key: 'W'.repeat(M.MAX.key), bpm: 400, note: 'W'.repeat(M.MAX.note) }), band: 'W'.repeat(60), event: 'W'.repeat(60) };
    const many = bandPages(full, en, eu);
    expect(many.length).toBeGreaterThan(1);
    many.forEach(inside);
    const text = many.map(all).join('');
    expect(text).not.toContain('…');
    for (const r of songs(full)) expect(text).toContain(r.title.replace(/\s/g, ''));
  });
  it('the times on the band’s sheet say when a length is missing', () => {
    const u = first(), v = M.addSong(u, u.sets[0].id, { title: 'New one' }).show;
    expect(words(bandPages(v, en, us)[0]).map((o) => o.s).join(' ')).toMatch(/1 song has no length/);
  });
  it('the empty one: a page with lines to write on', () => {
    for (const o of [us, eu]) { const p = blankPage(en, o); inside(p); expect(p.ops.filter((x) => x.k === 'poly').length).toBeGreaterThan(14); expect(words(p).map((x) => x.s)).toEqual(expect.arrayContaining(['Band', 'Song', 'Key', 'BPM', 'Length', 'Notes'])); }
  });
  it('one PDF with a page a set: every object where the file says it is', () => {
    const f = Array.from(bookPdf(stagePages(M.fromTemplate('bar', en), en, us)), (x) => String.fromCharCode(x)).join('');
    expect(f).toContain('/Count 3 >>');
    expect(f.match(/\/Type \/Page /g)).toHaveLength(3);
    const xref = Number(/startxref\n(\d+)/.exec(f)![1]), at = [...f.slice(xref).matchAll(/^(\d{10}) 00000 n /gm)].map((m) => Number(m[1]));
    at.forEach((a, i) => expect(f.slice(a, a + String(i + 1).length + 6)).toBe(`${i + 1} 0 obj`));
    expect(at).toHaveLength(2 + 6 + 1 + 2);
    for (const m of f.matchAll(/\/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/g)) expect(m[2].length).toBe(Number(m[1]));
    expect(f).not.toMatch(/bandwith/i);
  });
  it('a page Helvetica can’t write goes in as a picture, next to the others', () => {
    const [a, b] = stagePages(M.fromTemplate('bar', en), en, us);
    expect(writable(stagePages(long(1, 'Кино '), en, us)[0])).toBe(false);
    const f = Array.from(bookPdf([a, { page: b, jpeg: new Uint8Array([255, 216, 40]), w: 10, h: 20 }]), (x) => String.fromCharCode(x)).join('');
    expect(f).toContain('/Filter /DCTDecode /Length 3 >>');
    expect(f).toContain('/BaseFont /Helvetica-Bold');
    const n = /\/Im (\d+) 0 R/.exec(f)![1];
    expect(f).toContain(`\n${n} 0 obj\n<< /Type /XObject`);
  });
  it('the files are named after the band', () => {
    expect([fileName({ ...first(), band: 'Città & Co.' }, 'stage'), fileName({ ...first(), band: '' }, 'band'), fileName(first(), 'blank')]).toEqual(['setlist-citta-co', 'setlist-band-sheet', 'setlist-template']);
  });
});

describe('to paste elsewhere', () => {
  it('as text, for a chat', () => {
    const s = { ...empty(), band: 'The Late Trains', event: 'Sat', gap: 0 };
    const t = M.addEncore(M.addSong(M.addSong(s, s.sets[0].id, { title: 'One', len: 225, key: 'G', bpm: 112, note: 'capo 2' }).show, s.sets[0].id, { title: 'Two' }).show, s.sets[0].id);
    expect(textOf(t, en)).toBe('The Late Trains\nSat\n\nSet 1 (3:45, 1 song has no length)\n1. One · G · 112 BPM · 3:45 · capo 2\nEncore\n2. Two');
  });
  it('as a table: cells for a document, tabs for the rest, and nothing a title could break', () => {
    const s = empty('<b>A</b>\t& "q"', '=SUM(1)'), t = tableOf(s, en);
    expect(t.html).toContain('<table');
    expect(t.html).toContain('&lt;b&gt;A&lt;/b&gt; &amp; &quot;q&quot;');
    expect(t.html).not.toContain('<b>A');
    const rows = t.text.split('\n').filter((r) => r.includes('\t'));
    expect(new Set(rows.map((r) => r.split('\t').length))).toEqual(new Set([6]));
  });
});

describe('what the review found', () => {
  const into = (s: M.Show, text: string, n = 0) => M.addList(s, s.sets[n].id, parseList(text));
  const blank = () => M.fromTemplate('blank', en);
  const read = (text: string) => parseList(text).map((x) => ('title' in x ? x.title : x));

  it('a line that doesn’t fit comes back with everything it had, and reads the same the second time', () => {
    const many = Array.from({ length: 62 }, (_, i) => `${i + 1}. Tune ${i} (G) 120 bpm 3:00`).join('\n');
    const r = into(blank(), many), again = into(blank(), r.left.join('\n'));
    expect(r.left).toEqual(['Tune 60 (G) 120 bpm 3:00', 'Tune 61 (G) 120 bpm 3:00']);
    expect(songs(again.show).map((x) => [x.title, x.key, x.bpm, x.len])).toEqual([['Tune 60', 'G', 120, 180], ['Tune 61', 'G', 120, 180]]);
    expect(into(r.show, 'Encore\nX 3:00').left).toEqual(['Encore', 'X 3:00']);
  });
  it('so does a row of a table, without the names of its columns', () => {
    const rows = Array.from({ length: 61 }, (_, i) => `${i + 1}\tTune ${i}\tE\t118\t3:42\tcapo 2`).join('\n');
    const r = into(blank(), `#\tSong\tKey\tBPM\tLength\tNotes\n${rows}`), again = songs(into(blank(), r.left.join('\n')).show);
    expect(again.map((x) => [x.title, x.key, x.bpm, x.len, x.note])).toEqual([['Tune 60', 'E', 118, 222, 'capo 2']]);
  });
  it('a set too many stays in the box with its songs: they don’t end up in another set', () => {
    const r = into(blank(), Array.from({ length: 9 }, (_, i) => `Set ${i + 1}: Part ${i + 1}\nTune ${i + 1}`).join('\n'));
    expect([r.show.sets.length, titles(r.show, 7), r.left]).toEqual([8, ['Tune 8'], ['Set 9: Part 9', 'Tune 9']]);
  });
  it('what our own copy has over the first set is the band and the event, not songs', () => {
    const r = into(blank(), 'The Late Trains\nSat, Jan 16 · 8:30\n\nSet 1 (3:45)\n1. One');
    expect([r.show.band, r.show.event, titles(r.show), r.left]).toEqual(['The Late Trains', 'Sat, Jan 16 · 8:30', ['One'], []]);
    // The first set was empty when it was copied; no song has a length.
    for (const say of [en, ...([['it', IT], ['es', ES]] as const).map(([l, d]): M.Say => { const t = makeTranslator(l, d, SAME); return (x) => t.text(x) ?? x; })]) for (const n of [1, 2]) {
      let s = { ...M.addSet(empty()), band: 'The Late Trains', event: 'Sat' };
      for (let k = 0; k < n; k++) s = M.addSong(s, s.sets[1].id, { title: `Tune ${k}` }).show;
      for (const copy of [textOf(s, say), tableOf(s, say).text]) {
        const back = into(blank(), copy);
        expect([back.show.band, back.show.event, titles(back.show), back.left], copy).toEqual(['The Late Trains', 'Sat', titles(s, 1), []]);
      }
    }
  });
  it('a band and an event with nowhere to go stay in the box; the same ones are already there', () => {
    const copy = 'The Late Trains\nSat\n\nSet 1 (3:45)\n1. One', to = (band: string, event: string) => { const r = into({ ...blank(), band, event }, copy); return [r.show.band, r.show.event, titles(r.show), r.left]; };
    expect(to('Mine', 'Tonight')).toEqual(['Mine', 'Tonight', ['One'], ['The Late Trains', 'Sat']]);
    expect(to('The Late Trains', '')).toEqual(['The Late Trains', 'Sat', ['One'], []]);
    expect(to('The Late Trains', 'Sat')).toEqual(['The Late Trains', 'Sat', ['One'], []]);
    const long = 'W'.repeat(M.MAX.line + 1);
    expect(into(blank(), `${long}\n\nSet 1 (3:45)\n1. One`)).toMatchObject({ left: [long], show: { band: '' } });
  });
  it('an event with no band, copied and pasted back, is still the event', () => {
    const s = { ...first(), band: '  ', event: 'Sat, Jan 16 · Glenwood Manor' };
    for (const copy of [textOf(s, en), tableOf(s, en).text]) {
      const to = (band: string, event: string) => { const r = into({ ...blank(), band, event }, copy); return [r.show.band, r.show.event, r.left]; };
      expect(to('', ''), copy).toEqual(['', s.event, []]);
      expect(to('Mine', '')).toEqual(['Mine', s.event, []]);
      expect(to('', s.event)).toEqual(['', s.event, []]);
      expect(to('Mine', 'Tonight')).toEqual(['Mine', 'Tonight', [s.event]]);
    }
    const alone = into(blank(), textOf({ ...first(), event: '' }, en)).show;
    expect([alone.band, alone.event]).toEqual([first().band, '']);
  });
  it('a name too long for a set is never cut in silence: the rest of it stays in the box', () => {
    const r = into(blank(), 'Set 1: Dinner and the first dances with the whole family\nOne\nSet 2: Late\nTwo');
    expect([r.show.sets.map((x) => x.name), r.left]).toEqual([['Dinner and the first dances', 'Late'], ['with the whole family']]);
    expect(into(r.show, `Set 3: ${'W'.repeat(40)}`, 1)).toMatchObject({ left: ['W'.repeat(10)] });
  });
  it('songs over a heading are songs, unless it is our own copy to the letter', () => {
    const all = (text: string, s = blank()) => { const x = into(s, text); expect([x.left, x.show.band, x.show.event]).toEqual([[], s.band, s.event]); return x.show.sets.flatMap((_, n) => titles(x.show, n)); };
    expect(all('Rain Check\nSide Door\nSet 1\nNight Bus\nBlue Awning', first())).toEqual([...titles(first()).slice(0, -2), 'Rain Check', 'Side Door', '*', 'Long Way to Montauk', 'Night Bus', 'Blue Awning']);
    expect(all('Soundcheck Stomp\n\nSet 1\nNight Bus')).toEqual(['Soundcheck Stomp', 'Night Bus']);
    expect(all('Rain Check\nSide Door\n\nSet 2\n1. Night Bus')).toEqual(['Rain Check', 'Side Door', 'Night Bus']);
    expect(all('Rain Check\nSide Door\n\nSet 1\n1. Night Bus')).toEqual(['Rain Check', 'Side Door', 'Night Bus']);
    expect(all('One\nTwo\nThree\n\nSet 1 (3:45)\n1. Four')).toEqual(['One', 'Two', 'Three', 'Four']);
    expect(all('One\nTwo\nSet 1 (3:45)\n1. Three')).toEqual(['One', 'Two', 'Three']);
  });
  it('two headings in a row are two sets, and a break or an encore with no place stays in the box', () => {
    const a = into(blank(), 'Set 1: Dinner\nSet 2: Dance\nOne');
    expect(a.show.sets.map((x) => [x.name, x.rows.length])).toEqual([['Dinner', 0], ['Dance', 1]]);
    expect(into(blank(), 'One\nEncore\nTwo\nEncore\nThree')).toMatchObject({ songs: 3, left: ['Encore'] });
    expect(into(blank(), 'Break, 10 min\nOne\nBreak, 15 min\nTwo\nBreak, 20 min\nBreak, 25 min\nSet 2\nThree\nBreak, 500 min')).toMatchObject({ songs: 3, left: ['Break, 10 min', 'Break, 15 min', 'Break, 20 min', 'Break, 500 min'], show: { sets: [{ rest: 25 }, {}] } });
  });
  it('names of columns are names of columns only over a table', () => {
    expect(read('Song · Time\nTitle | Key')).toEqual(['Song', 'Title']);
    expect(read('Song\tTime')).toEqual(['Song']);
    const r = into(blank(), 'Song\tSong\tKey\tKey\tBPM\tBPM\nOne\tTwo\tG\tA\t100\t120\n\t\t\t\t\t');
    expect(JSON.stringify(songs(r.show)[0])).toMatch(/One.*G.*100.*Two · A · 120/);
    expect(into(blank(), '#\tSong\n7\t')).toMatchObject({ songs: 0, left: ['7'] });
  });
  it('a pasted line is never lost: song, set, encore, break, band, event, or still in the box', () => {
    let seed = 7, tag = 0;
    const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
    const w = () => `w${(tag += 1)}w`;
    const kinds: (() => string)[] = [
      () => w(), () => `${w()} ${w()}`, () => `${1 + rnd(30)}. ${w()}`, () => `${1 + rnd(3)} - ${w()}`, () => `- ${w()} 3:45`, () => `${w()} (G) 120 bpm 3:42`, () => `${w()} · Am · 3:42 · ${w()}`,
      () => `${rnd(20)}\t${w()}\tG\t118\t3:42\t${w()}`, () => `${w()} | ${w()} | ${w()}`, () => `${w()} ${'x'.repeat(rnd(200))}`, () => `${w()} · ${'y '.repeat(rnd(60))}`, () => `${'z'.repeat(600)}${w()}`,
      () => `Set ${1 + rnd(4)}`, () => `Set ${1 + rnd(4)}: ${w()}`, () => `Set ${1 + rnd(4)}: ${w()} ${'and more '.repeat(rnd(8))}${w()}`, () => `Set ${1 + rnd(2)} (3:45)`, () => 'Encore', () => 'Break, 15 min', () => 'Break, 300 min', () => '', () => '', () => '#\tSong\tKey\tBPM\tLength\tNotes', () => 'Song · Length',
    ];
    const shape = (l: string) => (/^Set \d/.test(l) ? 'set' : l === 'Encore' ? 'enc' : /^Break/.test(l) ? 'rest' : '');
    const bases = [blank(), first(), M.fromTemplate('wedding', en), { ...blank(), band: 'Mine' }, Array.from({ length: 7 }).reduce<M.Show>((x) => M.addSet(x), first()), { ...empty(...Array.from({ length: 58 }, (_, k) => `Kept ${k}`)), event: 'Tonight' }];
    for (let round = 0; round < 1500; round++) {
      const lines = Array.from({ length: 1 + rnd(12) }, () => kinds[rnd(kinds.length)]());
      if (!rnd(3)) lines.unshift(w(), ...(rnd(2) ? [w()] : []), '', ...(rnd(2) ? ['Set 1 (3:45)', `1. ${w()}`] : ['Set 2', `1. ${w()}`]));
      const base = bases[rnd(bases.length)], text = lines.join('\n'), r = into(base, text, rnd(base.sets.length)), out = JSON.stringify([r.show, r.left]);
      for (const word of text.match(/w\d+w/g) ?? []) expect(out.includes(word), `${word} in\n${text}`).toBe(true);
      const count = (k: string) => lines.filter((l) => shape(l) === k).length, left = (k: string) => r.left.filter((l) => shape(l) === k).length;
      const encores = (s: M.Show) => s.sets.filter((x) => x.rows.some((y) => !M.isSong(y))).length;
      // The first heading may be the set you were on, and an Encore the line that set had.
      expect([0, 1], text).toContain(count('set') - left('set') - (r.show.sets.length - base.sets.length));
      expect([0, 1], text).toContain(count('enc') - left('enc') - (encores(r.show) - encores(base)));
      expect(count('rest') - left('rest'), text).toBeLessThanOrEqual(r.show.sets.length - base.sets.length);
      expect(r.songs, text).toBe(songs(r.show).length - songs(base).length);
    }
  });
  it('a dash after the number goes with the number', () => {
    for (const d of ['-', '–', '—']) expect(read(`1 ${d} One\n2 ${d} Two\n3${d} Three`), d).toEqual(['One', 'Two', 'Three']);
    expect(read('1 - Harbor Lights')).toEqual(['Harbor Lights']);
    expect(read('7 - Eleven Blues\n24-7')).toEqual(['7 - Eleven Blues', '24-7']);
  });
  it('a new song goes before the encore, unless the list says where the encore starts', () => {
    const s = first();
    expect(titles(M.addSong(s, s.sets[0].id, { title: 'New' }).show).slice(-3)).toEqual(['New', '*', 'Long Way to Montauk']);
    expect(titles(into(s, 'A\nB').show).slice(-4)).toEqual(['A', 'B', '*', 'Long Way to Montauk']);
    expect(titles(into(s, 'A\nEncore\nB').show).slice(-4)).toEqual(['A', '*', 'Long Way to Montauk', 'B']);
    expect(titles(into(blank(), 'A\nEncore\nB').show)).toEqual(['A', '*', 'B']);
  });
  it('hours, minutes and seconds: what the page writes, it reads', () => {
    for (const [t, n] of [['1:02:03', 3723], ['0:03:45', 225], ['9:59:59', M.MAX.len]] as const) expect(M.parseLen(t), t).toBe(n);
    for (const n of [1, 599, 3600, 5999, M.MAX.len]) expect(M.parseLen(M.clock(n))).toBe(n);
    expect([M.parseLen('10:00:00'), M.parseLen('1:75:00'), M.parseLen('0:00:00')]).toEqual([undefined, undefined, undefined]);
    expect(parseLine('Long Jam 1:02:03')).toMatchObject({ title: 'Long Jam', len: 3723 });
    expect(parseLine('Long Jam (G, 1:02:03)')).toMatchObject({ title: 'Long Jam', len: 3723, key: 'G' });
  });
  it('a name that starts like a formula is never one, in any line of the table', () => {
    for (const c of ['=', '+', '-', '@']) {
      const s = { ...empty(`${c}cmd|x!A0`), band: `${c}HYPERLINK("x")`, event: `${c}A1` }, { text } = tableOf(s, en);
      for (const cell of text.split(/[\n\t]/)) expect(cell).not.toMatch(/^[=+\-@]/);
      const back = into(blank(), text).show;
      expect([back.band, back.event, titles(back)]).toEqual([s.band, s.event, titles(s)]);
    }
  });
  it('hostile lines take no time and are not lost', () => {
    const n = 100000, fast = (text: string) => { const t = performance.now(), r = parseList(text); expect(performance.now() - t, text.slice(0, 12)).toBeLessThan(200); return r; };
    expect(fast(`a${' '.repeat(n)}b`)).toMatchObject([{ title: 'a b' }]);
    expect(fast(`Set 1: ${' '.repeat(n)}x`)).toMatchObject([{ set: 'x' }]);
    for (const x of ['\u00a0', '- ', '(', ' ,', '3:00 ', '\t', '| ', ' · ', '1 ']) fast(`a ${x.repeat(n)}b`);
    fast(`a${'\n'.repeat(n)}b`); fast('Song 3:00\n'.repeat(5000));
    expect(fast('x'.repeat(n))).toEqual([{ left: 'x'.repeat(n) }]);
  });
  it('a screen reader hears the titles and the names as they were written, in every language', () => {
    for (const [lang, dict] of [['it', IT], ['es', ES]] as const) {
      const tr = makeTranslator(lang, dict, SAME), say: M.Say = (x) => tr.text(x) ?? x;
      for (const name of ['Blank', 'Note', 'Encore', '1 song added', 'Key $& $1 {x}', 'Wedding']) {
        const s = M.addSet(empty(name)), x = s.sets[0]; x.name = name;
        const row = x.rows[0].id, box = document.createElement('div');
        box.innerHTML = setsHtml(s, say, { open: row, paste: [], text: {} });
        for (const q of ['[data-h]', '[data-more]', '[data-to]', '[data-new-song]']) expect(box.querySelector(q)!.getAttribute('aria-label'), `${lang} ${q}`).toContain(name);
        expect(box.querySelector('[data-more]')!.getAttribute('aria-label')).toBe(`${lang === 'it' ? 'Altro' : 'Más'}: ${name}`);
      }
    }
  });
});

describe('in Italian and Spanish', () => {
  for (const [lang, dict] of [['it', IT], ['es', ES]] as const) {
    const tr = makeTranslator(lang, dict, SAME), missed = new Set<string>();
    const say: M.Say = (s) => { const r = tr.text(s); if (r == null && !tr.skip(s)) missed.add(s); return r ?? s; };
    it(`${lang}: every sentence the maker builds around a name or a number has its translation`, () => {
      for (const t of M.TEMPLATES) {
        let s = M.addSet(M.fromTemplate(t.id, say));
        s = M.addSong(s, s.sets.at(-1)!.id, { title: 'Senza', note: 'x' }).show;
        const x = s.sets[0], over = M.editSet(s, x.id, { target: 1 }), open = x.rows[0]?.id ?? null;
        for (const y of [s, over]) { setsHtml(y, say, { open, paste: [x.id], text: {} }); totalHtml(y, say); tabsHtml(y, 0, say); stagePages(y, say, { metric: true }); bandPages(y, say, { metric: true }); textOf(y, say); tableOf(y, say); }
      }
      blankPage(say, { metric: true });
      for (const songs of [1, 5]) { heard({ songs, sets: 0, left: [] }, say); heard({ songs, sets: 0, left: Array(songs).fill('x') }, say); }
      ['PDF ready, on 3 pages.', 'Moved to Set 2', 'Place 4 of 12 in Set 1', 'Senza is off the list', 'Write a whole number from 0 to 120.', 'Dinner is off the list'].forEach(say);
      expect([...missed]).toEqual([]);
      expect(say('Moved to Dinner')).toBe(lang === 'it' ? 'Spostato in Cena' : 'Movida a Cena');
    });
    it(`${lang}: the notes of the examples too, and its text pasted back is the same list`, () => {
      for (const p of POOL.filter((x) => x.note)) expect(tr.text(p.note), p.note).toBeTruthy();
      const s = M.fromTemplate('wedding', say), blank = M.fromTemplate('blank', say);
      for (const text of [textOf(s, say), tableOf(s, say).text]) {
        const back = M.addList(blank, blank.sets[0].id, parseList(text)).show;
        expect(strip(back).sets.map((x) => [x.name, x.rest, x.rows])).toEqual(strip(s).sets.map((x, i, a) => [x.name, i < a.length - 1 ? x.rest : 15, x.rows]));
      }
    });
  }
});

describe('in the page', () => {
  it('has its own first script, which takes the list off the address', () => {
    const html = englishPage('setlist-maker/index.html');
    expect(html.indexOf('data-setlist-link')).toBeGreaterThan(0);
    expect(html.indexOf('data-setlist-link')).toBeLessThan(html.indexOf('googletagmanager'));
    expect(html).toContain("indexOf('#setlist=')");
    expect(html).toContain('window.__bwSetlist = location.hash');
    expect(englishPage('stage-plot-maker/index.html')).toContain('window.__bwPlot = location.hash');
  });
  it('the sums written in the guide are the ones of the list the maker opens with', () => {
    const s = first(), lens = songs(s).map((r) => r.len!), html = englishPage('setlist-maker/index.html');
    expect([lens.length, M.clock(running(lens, 0)), M.clock(running(lens, 15)), M.clock(running(lens, 45))]).toEqual([11, '41:42', '44:12', '49:12']);
    expect(html).toContain('11 songs make 41:42 of music. 10 gaps of 15 seconds add 2:30. In all it’s 44:12, with 48 seconds to spare.');
    expect(html).toContain('takes 49:12: over by 4:12');
    // The last song starts at 40:37 and lasts 3:35.
    expect(html).toMatch(/Long Way to Montauk<\/span><\/td><td><small aria-hidden="true">Length<\/small><span>3:35<\/span><\/td><td><small aria-hidden="true">Starts at<\/small><span>40:37/);
  });

  type Win = { __bwSetlist?: string };
  const link = (s: M.Show) => new URL(M.linkOf('https://bandwith.fun/setlist-maker/', s)).hash;
  const start = () => {
    document.body.innerHTML = makerHtml(first(), en);
    const root = document.querySelector<HTMLElement>('[data-sl]')!;
    initSetlistMaker(root);
    const $ = <T extends HTMLElement = HTMLInputElement>(q: string) => root.querySelector<T>(q)!;
    const names = (n = 0) => [...root.querySelectorAll('[data-rows]')[n].querySelectorAll('[data-row]')].map((r) => r.querySelector<HTMLInputElement>('[data-title]')?.value ?? '*');
    const press = (q: string) => { const b = $(q); b.focus(); b.click(); return document.activeElement as HTMLElement; };
    const type = (q: string, v: string) => { const f = $(q); f.focus(); f.value = v; f.dispatchEvent(new Event('input', { bubbles: true })); };
    const leave = (q: string) => $(q).dispatchEvent(new Event('change', { bubbles: true }));
    const add = (v: string) => { $('[data-new-song]').value = v; $('[data-add]').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); };
    return { root, $, names, press, type, leave, add, said: () => $('[data-say]').textContent };
  };
  const store = { get: (k: string) => localStorage.getItem(k), set: (k: string, v: string) => { localStorage.setItem(k, v); return true; } };
  const shelf = () => setlists.kept(store).map((k) => M.decode(k.code)!);
  const bands = () => shelf().map((x) => x.band);
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear(); sessionStorage.clear();
    globalThis.CSS ??= {} as typeof CSS;
    CSS.escape ??= (x: string) => x;
    delete (window as Win).__bwSetlist;
  });

  it('opens with a full list and keeps nothing until you change something', () => {
    const p = start();
    vi.runAllTimers();
    expect(p.names()).toHaveLength(12);
    expect(localStorage.getItem(SHELF)).toBeNull();
    p.type('[data-f=band]', 'Velvet Static'); vi.runAllTimers();
    expect(bands()).toEqual(['Velvet Static']);
  });
  it('a title typed letter by letter goes back in one Undo, and the page follows while you type', () => {
    const p = start(), was = p.names()[0];
    for (const v of ['H', 'Ha', 'Harbor']) p.type('[data-title]', v);
    expect(p.$('[data-onpaper]').textContent).toContain('Harbor');
    p.press('[data-undo]');
    expect(p.names()[0]).toBe(was);
  });
  it('a set’s new name is in every label at once, and a song’s too', () => {
    const p = start();
    p.press('[data-addset]'); p.press('[data-more]');
    p.type('[data-name]', 'Dinner');
    expect([p.$('[data-new-song]').getAttribute('aria-label'), p.$('[data-set]').getAttribute('aria-label')]).toEqual(['Add a song to Dinner', 'Dinner']);
    p.type('[data-title]', 'Blank');
    expect([p.$('[data-h]').getAttribute('aria-label'), p.$('[data-to]').getAttribute('aria-label')]).toEqual(['Blank, place 1 of 12', 'Move to another set: Blank']);
    p.root.querySelectorAll<HTMLInputElement>('[data-name]')[1].focus();
    const second = p.root.querySelectorAll<HTMLInputElement>('[data-name]')[1]; second.value = 'Dance'; second.dispatchEvent(new Event('input', { bubbles: true }));
    expect(p.$<HTMLSelectElement>('[data-to]').options[1].text).toBe('Dance');
  });
  it('what is still in the paste box, or half typed, survives a list that comes in another way', () => {
    const p = start();
    p.press('[data-paste]'); p.type('[data-box]', 'Draft one');
    p.add('Typed'); expect(p.$('[data-box]').value).toBe('Draft one');
    p.add('W'.repeat(300)); expect(p.$('[data-box]').value).toBe(`Draft one\n${'W'.repeat(300)}`);
    const f = p.$('[data-new-song]'); f.value = 'Half '; f.setSelectionRange(5, 5);
    f.dispatchEvent(Object.assign(new Event('paste', { bubbles: true, cancelable: true }), { clipboardData: { getData: () => 'typed\nNext' } }));
    expect(p.names().slice(-4, -2)).toEqual(['Half typed', 'Next']);
    expect(p.$('[data-box]').value).toContain('Draft one');
  });
  it('two tabs on the same setlist: neither writes over the other, and one deleted over there is still here', () => {
    setlists.keep(store, 'one', M.encode(empty('Song A')), 1);
    const p = start(), titles1 = () => shelf().map((x) => songs(x).map((r) => r.title).join('+')).sort(), there = (...t: string[]) => setlists.keep(store, 'one', M.encode(empty(...t)), 2);
    there('Song A', 'From the other tab');
    p.add('From here'); vi.advanceTimersByTime(500);
    expect(titles1()).toEqual(['Song A+From here', 'Song A+From the other tab']);
    expect(p.said()).toBe('This one also changed in another tab. Both versions are kept here.');
    p.press('[data-undo]'); vi.runAllTimers();
    expect(titles1()).toEqual(['Song A', 'Song A+From the other tab']);
    p.add('Again'); p.add('And again'); vi.runAllTimers();
    expect(titles1()).toEqual(['Song A+Again+And again', 'Song A+From the other tab']);
    // Deleted in the other tab: it stays on this page, and leaving it asks first.
    for (const k of setlists.kept(store)) setlists.drop(store, k.id);
    p.press('[data-t=wedding]');
    expect([p.said(), p.names()]).toEqual([expect.stringMatching(/isn’t saved here/), ['Song A', 'Again', 'And again']]);
    p.add('Back'); vi.runAllTimers();
    expect(titles1()).toEqual(['Song A+Again+And again+Back']);
  });
  it('only looked at here and changed over there: nothing to lose, so nothing to ask', () => {
    setlists.keep(store, 'one', M.encode(empty('Song A')), 1);
    const p = start();
    setlists.keep(store, 'one', M.encode(empty('Song B')), 2);
    p.press('[data-new]');
    expect(p.names()).toHaveLength(12);
    expect(shelf().map((x) => songs(x)[0].title)).toEqual(['Song B']);
  });
  it('nothing can be saved: starting again asks first, and what was there is one Undo away', () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('full'); }, removeItem: () => {}, clear: () => {} });
    const p = start();
    p.add('Mine'); vi.runAllTimers();
    p.press('[data-t=blank]');
    expect([p.names().includes('Mine'), p.said()]).toEqual([true, expect.stringMatching(/isn’t saved here/)]);
    p.press('[data-t=blank]'); expect(p.names()).toEqual([]);
    p.press('[data-undo]'); expect(p.names()).toContain('Mine');
    vi.unstubAllGlobals();
  });
  it('what didn’t fit goes to the box of its own set, even with another set’s box out', () => {
    const p = start(), all = (q: string) => [...p.root.querySelectorAll<HTMLInputElement>(q)], boxes = () => all('.sl-set').map((x) => x.querySelector<HTMLTextAreaElement>('[data-box]')?.value ?? null);
    p.press('[data-addset]');
    p.press('[data-paste]'); p.type('[data-box]', 'Draft one');
    const f = all('[data-new-song]')[1], long = 'W'.repeat(300);
    f.dispatchEvent(Object.assign(new Event('paste', { bubbles: true, cancelable: true }), { clipboardData: { getData: () => `Two\n${long}` } }));
    expect(boxes()).toEqual(['Draft one', long]);
    // Each box has its own buttons, and what it holds goes to its own set.
    const box = all('[data-box]')[1]; box.value = 'Mended'; box.dispatchEvent(new Event('input', { bubbles: true }));
    all('[data-pasted]')[1].click();
    expect([p.names(1), boxes()]).toEqual([['Two', 'Mended'], ['Draft one', null]]);
    // Put away and out again, it still holds the draft; closed, it is empty.
    p.press('[data-paste]'); expect(boxes()).toEqual([null, null]);
    p.press('[data-paste]'); expect(boxes()).toEqual(['Draft one', null]);
    p.press('[data-shut]'); p.press('[data-paste]'); expect(boxes()).toEqual(['', null]);
  });
  it('a link opened over a list that isn’t saved says where that list is', () => {
    for (let i = 0; i < 20; i++) setlists.keep(store, `k${i}`, M.encode(empty(`Kept ${i}`)), i);
    const on = vi.spyOn(globalThis, 'addEventListener'), p = start(), come = on.mock.calls.filter(([k]) => k === 'bw-setlist').at(-1)![1] as () => void;
    on.mockRestore();
    p.$('[data-new]').click(); p.add('Not saved'); vi.runAllTimers();
    expect(p.said()).toMatch(/isn’t saved/);
    (window as Win).__bwSetlist = link({ ...first(), band: 'Theirs' }); come();
    expect([p.$('[data-f=band]').value, p.said()]).toEqual(['Theirs', 'The setlist you had wasn’t saved here. Undo brings it back.']);
    p.press('[data-undo]'); expect(p.names()).toContain('Not saved');
  });
  it('a title left empty comes back, a length that can’t be read too, and both are said', () => {
    const p = start(), was = p.names()[0];
    p.type('[data-title]', ''); p.leave('[data-title]');
    expect([p.names()[0], p.said()]).toEqual([was, 'A song needs a title. To take it off, use Remove.']);
    p.type('[data-len]', '4x'); p.leave('[data-len]');
    expect([p.$('[data-len]').value, p.said()]).toEqual(['3:42', 'Write the length as 3:45.']);
  });
  it('a title taken away letter by letter comes back whole', () => {
    const p = start(), was = p.names()[0];
    for (let i = was.length - 1; i >= 0; i--) p.type('[data-title]', was.slice(0, i));
    p.leave('[data-title]');
    expect([p.names()[0], p.said()]).toEqual([was, 'A song needs a title. To take it off, use Remove.']);
    vi.runAllTimers();
    expect(songs(setlists.open(store, setlists.kept(store)[0].id)!)[0].title).toBe(was);
  });
  it('leaving a field with a value that can’t be read draws nothing again: the keyboard is on its way to the next one', () => {
    const p = start();
    for (const [q, v] of [['[data-len]', '4x'], ['[data-title]', ''], ['[data-bpm]', '7']]) {
      const f = p.$(q);
      p.type(q, v === '4x' ? '4:00' : v); p.type(q, v);
      f.blur(); // a browser says "change" when the field has already let go
      p.leave(q);
      expect(p.$(q), q).toBe(f);
      expect(f.value).not.toBe(v);
    }
  });
  it('a title wraps instead of being cut, and Enter doesn’t break it', () => {
    const p = start(), f = p.$<HTMLTextAreaElement>('[data-title]');
    expect([f.tagName, f.parentElement!.dataset.v]).toEqual(['TEXTAREA', f.value]);
    p.type('[data-title]', 'A much longer title');
    expect(f.parentElement!.dataset.v).toBe('A much longer title');
    const e = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }); f.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    p.type('[data-title]', 'Two\nlines'); p.leave('[data-title]');
    expect([f.value, f.parentElement!.dataset.v]).toEqual(['Two lines', 'Two lines']);
  });
  it('a starting point never takes the place of a list you worked on', () => {
    const p = start();
    p.add('Mine'); vi.runAllTimers();
    p.press('[data-t=blank]');
    expect(p.said()).toMatch(/is kept in Your setlists here/);
    vi.runAllTimers();
    expect(shelf().map((x) => songs(x).length).sort()).toEqual([0, 12]);
    const again = start(); vi.runAllTimers(); // the page loaded again
    expect(again.names()).toEqual([]);
    again.root.querySelectorAll<HTMLElement>('[data-open]')[1].click();
    expect(again.names()).toContain('Mine');
  });
  it('tapped before the last change was saved, it is saved first; Undo takes the new one off the shelf', () => {
    const p = start();
    p.add('Mine'); p.press('[data-t=blank]'); vi.runAllTimers();
    expect(shelf()).toHaveLength(2);
    p.press('[data-undo]'); vi.runAllTimers();
    expect([shelf().map((x) => songs(x).length), p.names().includes('Mine')]).toEqual([[12], true]);
  });
  it('looking at the starting points leaves no trail: an example nobody touched gives way', () => {
    const p = start();
    p.type('[data-f=band]', 'Mine'); vi.runAllTimers();
    for (const t of ['bar', 'wedding', 'blank', 'opener']) { p.press(`[data-t=${t}]`); vi.runAllTimers(); }
    expect(shelf().map((x) => [x.band, songs(x).length])).toEqual([['Mine', 7]]);
  });
  it('with the shelf full, a list that isn’t saved goes away only when you ask twice', () => {
    for (let i = 0; i < 20; i++) setlists.keep(store, `k${i}`, M.encode(empty(`Kept ${i}`)), i);
    let p = start();
    p.add('On a kept one'); vi.runAllTimers();
    p.press('[data-t=blank]'); vi.runAllTimers(); // the old one is kept, the new one has no room and says so
    expect(p.said()).toMatch(/You have 20 setlists here/);
    p.add('Not saved'); vi.runAllTimers();
    for (const q of ['[data-t=bar]', '[data-new]', '[data-open]']) {
      p.press(q);
      expect([p.said(), p.names()], q).toEqual(['This setlist isn’t saved here. Copy the link or download the PDF to keep it, or tap again to go on.', ['Not saved']]);
      p.add('x'); p.press('[data-undo]'); // another change asks again
    }
    expect(shelf()).toHaveLength(20);
    p.press('[data-drop]'); p.press('[data-drop]'); vi.runAllTimers(); // room again: it is saved
    expect(shelf().some((x) => titles(x).includes('Not saved'))).toBe(true);
    p = start(); expect(p.names()).toEqual(['Not saved']);
  });
  it('tapped again, it goes on, and Undo still has it', () => {
    const real = localStorage;
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('full'); }, removeItem: () => {}, clear: () => {} });
    try {
      const p = start();
      p.add('Not saved'); vi.runAllTimers();
      p.press('[data-t=blank]'); expect(p.names()).toContain('Not saved');
      p.press('[data-t=blank]'); expect(p.names()).toEqual([]);
      expect(p.said()).toBe('An empty list. Undo brings the last one back.');
      p.press('[data-undo]'); expect(p.names()).toContain('Not saved');
    } finally { vi.stubGlobal('localStorage', real); }
  });
  it('what happened to a song is said with its own title', () => {
    const p = start();
    p.add('$& Blank'); p.root.querySelectorAll<HTMLElement>('[data-h]')[10].focus();
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }));
    expect(p.said()).toBe('$& Blank is off the list');
  });
  it('add with Enter, and again: the box stays under your fingers', () => {
    const p = start();
    p.add('Harbor Lights (Am) 3:45'); p.add('Second');
    expect(p.names().slice(-4)).toEqual(['Harbor Lights', 'Second', '*', 'Long Way to Montauk']);
    expect(document.activeElement).toBe(p.$('[data-new-song]'));
    expect(p.$('[data-time]').textContent).toContain('1 song has no length');
  });
  it('a list pasted in the box for one song becomes many; one line stays a line', () => {
    const p = start();
    const paste = (text: string) => { const e = Object.assign(new Event('paste', { bubbles: true, cancelable: true }), { clipboardData: { getData: () => text } }); p.$('[data-new-song]').dispatchEvent(e); return e.defaultPrevented; };
    expect(paste('Just one')).toBe(false);
    expect(paste('Uno 3:00\nDue 4:00\n')).toBe(true);
    expect(p.names().slice(-4, -2)).toEqual(['Uno', 'Due']);
    p.press('[data-undo]');
    expect(p.names()).toHaveLength(12);
  });
  it('the arrows move a song and keep the keyboard on it; one Undo takes it back', () => {
    const p = start(), was = p.names(), h = () => p.root.querySelectorAll<HTMLElement>('[data-h]');
    h()[1].focus();
    for (let i = 0; i < 3; i++) document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    expect(p.names().indexOf(was[1])).toBe(4);
    expect(document.activeElement).toBe(h()[4]);
    p.press('[data-undo]');
    expect(p.names()).toEqual(was);
  });
  it('the keyboard is never dropped: after every button that goes away, the focus is on something of the tool', () => {
    const p = start(), inside = () => p.root.contains(document.activeElement) && !(document.activeElement as HTMLButtonElement).disabled;
    p.press('[data-more]');
    while (p.root.querySelector('[data-row].open [data-up]') && !p.$<HTMLButtonElement>('[data-up]').disabled) { p.press('[data-up]'); expect(inside()).toBe(true); }
    p.root.querySelectorAll<HTMLElement>('[data-h]')[0].focus();
    while (p.names().length) { document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true })); expect(inside()).toBe(true); }
    expect(document.activeElement).toBe(p.$('[data-new-song]'));
    p.press('[data-addset]'); expect(inside()).toBe(true);
    p.press('[data-rmset]'); expect(inside()).toBe(true);
    p.press('[data-paste]'); expect(document.activeElement).toBe(p.$('[data-box]'));
    p.press('[data-shut]'); expect(document.activeElement).toBe(p.$('[data-paste]'));
    p.$('[data-undo]').focus();
    while (!p.$<HTMLButtonElement>('[data-undo]').disabled) p.$('[data-undo]').click();
    expect(inside()).toBe(true);
  });
  it('an empty list prints nothing and says what to do; the empty template needs no songs', () => {
    const p = start();
    p.press('[data-t=blank]'); p.press('[data-pdf]');
    expect(p.said()).toBe('Add a song first. For an empty page, take the empty template.');
  });
  it('somebody’s link never touches your own lists: looking keeps nothing, a change makes a new one, and yours is a tap away', () => {
    start().type('[data-f=band]', 'Mine'); vi.runAllTimers();
    const before = localStorage.getItem(SHELF), bad = '<img src=x onerror=alert(1)>';
    (window as Win).__bwSetlist = link(M.addSong({ ...first(), band: 'Theirs' }, first().sets[0].id, { title: 'x' }).show);
    const evil = { ...first(), band: `Theirs ${bad}`, event: bad };
    evil.sets = evil.sets.map((x) => ({ ...x, name: bad, rows: x.rows.map((r) => (M.isSong(r) ? { ...r, title: bad, note: bad } : r)) }));
    (window as Win).__bwSetlist = link(evil);
    let p = start(); vi.runAllTimers();
    expect(p.$('[data-f=band]').value).toMatch(/^Theirs/);
    expect([p.$('[data-shared]').hidden, p.root.querySelector('img'), localStorage.getItem(SHELF)]).toEqual([false, null, before]);
    p = start(); // the page loaded again
    expect(p.$('[data-f=band]').value).toMatch(/^Theirs/);
    p.type('[data-f=band]', 'Theirs, changed'); vi.runAllTimers();
    expect(bands().sort()).toEqual(['Mine', 'Theirs, changed']);
    expect([p.$('[data-shared]').hidden, sessionStorage.getItem(SHARED)]).toEqual([true, '']);
  });
  it('the first change to somebody’s list, undone, leaves no copy behind', () => {
    start().type('[data-f=band]', 'Mine'); vi.runAllTimers();
    (window as Win).__bwSetlist = link({ ...first(), band: 'Theirs' });
    const p = start();
    p.add('One more'); vi.runAllTimers();
    expect(bands()).toHaveLength(2);
    p.press('[data-undo]'); vi.runAllTimers();
    expect([bands(), p.$('[data-shared]').hidden]).toEqual([['Mine'], false]);
    p.press('[data-back]');
    expect([p.$('[data-f=band]').value, sessionStorage.getItem(SHARED)]).toEqual(['Mine', '']);
  });
  it('a broken link says so and opens your list', () => {
    (window as Win).__bwSetlist = '#setlist=nonsense';
    const p = start();
    expect(p.said()).toMatch(/doesn’t hold a setlist/);
    expect(p.names()).toHaveLength(12);
  });
  it('a browser that saves nothing is told so', () => {
    const real = localStorage;
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('full'); }, removeItem: () => {}, clear: () => {} });
    try {
      const p = start();
      p.type('[data-f=band]', 'Lost'); vi.advanceTimersByTime(1000);
      expect(p.said()).toMatch(/doesn’t let the page save/);
    } finally { vi.stubGlobal('localStorage', real); }
  });
  it('out of Facebook’s browser with the list: Copy and Open in Chrome carry it, the page itself never does', () => {
    const write = vi.fn((_: string) => Promise.resolve()), go = vi.fn();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: write }, configurable: true });
    const host = document.createElement('div'), p = start();
    // The bar alone: its script, which decides whether it shows, is not run here.
    host.innerHTML = inAppBar(); host.querySelectorAll('script').forEach((x) => x.remove()); document.body.prepend(host);
    host.querySelector<HTMLElement>('[data-inapp-bar]')!.hidden = false;
    initInAppBar(() => {}, go);
    const copy = () => { host.querySelector<HTMLElement>('[data-iab-copy]')!.click(); return write.mock.calls.at(-1)![0]; };
    expect(copy()).toBe(location.href);
    p.type('[data-f=band]', 'Velvet Static');
    expect(M.fromHash(new URL(copy()).hash)?.band).toBe('Velvet Static');
    host.querySelector<HTMLElement>('[data-iab-chrome]')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(go.mock.calls[0][0]).toMatch(/^intent:\/\/[^#]+#setlist=[\w-]+#Intent;/);
    expect(document.documentElement.outerHTML).not.toContain('#setlist=');
    expect(location.href).not.toContain('setlist=');
  });
  it('the address is cleaned before analytics, and the page is found by search, in every language', () => {
    for (const lang of ['en', 'it', 'es'] as const) {
      const html = finalizePage(englishPage('setlist-maker/index.html'), 'setlist-maker/index.html', lang);
      expect(html.indexOf('data-setlist-link')).toBeLessThan(html.indexOf('googletagmanager'));
      expect(html).toContain('"WebApplication"');
      for (const l of ['en', 'it', 'es']) expect(html).toContain(`hreflang="${l}"`);
    }
  });
});

describe('the columns of a song', () => {
  const css = readFileSync('site/src/look/setlistMaker.css', 'utf8'), row = /\.sl-row\{grid-template-columns:([^;}]+)/;
  it('a phone whose browser doesn’t know @container has the phone’s; a list of 600 px has the wide ones, after them', () => {
    // Such a browser skips a whole @container line. Each of ours is on a line of its own.
    const old = css.split('\n').filter((l) => !l.startsWith('@container')).join('\n'), phone = old.split('\n').find((l) => l.startsWith('@media(max-width:700px)') && row.test(l));
    expect(phone && row.exec(phone)![1]).toBe('46px minmax(0,1fr) 62px 44px');
    const wide = css.split('\n').filter((l) => l.startsWith('@container') && row.test(l));
    expect(wide).toHaveLength(1); expect(wide[0]).toMatch(/^@container\(min-width:600px\)/); expect(css.indexOf(wide[0])).toBeGreaterThan(css.indexOf(phone!));
  });
});
