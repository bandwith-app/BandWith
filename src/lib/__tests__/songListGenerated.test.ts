import { describe, expect, it } from 'vitest';
import { analyzeSongList } from '../songListImport';

/**
 * Fifth walk: every walk found a new shape of list, so the shapes are built
 * here by the thousand, with a fixed seed. Each song must come out with exactly
 * the title, artist and key that went in, or be left unticked. All words invented.
 */
const TITLES = ['Paper Comet', 'Slow Orchard', 'Midnight Ferry', 'Leiser Hafen', 'Low Tide Letter', 'Salzwind', "Don't Wake the Harbor", '1979 Arrivals', '99 Paper Boats', '50 Ways Home', 'Kupfer', 'Cielo di Rame', 'Río Lento', 'Été Pâle', 'Set Me Adrift', 'Encore Une Fois', 'Thank You, Harbor', 'Part Time Lantern',
  // Real ones that look like a number, a note or a bracket: they stay whole (walk 6).
  '99 Luftballons', '7 Rings', '1979', '22', 'Symphony No. 5', 'Sol', 'La Vie en Rose', "(I Can't Get No) Satisfaction", "Summer of '69", 'Route (66)', '#1 Crush'];
const ARTISTS = ['The Tin Spoons', 'Die Laternen', 'Ivy Lane', 'Ada Brook', 'Los Faroles', 'Marco e i Fili'];
const NUMBERS: ((n: number) => string)[] = [() => '', (n) => `${n}. `, (n) => `${n}) `, (n) => `${n} - `, (n) => `${n} – `, (n) => `${String(n).padStart(2, '0')} - `, (n) => `${n}- `, () => '- ', () => '• ', (n) => `#${n} `, (n) => `(${n}) `, (n) => `${[...String(n)].map((d) => `${d}\ufe0f\u20e3`).join('')} `];
const SEPARATORS = [' - ', ' – ', ' | ', ', ', ';', '\t'];
/** How the list writes keys: written → as the app writes it. */
const KEY_STYLES: [string, string][][] = [
  [['(Am)', 'Am'], ['[G]', 'G'], ['(Bb)', 'Bb'], ['(F#m)', 'F#m'], ['(C major)', 'C']],
  [['(fis-Moll)', 'F#m'], ['(Es-Dur)', 'Eb'], ['(H)', 'B'], ['(d-Moll)', 'Dm'], ['(C-Dur)', 'C']],
  [['(Lam)', 'Am'], ['(Sib)', 'Bb'], ['(Do maggiore)', 'C'], ['(Fa#m)', 'F#m'], ['(Rem)', 'Dm'], ['(La mineur)', 'Am']],
  [['[D]', 'D'], ['- tom: G', 'G'], ['- key of D', 'D'], ['- tono: Re', 'D'], ['- Tonart: d-Moll', 'Dm'], ['- ton: Sol', 'G'], ['- tonalidad: La menor', 'Am']],
];
/** Ways a length and a tempo are written. */
const TIMES: ((m: number, s: string) => string)[] = [(m, s) => `${m}:${s}`, (m, s) => `${m}'${s}"`, (m, s) => `${m}'${s}`, (m, s) => `${m} min ${s}`, (m, s) => `${m}\u2032${s}\u2033`, (m, s) => `${m} Min. ${s}`, (m, s) => `[${m}:${s}]`];
const TEMPOS: ((n: number) => string)[] = [(n) => `${n} bpm`, (n) => `(bpm ${n})`, (n) => `\u2669=${n}`, (n) => `[${n}]`, (n) => `(tempo ${n})`, (n) => `bpm ${n}`];
/** Decoration around a line's words. */
const EMOJI = ['', '', '', '\u{1F3B5} ', '\u{1F525}', '\u{1F3B8}\u{1F3B8} '];
const SETS = [
  ['Set 1', 'Set 2', 'First set', 'Second Set', 'SET ONE', 'Encore', 'Encores'],
  ['Primo set', 'Secondo set', 'Prima parte', 'Secondo tempo', 'Bis', 'Terzo blocco'],
  ['Primer pase', 'Segundo pase', 'Segunda entrada', 'Primera parte', 'Tercer pase', 'Cuarta tanda', 'Bises'],
  ['Première partie', 'Deuxième set', '2e partie', 'Quatrième partie', 'Rappel', 'Troisième passage'],
  ['Erstes Set', 'Teil 2', 'Zweiter Durchgang', '1. Block', 'Vierte Runde', 'Zugabe'],
  ['Primeira entrada', 'Segunda entrada', 'Primeira parte', 'Quarta entrada', 'Terceiro bloco', 'Bis'],
];

