/**
 * The film (content/film.ts): on Home and on its own page, in every language. Nothing heavy before play, our own file,
 * the subtitles of the language, chapters inside the film, and the data that shows it as a video in search.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHAPTERS, FILM_SECONDS, OPENING, VOICES, filmFile, filmPoster, filmThumb, filmWords } from '../src/content/film';
import { CHANNELS } from '../src/content/features';
import { LANGS, type Lang } from '../src/i18n/langs';
import { initFilm } from '../src/ui/film';
import { SITE_ROOT, englishPage } from '../tools/pages';
import { finalizePage } from '../tools/i18n';

const PUBLIC = path.join(SITE_ROOT, 'public');
const doc = (rel: string, lang: Lang) => new JSDOM(finalizePage(englishPage(rel), rel, lang)).window.document;
const FILM = 'film/index.html';
const vtt = (l: Lang) => readFileSync(path.join(PUBLIC, filmWords(l)), 'utf8');
const seconds = (x: string) => x.split(':').reduce((a, b) => a * 60 + Number(b), 0);
const flat = (s: string) => s.replace(/\s+/g, ' ').trim();

describe('the film’s files', () => {
  it('each language has its film, its picture, light enough, and its subtitles', () => {
    for (const l of LANGS) {
      for (const f of [filmFile(l), filmPoster(l), filmThumb(l), filmWords(l)]) expect(existsSync(path.join(PUBLIC, f)), f).toBe(true);
      expect(statSync(path.join(PUBLIC, filmFile(l))).size).toBeLessThan(24_000_000);
      expect(statSync(path.join(PUBLIC, filmPoster(l))).size).toBeLessThan(80_000);
    }
  });
  it('subtitles in order, inside the film, long enough to read, and the same words as the page', () => {
    for (const l of LANGS) {
      const cues = vtt(l).split('\n\n').slice(1).filter(Boolean).map((b) => { const [t, ...x] = b.split('\n'); const [a, z] = t.split(' --> ').map(seconds); return { a, z, x: flat(x.join(' ')) }; });
      cues.forEach((c, i) => { expect(c.z, c.x).toBeGreaterThan(c.a + 0.9); if (i) expect(c.a, c.x).toBeGreaterThanOrEqual(cues[i - 1].z - 0.001); });
      expect(cues.at(-1)!.z).toBeLessThanOrEqual(FILM_SECONDS);
      const page = [...doc(FILM, l).querySelectorAll('.flw p')].map((p) => flat(p.textContent!)).join(' ');
      expect(cues.map((c) => c.x).join(' '), l).toBe(page);
    }
  });
  it('the chapters are in order, inside the film, each with a page of the app', () => {
    const at = CHAPTERS.map((c) => c.at);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(at.at(-1)!).toBeLessThan(FILM_SECONDS);
    for (const c of CHAPTERS) expect(CHANNELS.some((x) => x.slug === c.slug), c.slug).toBe(true);
  });
});

describe('the film on the pages', () => {
  it.each(LANGS)('%s: Home asks for nothing but the picture before play, and leads to the film’s page', (l) => {
    const el = doc('index.html', l).querySelector<HTMLElement>('#new [data-film="home"]')!, v = el.querySelector('video')!;
    expect(v.getAttribute('preload')).toBe('none');
    expect(v.querySelector('source, track')).toBeNull();
    expect(v.hasAttribute('src')).toBe(false);
    expect([el.dataset.src, el.dataset.words, v.getAttribute('poster')]).toEqual([filmFile(l), filmWords(l), filmPoster(l)]);
    expect(el.dataset.cc !== undefined).toBe(!VOICES.includes(l));
    expect(doc('index.html', l).querySelector(`#new a[href="${l === 'en' ? '' : `/${l}`}/film/"]`)).not.toBeNull();
  });
  it.each(LANGS)('%s: its page plays without the script, and tells search engines what it is', (l) => {
    const d = doc(FILM, l), v = d.querySelector('main video')!;
    expect(v.hasAttribute('controls')).toBe(true);
    expect(v.getAttribute('preload')).toBe('none');
    expect(v.querySelector('source')!.getAttribute('src')).toBe(filmFile(l));
    expect(v.querySelector('track')!.getAttribute('srclang')).toBe(l);
    expect(d.querySelectorAll('[data-film-t]')).toHaveLength(6);
    const graph = JSON.parse(d.querySelector('script[type="application/ld+json"]')!.textContent!)['@graph'] as Record<string, unknown>[];
    const o = graph.find((n) => n['@type'] === 'VideoObject')!;
    expect(o).toMatchObject({ duration: 'PT3M0S', contentUrl: `https://bandwith.fun${filmFile(l)}`, thumbnailUrl: [`https://bandwith.fun${filmThumb(l)}`] });
    expect((o.hasPart as unknown[]).length).toBe(6);
    expect(o.transcript).toBe([...d.querySelectorAll('.flw p')].map((p) => flat(p.textContent!)).join(' '));
  });
  it('the opening and every chapter are on the page', () => {
    expect(doc(FILM, 'en').querySelectorAll('.flw p')).toHaveLength(OPENING.length + CHAPTERS.reduce((n, c) => n + c.says.length, 0));
  });
});

describe('the player', () => {
  const play = vi.fn(() => Promise.resolve());
  beforeEach(() => { vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(play); vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {}); Element.prototype.scrollIntoView = vi.fn(); });
  afterEach(() => { vi.restoreAllMocks(); play.mockClear(); document.body.innerHTML = ''; });
  const put = (rel: string, sel: string) => { const d = doc(rel, 'it'); document.body.innerHTML = [...d.querySelectorAll(sel)].map((e) => e.outerHTML).join(''); initFilm(); return document.querySelector('video')!; };

  it('Home: the file and the subtitles come with the first play, once', () => {
    const v = put('index.html', '[data-film]'), b = document.querySelector('button')!;
    expect(v.querySelector('source')).toBeNull();
    b.click(); b.click();
    expect(v.querySelectorAll('source')).toHaveLength(1);
    expect(v.querySelector('track')!.getAttribute('src')).toBe(filmWords('it'));
    expect(v.controls).toBe(true);
    expect(play).toHaveBeenCalledTimes(2);
  });
  it('its page: one play button until it plays; a chapter starts there and is marked', () => {
    const v = put(FILM, '.flp');
    expect(v.controls).toBe(false);
    document.querySelectorAll<HTMLElement>('[data-film-t]')[2].click();
    v.dispatchEvent(new Event('loadedmetadata'));
    expect(v.currentTime).toBe(CHAPTERS[2].at);
    v.dispatchEvent(new Event('play'));
    v.dispatchEvent(new Event('timeupdate'));
    expect(v.closest('.flm')!.classList.contains('on')).toBe(true);
    expect([...document.querySelectorAll('[aria-current]')].map((e) => e.getAttribute('data-film-t'))).toEqual([String(CHAPTERS[2].at)]);
  });
});
