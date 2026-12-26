/**
 * Try the song reader: a made-up song in the band's lyrics-and-chords format
 * ("# Verse 1", "[G]word"), read as the 2.0 song page does: Lyrics or
 * Chart, Chords on or off over the words, and My key with − and + on this screen only. The band's copy and the other players'
 * screens stay in the song's key. Transposition rules mirror src/lib/transpose.ts
 * of the app: spelling follows the target key, offsets fold to −5…+6.
 */

export { foldSemitones, pitchClass, prefersFlats, pretty, semitoneLabel, transposeAll, transposeChord, transposeKey } from '../../content/keys';
import { foldSemitones, prefersFlats, pretty, semitoneLabel, transposeChord, transposeKey } from '../../content/keys';

/* ── The song, in the band's format ─────────────────────────────────── */

export const SONG = {
  title: 'Lanterns on the Canal',
  key: 'G',
  bpm: 92,
  dur: '3:24',
  text: [
    '# Verse 1',
    '[G]Lanterns on the [G/B]water, [Em]counting every [C]light',
    '[G]Someone left the [D]tram doors [C]open to the [D]night',
    '',
    '# Chorus',
    '[C]Hold the [D]line, we [Em]find the [Bm7]tune',
    '[C]Every [D]window [G]humming [G7]soon',
    '',
    '# Verse 2',
    '[G]Paper maps and [C/E]coffee, [Em]humming in the [C]rain',
    '[Am7]Nobody is [D]hurrying, [G]walking home [D]again',
  ].join('\n'),
};

type Seg = { chord: string | null; words: string };
export type Section = { name: string; lines: Seg[][] };

