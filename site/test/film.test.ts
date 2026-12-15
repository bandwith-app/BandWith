/**
 * The 3-minute film on Home (the new home, 12-11): the site's own file, the
 * same cut as on YouTube. Nothing heavy before play: the page carries a poster
 * and an empty <video preload="none">; the script sets the file and the
 * subtitles in the page's language only when the visitor presses play
 * (look3d/home-more.ts). Play is a button: the film plays in the page, nothing
 * else opens. Without the script a line under the film links to it on YouTube. Six chapters, each inside the film, each with its tool's page.
 */
import { describe, expect, it as test } from 'vitest';
import { JSDOM } from 'jsdom';
import { existsSync, readFileSync, statSync } from 'fs';
import path from 'path';
import { englishPage } from '../tools/pages';
import { finalizePage } from '../tools/i18n';
import { CHAPTERS, FILM_END, FILM_YT } from '../src/content/homeData';
import { CHANNELS } from '../src/content/features';

const PUBLIC = path.resolve(__dirname, '../public');
const REL = 'index.html';
const page = (lang: 'en' | 'it' | 'es') => new JSDOM(finalizePage(englishPage(REL), REL, lang)).window.document;
const cues = (f: string) => readFileSync(path.join(PUBLIC, f), 'utf8').match(/^\d\d:\d\d:\d\d\.\d{3} --> \d\d:\d\d:\d\d\.\d{3}/gm) ?? [];

describe('the film on Home', () => {
  for (const lang of ['en', 'it', 'es'] as const) {
    test(`${lang}: a poster, no file before play, six chapters, the YouTube link for readers without the script`, () => {
      const doc = page(lang);
      const v = doc.querySelector<HTMLVideoElement>('#film video')!;
      expect(v.getAttribute('preload')).toBe('none');
      expect(v.getAttribute('src')).toBeNull();
      expect(v.querySelector('source, track')).toBeNull();
      expect(doc.querySelector('#film iframe')).toBeNull();
      const poster = v.getAttribute('poster')!;
      expect(existsSync(path.join(PUBLIC, poster)), poster).toBe(true);
      expect(statSync(path.join(PUBLIC, poster)).size).toBeLessThan(60_000);
      expect(v.getAttribute('aria-label')).toBeTruthy();
      // 12-11 (owner): play is a button, never a link: with a link, the film also opened on YouTube in a new tab
      const play = doc.querySelector('#vplay')!;
      expect(play.tagName).toBe('BUTTON');
      expect(play.getAttribute('type')).toBe('button');
      expect(doc.querySelectorAll('#film a[href*="youtu"]:not(noscript a)')).toHaveLength(0);
      const ns = new JSDOM(`<body>${doc.querySelector('#film noscript')!.innerHTML}</body>`).window.document;
      const yt = new URL(ns.querySelector<HTMLAnchorElement>('a')!.href);
      expect(yt.hostname).toBe('www.youtube.com');
      expect(yt.searchParams.get('v')).toBe(FILM_YT);
      expect(ns.querySelector('a')!.textContent!.trim().length).toBeGreaterThan(8);
      const ch = [...doc.querySelectorAll('#chap > li')];
      expect(ch).toHaveLength(6);
      ch.forEach((li, i) => expect(li.querySelector('a')!.getAttribute('href')).toBe(`${lang === 'en' ? '' : `/${lang}`}/features/${CHAPTERS[i][2]}/`));
    });
  }

  test('the chapters are in order, inside the film, each on a tool that exists', () => {
    const t = CHAPTERS.map((c) => c[0]);
    expect([...t].sort((a, b) => a - b)).toEqual(t);
    expect(Math.max(...t)).toBeLessThan(FILM_END);
    for (const c of CHAPTERS) expect(CHANNELS.some((x) => x.slug === c[2]), c[2]).toBe(true);
  });

  test('the file and the subtitles in every language of the site, on the same timings', () => {
    expect(existsSync(path.join(PUBLIC, 'videos/film/one-gig.mp4'))).toBe(true);
    const en = cues('videos/film/one-gig.en.vtt');
    expect(en.length).toBeGreaterThan(20);
    for (const l of ['it', 'es']) expect(cues(`videos/film/one-gig.${l}.vtt`), l).toEqual(en);
    // 12-11: the film with the new closing line ("Free to start", v7): its file, and the last subtitle held to the end of the voice
    expect(statSync(path.join(PUBLIC, 'videos/film/one-gig.mp4')).size).toBe(15_979_385);
    expect(en.at(-1)).toBe('00:02:58.010 --> 00:03:03.500');
    const script = readFileSync(path.resolve(__dirname, '../src/look3d/home-more.ts'), 'utf8');
    expect(script).toContain("'/videos/film/one-gig.mp4'");
    expect(script).toContain('`/videos/film/one-gig.${LANG}.vtt`');
  });
});

describe('the film in search results', () => {
  test('Home describes it as a VideoObject: the file, its poster, its length and its chapters', () => {
    for (const lang of ['en', 'it', 'es'] as const) {
      const doc = page(lang);
      const graph = JSON.parse(doc.querySelector('script[type="application/ld+json"]')!.textContent!)['@graph'] as Record<string, unknown>[];
      const film = graph.find((n) => n['@type'] === 'VideoObject')!;
      expect(film, lang).toBeTruthy();
      expect(film.name).toBeTruthy();
      expect(film.description).toBe(doc.querySelector('#film video')!.getAttribute('aria-label'));
      expect(film.contentUrl).toBe('https://bandwith.fun/videos/film/one-gig.mp4');
      expect(film.embedUrl).toBe(`https://www.youtube.com/embed/${FILM_YT}`);
      expect(film.duration).toMatch(/^PT3M\d+S$/);
      expect(film.uploadDate).toMatch(/^\d{4}-\d\d-\d\d/);
      for (const u of film.thumbnailUrl as string[]) expect(existsSync(path.join(PUBLIC, new URL(u).pathname)), u).toBe(true);
      expect((film.hasPart as unknown[]).length).toBe(6);
    }
  });
  test('the other pages have no film', () => {
    const doc = new JSDOM(finalizePage(englishPage('faq/index.html'), 'faq/index.html', 'en')).window.document;
    expect(doc.querySelector('script[type="application/ld+json"]')!.textContent).not.toContain('VideoObject');
  });
});

describe('a chapter link from search', () => {
  test('?t=<second> starts the film there (the Clip urls in the VideoObject)', () => {
    const script = readFileSync(path.resolve(__dirname, '../src/look3d/home-more.ts'), 'utf8');
    expect(script).toMatch(/URLSearchParams\(location\.search\)\.get\('t'\)/);
    expect(script).toMatch(/currentTime = t0/);
  });
});

describe('the film on YouTube is the current cut', () => {
  // LGzhzEnhfZ4 is the 12-05 v5 upload, which still closes on "FREE BETA" (on screen and in its subtitles).
  test('Home links the v7 upload, never the beta cut', () => {
    expect(FILM_YT).not.toBe('LGzhzEnhfZ4');
    expect(readFileSync(path.resolve(__dirname, '../index.html'), 'utf8')).not.toContain('LGzhzEnhfZ4');
  });
});
