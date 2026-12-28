import { describe, expect, it } from 'vitest';
import { analyzeSongList } from '../songListImport';

/**
 * Fifth walk: every walk found a new shape of list, so the shapes are built
 * here by the thousand, with a fixed seed. Each song must come out with exactly
 * the title, artist and key that went in, or be left unticked. All words invented.
 */
const TITLES = ['Paper Comet', 'Slow Orchard', 'Midnight Ferry', 'Leiser Hafen', 'Low Tide Letter', 'Salzwind', "Don't Wake the Harbor", '1979 Arrivals', '99 Paper Boats', '50 Ways Home', 'Kupfer', 'Cielo di Rame', 'Río Lento', 'Été Pâle', 'Set Me Adrift', 'Encore Une Fois', 'Thank You, Harbor', 'Part Time Lantern'];
const ARTISTS = ['The Tin Spoons', 'Die Laternen', 'Ivy Lane', 'Ada Brook', 'Los Faroles', 'Marco e i Fili'];
const NUMBERS: ((n: number) => string)[] = [() => '', (n) => `${n}. `, (n) => `${n}) `, (n) => `${n} - `, (n) => `${n} – `, (n) => `${String(n).padStart(2, '0')} - `, (n) => `${n}- `, () => '- ', () => '• '];
const SEPARATORS = [' - ', ' – ', ' | ', ', ', ';', '\t'];
/** How the list writes keys: written → as the app writes it. */
const KEY_STYLES: [string, string][][] = [
  [['(Am)', 'Am'], ['[G]', 'G'], ['(Bb)', 'Bb'], ['(F#m)', 'F#m'], ['(C major)', 'C']],
  [['(fis-Moll)', 'F#m'], ['(Es-Dur)', 'Eb'], ['(H)', 'B'], ['(d-Moll)', 'Dm'], ['(C-Dur)', 'C']],
  [['(Lam)', 'Am'], ['(Sib)', 'Bb'], ['(Do maggiore)', 'C'], ['(Fa#m)', 'F#m'], ['(Rem)', 'Dm']],
];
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
  songs: { title: string; artist?: string; key?: string }[];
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
  const lines: string[] = [];
  const headed = random() < 0.5;
  const songs = titles.map((title, i) => {
    if (headed && (i === 0 || (i % 4 === 0 && random() < 0.8))) lines.push(pick(sets));
    const artist = withArtists ? pick(ARTISTS) : undefined;
    const key = withKeys && random() < 0.8 ? pick(keys) : undefined;
    const time = withTimes && random() < 0.8 ? `${2 + Math.floor(random() * 4)}:${pick(['05', '40', '12'])}` : undefined;
    const tempo = withTempo && random() < 0.8 ? `${60 + Math.floor(random() * 120)} bpm` : undefined;
    let line = number(i + 1) + title + (artist ? separator + artist : '');
    const column = separator === ';' || separator === '\t';
    // The extras after the names, in either order.
    const tail = [time, tempo].filter(Boolean) as string[];
    if (random() < 0.5) tail.reverse();
    if (column) line += [key?.[0].slice(1, -1), ...tail].filter(Boolean).map((c) => separator + c).join('');
    else {
      if (key) line += ` ${key[0]}`;
      for (const x of tail) line += (x.includes('bpm') ? pick([', ', ' - ', ' ']) : ' ') + x;
    }
    lines.push(line);
    return { title, ...(artist ? { artist } : {}), ...(key ? { key: key[1] } : {}) };
  });
  return { text: lines.join('\n'), songs };
}

/** A German list says so somewhere: without an H, -Dur or -Moll, "H" and "B" are not in it. */
describe('lists made by the thousand', () => {
  const made = Array.from({ length: 4000 }, make);
  it('come out as they went in, or unticked', () => {
    const wrong: { text: string; expected: unknown; got: unknown }[] = [];
    for (const { text, songs } of made) {
      const got = analyzeSongList(text).songs.map((s) => ({ title: s.title, ...(s.artist ? { artist: s.artist } : {}), ...(s.key ? { key: s.key } : {}), ...(s.doubt ? { doubt: true } : {}) }));
      const ticked = got.filter((g) => !g.doubt);
      const ok = got.length === songs.length && got.every((g, i) => g.doubt || JSON.stringify(g) === JSON.stringify(songs[i])) && ticked.length * 2 >= songs.length;
      if (!ok) wrong.push({ text, expected: songs, got });
    }
    // The shortest ones say the most.
    wrong.sort((a, b) => a.text.length - b.text.length);
    expect({ count: wrong.length, first: wrong.slice(0, 4) }).toEqual({ count: 0, first: [] });
  }, 30_000);
});