/** "# Verse 1" starts a section; "[Am]word" puts a chord on the word after it. */
export function parseSong(text: string): Section[] {
  const out: Section[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const h = line.match(/^#\s*(.+)$/);
    if (h) { out.push({ name: h[1], lines: [] }); continue; }
    if (!out.length) out.push({ name: '', lines: [] });
    const segs: Seg[] = [];
    const re = /\[([^\]]+)\]([^[]*)/g;
    const first = line.indexOf('[');
    if (first !== 0) segs.push({ chord: null, words: first < 0 ? line : line.slice(0, first) });
    for (const m of line.matchAll(re)) segs.push({ chord: m[1], words: m[2] });
    out[out.length - 1].lines.push(segs);
  }
  return out;
}

/** Each section's chord progression, repeats in a row folded (the Chart tab). */
export const progression = (s: Section) =>
  s.lines.flat().map((x) => x.chord).filter((c): c is string => !!c).filter((c, i, a) => c !== a[i - 1]);

/** The song page's tabs. Chords, over the words, is a switch beside them; on the chart there is nothing to switch. */
export type Tab = 'lyrics' | 'chart';
export const TABS: { id: Tab; label: string }[] = [{ id: 'lyrics', label: 'Lyrics' }, { id: 'chart', label: 'Chart' }];

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/** The song is English on every page: its lines keep their words (section names are translated). */
const LINE = ' lang="en" data-i18n-skip';

/** The page's body for a tab, chords moved by `semitones`. Plain strings: also used at build time. */
export function songBody(tab: Tab, chords: boolean, semitones: number): string {
  const flats = prefersFlats(SONG.key, semitones);
  const ch = (c: string) => `<b class="sgc">${esc(pretty(transposeChord(c, semitones, flats)))}</b>`;
  return parseSong(SONG.text).map((s) => {
    const head = `<h4 class="sgr__sec">${esc(s.name)}</h4>`;
    if (tab === 'chart') {
      return `<section>${head}<div class="sgr__bars">${progression(s).map((c) => `<span>${ch(c)}</span>`).join('')}</div></section>`;
    }
    const lines = s.lines.map((l) => !chords
      ? `<p class="sgr__line"${LINE}>${esc(l.map((x) => x.words).join(''))}</p>`
      : `<p class="sgr__line sgr__line--ch"${LINE}>${l.map((x) => `<span class="sgs">${x.chord ? ch(x.chord) : '<b class="sgc sgc--none"></b>'}<span>${esc(x.words) || '&nbsp;'}</span></span>`).join('')}</p>`);
    return `<section>${head}${lines.join('')}</section>`;
  }).join('');
}

/** The band: what each player's own screen shows (default view by instrument, nobody else moved). */
export const PLAYERS = [
  { name: 'Sara', inst: 'Vocals', view: 'Lyrics' },
  { name: 'Leo M.', inst: 'Bass', view: 'Lyrics, with chords' },
  { name: 'Nico', inst: 'Drums', view: 'Chart' },
];

/* ── The demo ───────────────────────────────────────────────────────── */

export function initSongsDemo(root: HTMLElement | null, reduce: boolean) {
  if (!root) return;
  const body = root.querySelector<HTMLElement>('[data-sg-body]');
  const keyBtn = root.querySelector<HTMLButtonElement>('[data-sg-key]');
  const tabs = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-sg-tab]'));
  const chordsBtn = root.querySelector<HTMLButtonElement>('[data-sg-chords]');
  const mineView = root.querySelector<HTMLElement>('[data-sg-mine-view]');
  const note = root.querySelector<HTMLElement>('[data-sg-note]');
  const mine = root.querySelector<HTMLElement>('[data-sg-mine]');
  const kick = root.querySelector<HTMLElement>('[data-sg-kick]');
  if (!body || !keyBtn) return;
  root.classList.add('is-live');

  let tab: Tab = 'lyrics';
  let chords = true;
  let semis = 0;

  const render = (dir = 0) => {
    body.innerHTML = songBody(tab, chords, semis);
    const key = pretty(transposeKey(SONG.key, semis));
    keyBtn.innerHTML = `<b>${key}</b><i>${semitoneLabel(semis)}</i>`;
    keyBtn.disabled = semis === 0;
    keyBtn.setAttribute('aria-label', semis ? `Key of ${key}, ${semitoneLabel(semis)}. Back to the original key` : `Original key, ${key}`);
    root.classList.toggle('is-moved', semis !== 0);
    tabs.forEach((t) => {
      const on = t.dataset.sgTab === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
    });
    body.setAttribute('aria-labelledby', `sg-tab-${tab}`);
    if (chordsBtn) { chordsBtn.hidden = tab === 'chart'; chordsBtn.setAttribute('aria-pressed', String(chords)); }
    if (kick) kick.textContent = semis ? `${key} (${semitoneLabel(semis)})` : key;
    if (mineView) mineView.textContent = tab === 'chart' ? 'Guitar · Chart' : chords ? 'Guitar · Lyrics, with chords' : 'Guitar · Lyrics';
    if (mine) mine.innerHTML = `<b>${key}</b>${semis ? ` <em>${semitoneLabel(semis)}</em>` : ''}`;
    if (dir && !reduce) {
      body.querySelectorAll('.sgc:not(.sgc--none)').forEach((el, i) => el.animate(
        [{ transform: `translateY(${dir > 0 ? 9 : -9}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
        { duration: 320, delay: Math.min(i * 12, 180), easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'backwards' },
      ));
    }
  };

  const say = (msg: string) => { if (note) note.textContent = msg; };
  const keyLine = () => {
    const key = pretty(transposeKey(SONG.key, semis));
    return semis
      ? `Your screen: key of ${key} (${semitoneLabel(semis)}). The band’s copy stays in ${SONG.key}.`
      : `Your screen is back in ${SONG.key}, the band’s key.`;
  };

  const show = (msg: string) => {
    render();
    say(msg);
    if (!reduce) body.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
  };
  const wordsLine = () => (chords ? 'Lyrics, with the chords above the words.' : 'Chords off: the words only.');
  const setTab = (v: Tab, focus = false) => {
    if (v !== tab) { tab = v; show(v === 'chart' ? 'Chart: the chords of each section, in boxes.' : wordsLine()); }
    if (focus) root.querySelector<HTMLElement>(`[data-sg-tab="${v}"]`)?.focus();
  };

  root.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!b || b.disabled || !root.contains(b)) return;
    if (b.dataset.sgTab) return setTab(b.dataset.sgTab as Tab);
    if (b === chordsBtn) { chords = !chords; return show(wordsLine()); }
    const step = b.dataset.sgStep;
    if (step) {
      const raw = semis + Number(step);
      semis = foldSemitones(raw);
      render(Number(step));
      say(keyLine() + (raw !== semis ? ' The count takes the shorter way round.' : ''));
      return;
    }
    if (b === keyBtn) { semis = 0; render(-1); say(keyLine()); keyBtn.blur(); root.querySelector<HTMLElement>('[data-sg-step="1"]')?.focus(); return; }
    if (b.hasAttribute('data-sg-reset')) { tab = 'lyrics'; chords = true; semis = 0; render(); say('Back to the start: lyrics with chords, in the band’s key of G.'); }
  });

  // Tabs: arrow keys move between Lyrics and Chart.
  root.querySelector('[role="tablist"]')?.addEventListener('keydown', (e) => {
    const k = (e as KeyboardEvent).key;
    const i = TABS.findIndex((v) => v.id === tab);
    const to = k === 'ArrowRight' ? i + 1 : k === 'ArrowLeft' ? i - 1 : k === 'Home' ? 0 : k === 'End' ? TABS.length - 1 : null;
    if (to == null) return;
    e.preventDefault();
    setTab(TABS[(to + TABS.length) % TABS.length].id, true);
  });

  render();
}
