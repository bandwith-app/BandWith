/**
 * The 3-minute film on Home ("One gig, start to finish"), hosted on YouTube. The page loads only a small poster
 * (lazy): nothing from YouTube until the visitor asks for the film with the lime button, a chapter, or "Watch the
 * 3-minute film" in the hero (which also scrolls here). Then a youtube-nocookie player takes the poster's place,
 * playing with subtitles on in the page's language (English when YouTube has no track in it). /it/ and /es/ play
 * their own dubbed film once it is on YouTube (data-film-yt-it / -es), the English one until then. Without
 * JavaScript the same links open the English film on YouTube, at the chapter's second.
 */
export const FILM_YT_PLACEHOLDER = 'FILM_YT_ID';
const YT_ID = /^[A-Za-z0-9_-]{11}$/;

/** the film in the page's language when it is on YouTube, else the English one (its subtitles follow the page) */
export function filmVideoId(root: HTMLElement, lang: string): string | null {
  const own = lang === 'it' ? root.dataset.filmYtIt : lang === 'es' ? root.dataset.filmYtEs : undefined;
  if (own && YT_ID.test(own)) return own;
  const en = root.dataset.filmYt;
  return en && YT_ID.test(en) ? en : null;
}

export function filmEmbedSrc(id: string, lang: string, at = 0): string {
  const q = new URLSearchParams({
    autoplay: '1',
    cc_load_policy: '1',
    cc_lang_pref: lang,
    hl: lang,
    rel: '0',
    playsinline: '1',
  });
  if (at > 0) q.set('start', String(at));
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?${q}`;
}

export function initFilm(root: HTMLElement | null): void {
  if (!root) return;
  const lang = (document.documentElement.lang || 'en').slice(0, 2);
  const id = filmVideoId(root, lang);
  const frame = root.querySelector<HTMLElement>('[data-film-frame]');
  if (!id || !frame) return;
  const chapters = [...root.querySelectorAll<HTMLAnchorElement>('[data-film-t]')];
  // the plain links (opened in a new tab with a modifier key) point to the same film as the player
  root.querySelectorAll<HTMLAnchorElement>('a[href*="youtube.com/watch"]').forEach((a) => {
    const u = new URL(a.href);
    u.searchParams.set('v', id);
    a.href = u.toString();
  });
  let player: HTMLIFrameElement | null = null;

  const start = (at = 0, chapter?: HTMLAnchorElement) => {
    if (!player) {
      player = document.createElement('iframe');
      player.className = 'film__yt';
      player.title = root.getAttribute('aria-label') ?? '';
      player.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      player.allowFullscreen = true;
      player.referrerPolicy = 'strict-origin-when-cross-origin';
      frame.append(player);
      root.classList.add('is-playing');
    }
    player.src = filmEmbedSrc(id, lang, at);
    chapters.forEach((a) => (a === chapter ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
  };

  root.querySelector('[data-film-play]')?.addEventListener('click', (e) => {
    e.preventDefault();
    start();
    player?.focus({ preventScroll: true });
  });
  chapters.forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    start(Number(a.dataset.filmT), a);
  }));
  // "Watch the 3-minute film" in the hero: the link scrolls to #film, the click lets the film start with sound
  document.querySelectorAll<HTMLAnchorElement>('[data-film-link]').forEach((a) => a.addEventListener('click', () => start()));
}
