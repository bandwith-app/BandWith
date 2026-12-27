/**
 * The film's player: a poster and a button; the browser's own controls once it plays. On Home the file and the subtitles
 * are set only at the first play. A chapter starts the film there; ?t=<second>, from a search result, waits for play
 * (no browser starts a film with sound by itself).
 */
import { track } from '../core/track';

export function initFilm(root: ParentNode = document) {
  root.querySelectorAll<HTMLElement>('[data-film]').forEach((el) => {
    const v = el.querySelector('video')!, spot = el.dataset.film!;
    const asked = spot === 'film' ? Number(new URLSearchParams(location.search).get('t')) : 0;
    let from = asked > 0 ? asked : 0;

    // Before play there is one button, ours; without this script the browser's controls are the way in.
    v.controls = false;

    const load = () => {
      if (v.querySelector('source')) return;
      const s = document.createElement('source'), w = document.createElement('track');
      s.src = el.dataset.src!; s.type = 'video/mp4';
      w.kind = 'captions'; w.src = el.dataset.words!; w.srclang = document.documentElement.lang; w.label = el.dataset.wordsName!;
      w.default = el.dataset.cc !== undefined;
      v.append(s, w);
      v.load();
    };
    const play = (at?: number) => {
      load();
      v.controls = true;
      if (at) { if (v.readyState) v.currentTime = at; else v.addEventListener('loadedmetadata', () => { v.currentTime = at; }, { once: true }); }
      // Refused (a phone saving power): the controls are there, the button comes back.
      void v.play()?.catch(() => el.classList.remove('on'));
    };

    el.querySelector('button')!.addEventListener('click', () => { play(from); from = 0; v.focus({ preventScroll: true }); });
    v.addEventListener('play', () => { el.classList.add('on'); track('film_play', { spot }, `film_play ${spot}`); });
    v.addEventListener('ended', () => { track('film_complete', { spot }, `film_complete ${spot}`); });

    if (spot !== 'film') return;
    const list = [...document.querySelectorAll<HTMLButtonElement>('[data-film-t]')], at = list.map((b) => Number(b.dataset.filmT));
    list.forEach((b, k) => b.addEventListener('click', () => {
      from = 0;
      play(at[k]);
      const r = el.getBoundingClientRect();
      if (r.top < 0 || r.bottom > innerHeight) el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }));
    v.addEventListener('timeupdate', () => {
      const k = at.filter((t) => v.currentTime >= t).length - 1;
      list.forEach((b, n) => (n === k ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current')));
    });
  });
}
