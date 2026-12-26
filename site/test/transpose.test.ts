/**
 * /guides/transpose-a-song/: the names of its keys and chords are the app's (src/lib/transpose.ts), the sums written
 * in the text are true, and the calculator counts what it shows.
 */
import { describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import * as app from '../../src/lib/transpose';
import * as site from '../src/content/keys';
import { initKeyCalc } from '../src/ui/keyCalc';
import { englishPage } from '../tools/pages';
import { finalizePage } from '../tools/i18n';

const REL = 'guides/transpose-a-song/index.html';
const page = (lang: 'en' | 'it' | 'es' = 'en') => new JSDOM(finalizePage(englishPage(REL), REL, lang)).window.document;
const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const NOTES = ['C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'A#', 'Bb', 'B'];
const CHORDS = NOTES.flatMap((n) => ['', 'm', '7', 'm7b5', 'maj7', 'sus4', 'dim', '/G', '/Bb', 'm/F#'].map((q) => n + q));

describe('the same names as the app', () => {
  it('every key, major and minor, by every distance', () => {
    for (const n of NOTES) for (const m of ['', 'm']) for (let s = -11; s <= 11; s++) {
      expect(site.transposeKey(n + m, s), `${n}${m} ${s}`).toBe(app.transposeKey(n + m, s));
      expect(site.prefersFlats(n + m, s), `${n}${m} ${s}`).toBe(app.prefersFlats(n + m, s));
    }
  });
  it('every chord, with its quality and its bass note, in every key', () => {
    for (const key of ['C', 'G', 'Eb', 'F#', 'Am', 'Cm', 'C#m', 'Bbm']) for (const c of CHORDS) for (let s = -5; s <= 11; s++) {
      expect(site.transposeAll([c], key, s)[0], `${c} in ${key} ${s}`).toBe(app.transposeChord(c, s, app.prefersFlats(key, s)));
    }
  });
  it('the twelve keys of the lists are written as the app writes them, sharps, flats and minors', () => {
    expect(site.MAJORS).toEqual(['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']);
    expect(site.MINORS).toEqual(['Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'Bbm', 'Bm']);
    for (const k of [...site.MAJORS, ...site.MINORS]) for (let s = 1; s < 12; s++) expect(app.transposeKey(app.transposeKey(k, s), 12 - s)).toBe(k);
  });
});

describe('typed chords', () => {
  const up2 = (s: string) => site.transposeText(s, 'G', 2);
  it('moves chords as people type them, and leaves the rest', () => {
    expect(up2('G  D  Em  C')).toBe('A  E  F♯m  D');
    expect(up2('g d em c')).toBe('A E F♯m D');
    expect(up2('G-D-Em-C')).toBe('A-E-F♯m-D');
    expect(up2('| G | D/F# | Em7 |')).toBe('| A | E/G♯ | F♯m7 |');
    expect(up2('(G) C(add9) D7sus4')).toBe('(A) D(add9) E7sus4');
    expect(up2('Bridge: G, Cmaj7\nChorus x2')).toBe('Bridge: A, Dmaj7\nChorus x2');
    expect(up2('A-7 B♭ N.C.')).toBe('B-7 C N.C.');
    expect(site.transposeText('Dm Bb F C', 'Dm', 1)).toBe('E♭m B G♭ D♭');
    expect(up2('')).toBe('');
  });
});

describe('the page', () => {
  it('the chart: the chord in the same column is the one you need', () => {
    const rows = new Map([...page().querySelectorAll('#chart tbody tr')].map((r) => [text(r.querySelector('th')), [...r.querySelectorAll('td')].map(text)]));
    expect(rows.size).toBe(12);
    expect(rows.get('G')).toEqual(['Am', 'Bm', 'C', 'D', 'Em']);
    expect(rows.get('A')).toEqual(['Bm', 'C♯m', 'D', 'E', 'F♯m']);
    expect(rows.get('D♭')).toEqual(['E♭m', 'Fm', 'G♭', 'A♭', 'B♭m']);
    expect(rows.get('F♯')).toEqual(['G♯m', 'A♯m', 'B', 'C♯', 'D♯m']);
  });
  it('the semitones: up and down make twelve, and the sums in the text are the ones of the table', () => {
    const rows = [...page().querySelectorAll('#semitones tbody tr')].map((r) => [...r.children].map(text));
    for (const [up, down] of rows) expect(Number(up) + Number(down)).toBe(12);
    expect(rows.find((r) => r[2] === 'G')).toEqual(['7', '5', 'G', 'D']);
    const move = (key: string, n: number) => app.transposeKey(key, n);
    expect([move('G', 2), move('Em', 2), move('C', 2), move('Em', 3)]).toEqual(['A', 'F#m', 'D', 'Gm']);
    // A trumpet in B♭ reads two up, an alto sax nine up: the band in F.
    expect([move('F', 2), move('F', 9)]).toEqual(['G', 'D']);
  });
  it('the calculator opens on the sum of the first lines, follows both keys and says where the capo goes', () => {
    for (const lang of ['en', 'it', 'es'] as const) {
      const doc = page(lang), Ev = doc.defaultView!.Event;
      initKeyCalc(doc);
      const f = doc.querySelector('form')!, out = (k: string) => text(f.querySelector(`[data-out="${k}"]`));
      const pick = (n: string, v: string) => { const el = f.querySelector<HTMLSelectElement>(`[name="${n}"]`)!; el.value = v; expect(el.value, v).toBe(v); el.dispatchEvent(new Ev('change', { bubbles: true })); };
      const capo = () => f.querySelector<HTMLElement>('[data-row="capo"]')!.hidden;
      expect([out('chords'), out('up'), out('down'), out('capo'), capo()], lang).toEqual(['A E F♯m D', '2', '10', '2', false]);
      pick('to', 'F');
      expect([out('chords'), out('up'), out('down'), capo()]).toEqual(['F C Dm B♭', '10', '2', true]);
      pick('to', 'G');
      expect([out('chords'), out('up'), out('down'), capo()]).toEqual(['G D Em C', '0', '0', true]);
      pick('to', 'A');
      // A minor song: the second list turns minor and keeps the distance.
      pick('from', 'Em');
      const to = f.querySelector<HTMLSelectElement>('[name=to]')!;
      expect([to.value, to.options.length, out('up'), out('chords')]).toEqual(['F#m', 12, '2', 'A E F♯m D']);
      pick('from', 'C');
      expect([to.value, out('up')]).toEqual(['D', '2']);
    }
  });
});