let seed = 20261228;
const random = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = <T,>(list: T[]) => list[Math.floor(random() * list.length)];
const some = <T,>(list: T[], n: number) => [...list].map((v) => [random(), v] as const).sort((a, b) => a[0] - b[0]).slice(0, n).map(([, v]) => v);

interface Made {
  text: string;
  songs: { title: string; artist?: string; key?: string; bpm?: number; duration?: number }[];
}

function make(): Made {
  const number = pick(NUMBERS);
  const separator = pick(SEPARATORS);
  const keys = pick(KEY_STYLES);
  const sets = pick(SETS);
  const count = 3 + Math.floor(random() * 10);
  const titles = some(TITLES.filter((t) => !(separator === ', ' && t.includes(','))), count);
  // Commas and columns are the list's shape: every line has an artist there.
  const always = separator === ', ' || separator === ';' || separator === '\t';
  const withArtists = always || random() < 0.7;
  const withKeys = random() < 0.6;
  const withTimes = random() < 0.4;
  const withTempo = random() < 0.3;
  const writeTime = pick(TIMES);
  const writeTempo = pick(TEMPOS);
  const decoration = pick(EMOJI).trim();
  const lines: string[] = [];
  const headed = random() < 0.5;
  const songs = titles.map((title, i) => {
    if (headed && (i === 0 || (i % 4 === 0 && random() < 0.8))) lines.push(pick(sets));
    const artist = withArtists ? pick(ARTISTS) : undefined;
    const key = withKeys && random() < 0.8 ? pick(keys) : undefined;
    const minutes = 2 + Math.floor(random() * 4);
    const seconds = pick(['05', '40', '12']);
    const beats = 60 + Math.floor(random() * 120);
    const column = separator === ';' || separator === '\t';
    const time = withTimes && random() < 0.8 ? writeTime(minutes, seconds) : undefined;
    const tempo = withTempo && random() < 0.8 ? writeTempo(beats) : undefined;
    let line = number(i + 1) + (decoration ? `${decoration} ` : '') + title + (artist ? separator + artist : '');
    // The extras after the names, in either order.
    const tail = [time, tempo].filter(Boolean) as string[];
    if (random() < 0.5) tail.reverse();
    // In a column of its own a key or a number needs no bracket.
    const cell = (x: string) => x.replace(/^[([](.*)[)\]]$/, '$1').replace(/^- /, '');
    if (column) line += [key?.[0], ...tail].filter(Boolean).map((c) => separator + cell(c!)).join('');
    else {
      if (key) line += ` ${key[0]}`;
      for (const x of tail) line += (x.endsWith(' bpm') || x.startsWith('bpm') ? pick([', ', ' - ', ' ']) : ' ') + x;
    }
    if (decoration && random() < 0.5) line += ` ${decoration}`;
    lines.push(line);
    return { title, ...(artist ? { artist } : {}), ...(key ? { key: key[1] } : {}), ...(tempo ? { bpm: beats } : {}), ...(time ? { duration: minutes * 60 + Number(seconds) } : {}) };
  });
  return { text: lines.join('\n'), songs };
}

/** A German list says so somewhere: without an H, -Dur or -Moll, "H" and "B" are not in it. */
describe('lists made by the thousand', () => {
  const made = Array.from({ length: 4000 }, make);
  it('come out as they went in, or unticked', () => {
    const wrong: { text: string; expected: unknown; got: unknown }[] = [];
    for (const { text, songs } of made) {
      const got = analyzeSongList(text).songs.map((s) => ({ title: s.title, ...(s.artist ? { artist: s.artist } : {}), ...(s.key ? { key: s.key } : {}), ...(s.bpm ? { bpm: s.bpm } : {}), ...(s.duration ? { duration: s.duration } : {}), ...(s.doubt ? { doubt: true } : {}) }));
      const ticked = got.filter((g) => !g.doubt);
      const ok = got.length === songs.length && got.every((g, i) => g.doubt || JSON.stringify(g) === JSON.stringify(songs[i])) && ticked.length * 2 >= songs.length;
      if (!ok) wrong.push({ text, expected: songs, got });
    }
    // The shortest ones say the most.
    wrong.sort((a, b) => a.text.length - b.text.length);
    expect({ count: wrong.length, first: wrong.slice(0, 4) }).toEqual({ count: 0, first: [] });
  }, 30_000);
});
