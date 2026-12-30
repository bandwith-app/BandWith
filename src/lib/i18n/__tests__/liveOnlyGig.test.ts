/**
 * WORDS.md, "Live": the word is for the real gig only. A rehearsal says
 * rehearsal, and a screen or a sentence that serves both says neither
 * ("Ready to play", "while you play", "the band’s screens").
 *
 * A new phrase with "Live" fails here. If it is seen only at a gig, or it has
 * a twin for the rehearsal (lib/atRehearsal), add it to GIG below.
 */
import { describe, it, expect } from 'vitest';
import { loadAllDictionaries } from '@/test/dictionaries';

const DICTIONARIES = await loadAllDictionaries();

const SOURCES = import.meta.glob(['/src/**/*.{ts,tsx}', '!/src/**/__tests__/**', '!/src/**/*.test.{ts,tsx}', '!/src/lib/i18n/locales/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const IOS_TEXTS = import.meta.glob(['/ios/App/App/Info.plist', '/ios/App/App/*.lproj/InfoPlist.strings'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

/** Said only at a gig: the mode's name, and the sentences whose rehearsal twin is written beside them. */
const GIG = [
  'Live',
  'Open Live',
  'Exit Live',
  'Live: {title}',
  'Live · {date}',
  'Live · {date} · Show {time}',
  'Leave Live?',
  'Stay in Live',
  'Back to Live',
  'Back to Live?',
  'Reopen Live',
  'Live stopped on this screen',
  'In Live you follow the leader',
  'Live plays the setlist as it is saved. Without them, your changes stay here.',
  // Said on a setlist's Spares, the gig's list (366, the owner's drawing of Dec 30).
  'For when there’s time. Live doesn’t start them by itself.',
];

/** Music played live: another word, not the screen. */
const MUSIC = [
  'Applied to the net total on client quotes. Live shows may qualify for a reduced rate: check with your accountant',
  'Ceremony Live Music',
  'Additional 45-minute live performance set',
  'DJ music after the live band sets',
  'Sales tax depends on the state (and is often not charged on live performances). Set your local rate if it applies.',
  'Extra 45m Live Set',
  'Live Performance:',
  'Live music & night venue',
  'e.g. Live Funk, Soul & Disco Collective',
];

/** The app's history (What's new of releases already out) and the welcome card of the night on stage. */
const HISTORY = [
  'Before the gig it names what’s still missing, on the day it opens Live, after it says Mark paid.',
  'Each player reads their own part of a MusicXML score, and in Live it can follow the song.',
  'In Live, the admin taps Play: every screen counts in and follows the song. A setlist can have its own key for a song, and Play setlist runs through it before the gig.',
  'The new Live',
  'Every song has chords, lyrics and your own private notes. On stage, follow the leader in Live.',
];

const ALLOWED = new Set([...GIG, ...MUSIC, ...HISTORY]);

/** "BandWith Live" is the name of the Focus people have already made on their iPhone: the steps keep it. */
const saysLive = (s: string) => /\bLive\b/.test(s.replace(/BandWith Live/g, ''));

const CALL = /\bt\(\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g;
const unescape = (s: string) => s.replace(/\\(.)/g, '$1');

describe('"Live" is the real gig only', () => {
  it('no other t() phrase in the app says it', () => {
    const hits: string[] = [];
    for (const [file, text] of Object.entries(SOURCES)) {
      for (const m of text.matchAll(CALL)) {
        const key = unescape(m[1] ?? m[2]);
        if (saysLive(key) && !ALLOWED.has(key)) hits.push(`${file}: ${key}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it('no other dictionary key or translation says it', () => {
    const hits: string[] = [];
    for (const [lang, dict] of Object.entries(DICTIONARIES)) {
      for (const [key, value] of Object.entries(dict)) {
        if (ALLOWED.has(key.split('|')[0])) continue;
        if (saysLive(key) || saysLive(String(value))) hits.push(`${lang}: ${key} → ${value}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it('the iPhone’s permission questions don’t either', () => {
    expect(Object.keys(IOS_TEXTS).length).toBeGreaterThan(1);
    for (const [file, text] of Object.entries(IOS_TEXTS)) expect(saysLive(text), file).toBe(false);
  });

  it('the list above holds no phrase the app has dropped', () => {
    const app = Object.values(SOURCES).join('\n');
    const known = new Set(Object.values(DICTIONARIES).flatMap((d) => Object.keys(d)));
    const gone = [...ALLOWED].filter((key) => !known.has(key) && !app.includes(key));
    expect(gone).toEqual([]);
  });
});
