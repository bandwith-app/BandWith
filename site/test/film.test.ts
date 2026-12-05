/**
 * The 3-minute film on Home, hosted on YouTube: the page itself carries only a lazy poster (no player, nothing from
 * YouTube before play), one video id everywhere, six chapters inside the film's length, a youtube-nocookie player
 * with subtitles on in the page's language once the visitor asks for it.
 */
import { describe, expect, it as test } from 'vitest';
import { JSDOM } from 'jsdom';
import { existsSync, statSync } from 'fs';
import path from 'path';
import { englishPage } from '../tools/pages';
import { finalizePage } from '../tools/i18n';
import { FILM_YT_PLACEHOLDER, filmEmbedSrc, filmVideoId, initFilm } from '../src/ui/film';

const PUBLIC = path.resolve(__dirname, '../public');
const REL = 'index.html';
const LEN_S = 183;
const YT_ID = /^[A-Za-z0-9_-]{11}$/;

const page = (lang: 'en' | 'it' | 'es') => new JSDOM(finalizePage(englishPage(REL), REL, lang)).window.document;

describe('the film on Home', () => {
  for (const lang of ['en', 'it', 'es'] as const) {
    test(`${lang}: a lazy poster, one video id, six chapters, the hero link`, () => {
      const doc = page(lang);
      const fig = doc.querySelector<HTMLElement>('#film [data-film]')!;
      expect(fig, '#film [data-film]').not.toBeNull();
      // nothing heavy before play: no player in the page, only a lazy poster
      expect(doc.querySelector('#film video, #film iframe')).toBeNull();
      const poster = fig.querySelector<HTMLImageElement>('img.film__poster')!;
      expect(poster.getAttribute('loading')).toBe('lazy');
      const files = [poster.getAttribute('src')!, ...poster.getAttribute('srcset')!.split(',').map((s: string) => s.trim().split(' ')[0])];
      for (const u of files) expect(existsSync(path.join(PUBLIC, u)), u).toBe(true);
      expect(statSync(path.join(PUBLIC, poster.getAttribute('src')!)).size).toBeLessThan(40_000);
      // one video id (the placeholder until the film is on YouTube), the same in every link
      const id = fig.dataset.filmYt!;
      expect(id === FILM_YT_PLACEHOLDER || YT_ID.test(id), id).toBe(true);
      const links = [...fig.querySelectorAll<HTMLAnchorElement>('a[href*="youtube"]')];
      expect(links).toHaveLength(7);
      for (const a of links) expect(new URL(a.href).searchParams.get('v')).toBe(id);
      // and one slot each for the Italian and Spanish films
      for (const [k, ph] of [['filmYtIt', 'FILM_YT_ID_IT'], ['filmYtEs', 'FILM_YT_ID_ES']] as const) {
        const v = fig.dataset[k]!;
        expect(v === ph || YT_ID.test(v), v).toBe(true);
      }
      // six chapters, in order, inside the film, each link at its own second
      const chapters = [...fig.querySelectorAll<HTMLAnchorElement>('[data-film-t]')];
      const t = chapters.map((a) => Number(a.dataset.filmT));
      expect(t).toHaveLength(6);
      expect([...t].sort((a, b) => a - b)).toEqual(t);
      expect(Math.max(...t)).toBeLessThan(LEN_S);
      chapters.forEach((a, i) => expect(new URL(a.href).searchParams.get('t')).toBe(`${t[i]}s`));
      // the hero points to it
      expect(doc.querySelector('.hero a[data-film-link][href$="#film"]')).not.toBeNull();
    });
  }

  test('the player: youtube-nocookie, autoplay on the click, subtitles on in the page language, the chapter second', () => {
    const u = new URL(filmEmbedSrc('abcdefghijk', 'it', 130));
    expect(u.origin).toBe('https://www.youtube-nocookie.com');
    expect(u.pathname).toBe('/embed/abcdefghijk');
    expect(Object.fromEntries(u.searchParams)).toMatchObject({ autoplay: '1', cc_load_policy: '1', cc_lang_pref: 'it', hl: 'it', rel: '0', start: '130' });
    expect(new URL(filmEmbedSrc('abcdefghijk', 'en')).searchParams.has('start')).toBe(false);
  });

  test('which film: the page language’s own once it is on YouTube, else the English one', () => {
    const fig = page('en').querySelector<HTMLElement>('[data-film]')!;
    fig.dataset.filmYt = 'englishfilm';
    fig.dataset.filmYtIt = 'italianfilm';
    fig.dataset.filmYtEs = 'FILM_YT_ID_ES';
    expect(filmVideoId(fig, 'en')).toBe('englishfilm');
    expect(filmVideoId(fig, 'it')).toBe('italianfilm');
    expect(filmVideoId(fig, 'es')).toBe('englishfilm');
    fig.dataset.filmYt = FILM_YT_PLACEHOLDER;
    expect(filmVideoId(fig, 'es')).toBeNull();
    expect(filmVideoId(fig, 'it')).toBe('italianfilm');
  });

  test('a click on play or on a chapter puts the player in place of the poster', () => {
    const doc = page('en');
    const fig = doc.querySelector<HTMLElement>('[data-film]')!;
    fig.dataset.filmYt = 'abcdefghijk';
    const win = doc.defaultView!;
    const g = globalThis as unknown as { document: Document };
    const before = g.document;
    g.document = doc;
    try {
      initFilm(fig);
      fig.querySelector<HTMLAnchorElement>('[data-film-play]')!.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
      const player = fig.querySelector('iframe.film__yt')!;
      expect(player).not.toBeNull();
      expect(fig.classList.contains('is-playing')).toBe(true);
      expect(player.getAttribute('title')).toBe(fig.getAttribute('aria-label'));
      const showtime = fig.querySelector<HTMLAnchorElement>('[data-film-t="130"]')!;
      const click = new win.MouseEvent('click', { bubbles: true, cancelable: true });
      showtime.dispatchEvent(click);
      expect(click.defaultPrevented).toBe(true);
      expect(fig.querySelectorAll('iframe')).toHaveLength(1);
      expect(new URL(player.getAttribute('src')!).searchParams.get('start')).toBe('130');
      expect(showtime.getAttribute('aria-current')).toBe('true');
    } finally {
      g.document = before;
    }
  });

  test('with the placeholder id the links are left alone (no player to load yet)', () => {
    const doc = page('en');
    const fig = doc.querySelector<HTMLElement>('[data-film]')!;
    fig.dataset.filmYt = FILM_YT_PLACEHOLDER;
    initFilm(fig);
    const click = new doc.defaultView!.MouseEvent('click', { bubbles: true, cancelable: true });
    fig.querySelector('[data-film-play]')!.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(false);
    expect(fig.querySelector('iframe')).toBeNull();
  });
});
