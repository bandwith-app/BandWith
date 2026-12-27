/**
 * The three-minute film, "One gig, start to finish": its files, its chapters and every word it says.
 * It is in two places: on Home, inside "One gig, start to finish" (content/home.ts), and on its own page, /film/
 * (content/filmPage.ts), the one search engines show as a video. Our own file, no YouTube player: no cookies, nobody
 * else's videos at the end. Nothing heavy is loaded before somebody presses play (ui/film.ts).
 *
 * A language gets its own voice when its file is there: add it to VOICES. Until then it hears the English one, with
 * its own subtitles on. A new cut is a new file name: browsers keep the old one.
 */
import type { Lang } from '../i18n/langs';
import { esc } from './guides/parts';

export const FILM_SECONDS = 180;
/** The day it goes online with the site (VideoObject uploadDate). */
export const FILM_DAY = '2026-12-27';
export const VOICES: Lang[] = ['en', 'it', 'es'];
/** The film on BandWith’s own YouTube channel (@bandwithfun), by language. */
export const FILM_YOUTUBE: Partial<Record<Lang, string>> = { en: 'I0sMaUBY8GU' };

export type Chapter = { at: number; name: string; slug: string; says: string[] };
export const OPENING = [
  'It’s Saturday, and your band’s got a wedding.',
  'But the details? Scattered across five apps…',
  'and on stage, nobody’s on the same page.',
  'BandWith puts it all in one app.',
  'So let’s follow one gig, from start to finish.',
];
export const CHAPTERS: Chapter[] = [
  { at: 18, name: 'Book the gig', slug: 'quotes-contracts', says: [
    'A couple wants your band. Write the quote on one page: everyone’s fee is already in.',
    'Pick the date, and see how many of you are free.',
    'Everyone’s asked to keep that day free. They answer right from Home.',
    'The client says yes from a link. No account, no app, no hassle.',
    'And what’s next? Home tells you. Confirm the gig.',
  ] },
  { at: 48, name: 'The band', slug: 'people', says: [
    'Everyone says “I’m in” with a single tap. Done.',
    'The whole gig is on one page: times, setlist, and your own fee. Just yours.',
    'Drummer can’t make it? No panic. Ask a sub, right from the gig.',
    'The sub says yes, and gets the whole gig sheet, instantly.',
  ] },
  { at: 72, name: 'Rehearse', slug: 'rehearsals-polls', says: [
    'Need a rehearsal? Send a quick poll. Everyone votes, right from Home.',
    'And notes sit right on the exact line that needs work.',
  ] },
  { at: 86, name: 'Songs', slug: 'songs', says: [
    'Got a whole song list? Bring it all in at once.',
    'The band’s songs, and songs that are only yours. All in one place.',
    'Open one, and read it your way: words and chords, the chart, or your own part of the score.',
    'New key for the singer? Change it just for this set. The whole band gets it.',
    'And your pencil? Scribble away. Only you see it.',
  ] },
  { at: 118, name: 'Showtime', slug: 'stage', says: [
    'No signal at the venue? The gig and the songs still open.',
    'Set it up once, and calls stay quiet while you play.',
    'Then the leader taps Play…',
    'and the whole band starts together. Same count. Same beat.',
    'Lyrics and chords follow along with the song,',
    'and the next chord? Always right there.',
  ] },
  { at: 150, name: 'Payday', slug: 'money', says: [
    'After the gig, ask for the balance, and mark it paid when it’s in.',
    'Pay your band, and mark every share as sent.',
    'Each musician sees their own, and confirms it’s arrived.',
    'BandWith. Your band, in sync. Free to start, on the App Store, Google Play, and bandwith.fun.',
  ] },
];

const DIR = '/videos/film';
const voiceOf = (lang: Lang): Lang => (VOICES.includes(lang) ? lang : 'en');
export const filmFile = (lang: Lang) => `${DIR}/one-gig-${voiceOf(lang)}.mp4`;
export const filmPoster = (lang: Lang) => `${DIR}/one-gig-${voiceOf(lang)}.webp`;
export const filmThumb = (lang: Lang) => `${DIR}/one-gig-${voiceOf(lang)}.jpg`;
export const filmWords = (lang: Lang) => `${DIR}/one-gig.${lang}.vtt`;
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

const ALT = 'The film: one wedding gig in BandWith, from the quote to the last payment';
/** The film's frame. `spot` says where it was played from; the files are filled in for each language (fillFilm). */
export const filmFrame = (spot: 'home' | 'film') =>
  `<div class="flm" data-film="${spot}"><video playsinline preload="none" width="1600" height="900" aria-label="${esc(ALT)}"${spot === 'film' ? ' controls' : ''}></video>` +
  `<button class="btn big flm-p" type="button"><i data-i="play"></i><span>Play the film, 3 min</span></button></div>`;

/** Writes the page's own files into the frame: on its page they are in the HTML, elsewhere they wait for play. */
export function fillFilm(doc: Document, lang: Lang, langName: string) {
  doc.querySelectorAll<HTMLElement>('[data-film]').forEach((el) => {
    const v = el.querySelector('video')!;
    v.setAttribute('poster', filmPoster(lang));
    el.dataset.src = filmFile(lang);
    el.dataset.words = filmWords(lang);
    el.dataset.wordsName = langName;
    // Another language's voice: the subtitles are on from the start.
    if (voiceOf(lang) !== lang) el.dataset.cc = '';
    if (el.dataset.film === 'film') v.innerHTML = `<source src="${filmFile(lang)}" type="video/mp4"><track kind="captions" src="${filmWords(lang)}" srclang="${lang}" label="${langName}"${voiceOf(lang) !== lang ? ' default' : ''}>`;
  });
}
