import { gsap } from 'gsap';
import { demoComplete } from '../core/track';
import { clock12 } from '../core/time';
import {
  SETLIST, PEEK_MS, initialState, leaderGo, leaderStep, toggleStrike, setOnline, toggleClick, togglePlay, stop, endCountIn, endSong,
  memberStep, memberFollow, memberOwn, memberStatus, memberButton, leaderStatus, clickOn, countInReaches, playingReaches, inSync, reachable,
  memberLight, toggleLight, leaderHeld, memberHeld, leaderOver, memberOver, LIGHT_SAYS, STEP_HOLD_MS,
  type StageState, type Member,
} from './stageModel';

/**
 * Try Live: the leader's phone and three band phones, built in HTML
 * (not screenshots) so every control works. Rules live in stageModel.ts.
 *
 * The screens are the new Live's (StageV2.tsx, the Academy's live-v2-screen):
 * a strip on top with the song's place in the setlist, its title and what
 * comes next (a tap opens the setlist), the round Options button, the song in
 * the middle and the buttons at the bottom: Prev, Play, Stop, Next. Stop has its
 * own place and is off when nothing plays: held, it ends the song for everyone;
 * during the count-in a tap is enough (Dec 27). On a
 * member's phone the middle button is Following, Back now while they look at
 * another song (the screen goes back by itself after 8 seconds) or Follow.
 * The song itself is drawn as lines, not written: the line being sung is
 * tinted while the band plays, like in the app.
 *
 * While a song plays Prev and Next are held for half a second, on the leader's
 * phone and on a member's: a tap only says so. A keyboard and a screen reader
 * act at once, as in the app (StageStep.tsx). When the song is over the bar says
 * "End of the song", the leader's Play is "From the top" and Next is a tap.
 *
 * The click is in Options, under For rehearsals (a member has it in the bar:
 * one of their own, or a way to hide the leader's), and is visual only: a glow
 * around the screen edge, brighter on beat one. No sound. Play puts the
 * count-in on every phone the leader reaches: all of them with internet, the
 * phone apps without it (Bluetooth).
 */

/** The count-in as the demo shows it: 1 2 3 4 in the bar at the bottom, in the middle button's place; the song starts on the next beat. */
export const COUNT_STEPS = ['1', '2', '3', '4'];
const countHtml = (step: number, cls = '') => `<span class="sdp__going sdp__count${cls}" role="status" aria-label="Count-in"><b data-sd-count aria-hidden="true">${COUNT_STEPS[step]}</b></span>`;

/** The song on the screen: two sections of four lines, each line as wide as its words would be. */
export const SONG_LINES = [[82, 64, 76, 58], [70, 88, 70, 52]];
const SECTIONS = ['Verse', 'Chorus'];
const LINE_COUNT = SONG_LINES.flat().length;
/** Beats a line lasts in the demo (the app follows the song's own bars). */
const LINE_BEATS = 2;
/** What the leader's phone shows between the strip and the buttons. */
type View = 'song' | 'list' | 'opts';
/** The button held now: its `data-k`, the song it was pressed on, and since when (ms since the page opened). */
type Held = { k: string; song: number; at: number };
type Ui = { view: View; step: number; line: number; held: Held | null };
/** How long Stop is held to end the song, as in the app (StageRegiaTransport.tsx). */
const HOLD_MS = 700;
/** How long a tap too short is told how it works, as in the app (StageStep.tsx). */
const TOLD_MS = 2000;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
/** A key as the app writes it: E♭m, not Ebm. */
const keyText = (k: string) => k.replace(/^([A-G])b/, '$1♭');
const n2 = (i: number) => String(i + 1).padStart(2, '0');
/** A song's place in the setlist, as the strip writes it: 01/07. */
export const place = (i: number) => `${n2(i)}/${String(SETLIST.length).padStart(2, '0')}`;
const ico = (id: string) => `<svg class="ico" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const nextOf = (s: StageState, from: number) => SETLIST.findIndex((_, i) => i > from && !s.struck.includes(i));
const nextLine = (s: StageState, from: number) => { const n = nextOf(s, from); return n >= 0 ? `Next · ${esc(SETLIST[n].title)}` : 'Last song'; };
/** A look goes back by itself: the seconds left, as the app writes them ("Auto in 8 s"). */
const autoIn = (seconds: number) => `Auto in ${seconds} s`;
/** The thin bar under the strip: one piece per section, the one being played lit. */
const sectionBar = (line: number) => `<div class="sds__bar" aria-hidden="true">${SONG_LINES.map((sec, i) => `<i${line >= 0 && Math.floor(line / sec.length) === i ? ' class="is-on"' : ''}></i>`).join('')}</div>`;

function songHtml(line: number) {
  let n = 0;
  return `<div class="sdv">` + SONG_LINES.map((sec, i) =>
    `<p class="sdv__sec">${SECTIONS[i]}</p>` + sec.map((w) => `<i class="sdv__ln${n++ === line ? ' is-now' : ''}" style="--w:${w}%" aria-hidden="true"></i>`).join('')).join('') + `</div>`;
}

function listHtml(s: StageState) {
  const rows = SETLIST.map((x, i) => {
    const cur = i === s.leaderSong;
    const struck = s.struck.includes(i);
    return `<li class="sdl__row${cur ? ' is-cur' : ''}${struck ? ' is-struck' : ''}">` +
      `<button type="button" class="sdl__go" data-k="go-${i}" data-act="go" data-i="${i}" aria-label="Go to ${esc(x.title)}"${cur ? ' aria-current="true"' : ''}>` +
      `<b>${n2(i)}</b><span class="sdl__t">${esc(x.title)}</span><em>${keyText(x.key)}</em><i>${x.dur}</i></button>` +
      (cur ? '<span class="sdl__x" aria-hidden="true"></span>' :
        `<button type="button" class="sdl__x" data-k="x-${i}" data-act="strike" data-i="${i}" aria-label="${struck ? 'Bring back' : 'Skip'} ${esc(x.title)}${struck ? '' : ' tonight'}">${struck ? 'Bring back' : 'Skip'}</button>`) +
      `</li>`;
  }).join('');
  return `<div class="sdl__head"><span>Setlist <em>${SETLIST.length} songs</em></span></div><ol class="sdl">${rows}</ol>`;
}

function optionsHtml(s: StageState) {
  const song = SETLIST[s.leaderSong];
  return `<div class="sdo"><p class="sdo__h">Options</p>` +
    `<p class="sdo__lab">For rehearsals</p>` +
    `<button type="button" class="sdp__b sdp__click${s.click ? ' is-on' : ''}" data-k="click" data-act="click" aria-pressed="${s.click}" aria-label="${s.click ? 'Turn the beat light off' : 'Turn the beat light on'}, ${song.bpm} BPM"><b>${song.bpm}</b>Beat light</button>` +
    `<p class="sdo__lab">Connection</p>` +
    `<p class="sdo__con"><span${s.online ? ' class="is-on"' : ''}><i></i>Internet</span><span class="is-on"><i></i>Bluetooth</span></p></div>`;
}

/** The class and the start of the fill of a button being held: the bar is drawn again at every line, the fill goes on. */
const heldAt = (ui: Ui, k: string) => (ui.held?.k === k ? { cls: ' is-held', css: ` style="--held:${Math.round(ui.held.at - performance.now())}ms"` } : { cls: '', css: '' });

/** Prev or Next. `held`: a song plays, a finger or a mouse holds it. */
function stepHtml(ui: Ui, o: { k: string; act: string; icon: string; label: string; held: boolean; disabled?: boolean; member?: string }) {
  const h = heldAt(ui, o.k);
  return `<button type="button" class="sdp__b sdp__step${o.held ? ' is-hold' : ''}${h.cls}"${h.css} data-k="${o.k}" data-act="${o.act}"${o.member ? ` data-m="${o.member}"` : ''} aria-label="${o.label}"` +
    `${o.held ? ' data-hold aria-describedby="sd-step-about"' : ''}${o.disabled ? ' disabled' : ''}>${ico(o.icon)}</button>`;
}

function leaderHtml(s: StageState, ui: Ui) {
  const st = leaderStatus(s);
  const song = SETLIST[s.leaderSong];
  const busy = s.count || s.playing;
  const held = leaderHeld(s);
  const over = leaderOver(s);
  const last = nextOf(s, s.leaderSong) < 0;
  const stopping = heldAt(ui, 'stop');
  return `<div class="sdp__screen">` +
    `<p class="sds__tag"><span class="sdp__st" data-tone="${st.tone}">${st.label}</span></p>` +
    `<div class="sds"><button type="button" class="sds__go" data-k="list" data-act="list" aria-expanded="${ui.view === 'list'}">` +
    `<span class="sds__t"><b>${place(s.leaderSong)}</b><span>${esc(song.title)}</span></span><span class="sds__m"><i data-i18n-skip>${keyText(song.key)} ·</i><span>Count-in · ${song.bpm} BPM</span></span><span class="sds__n">${nextLine(s, s.leaderSong)}</span></button>` +
    `<button type="button" class="sds__opt${ui.view === 'opts' ? ' is-on' : ''}" data-k="opts" data-act="opts" aria-expanded="${ui.view === 'opts'}" aria-label="Options">${ico('sliders')}</button></div>` +
    sectionBar(s.playing ? ui.line : -1) +
    `<div class="sdp__body">${ui.view === 'list' ? listHtml(s) : ui.view === 'opts' ? optionsHtml(s) : songHtml(s.playing ? ui.line : s.count ? 0 : -1) + (over && last ? '<p class="sdv__end" role="status">End of the setlist</p>' : '')}</div>` +
    `<div class="sdp__bar sdp__bar--v2">` +
    stepHtml(ui, { k: 'prev', act: 'prev', icon: 'chevron-left', label: 'Prev', held, disabled: !s.leaderSong }) +
    (busy ? s.count ? countHtml(ui.step) : `<span class="sdp__going" role="status">Playing</span>`
      // The last song played out: nothing left to start, the band is just led (transportState in the app).
      : over && last ? `<span class="sdp__going">Leading</span>`
        : over ? `<button type="button" class="sdp__b sdp__play sdp__play--top" data-k="play" data-act="play">${ico('play')}<b>From the top</b><span>End of the song</span></button>`
          : `<button type="button" class="sdp__b sdp__play" data-k="play" data-act="play">${ico('play')}<b data-i18n-skip>Play</b></button>`) +
    `<button type="button" class="sdp__b sdp__stop${stopping.cls}"${stopping.css} data-k="stop" data-act="stop" data-hold aria-label="${s.playing ? 'Hold to stop' : 'Stop'}"${busy ? '' : ' disabled'}><i></i></button>` +
    stepHtml(ui, { k: 'next', act: 'next', icon: 'chevron-right', label: 'Next', held, disabled: last }) +
    `</div><span id="sd-step-about" hidden>While a song plays, hold to change song, or pick it in the setlist.</span></div>`;
}

/** A member's beat light, within reach: the song's tempo and the word under it (StageClickButton in the app). */
function lightHtml(s: StageState, m: Member) {
  const light = memberLight(s, m);
  const lit = light === 'own' || light === 'band';
  const { bpm } = SETLIST[m.song];
  return `<button type="button" class="sdp__b sdm__light${lit ? ' is-on' : ''}" data-k="l-${m.id}" data-act="light" data-m="${m.id}" aria-pressed="${lit}" aria-label="${LIGHT_SAYS[light]} · ${bpm} BPM"><b>${bpm}</b><span>${light === 'hidden' ? 'Hidden' : 'Light'}</span></button>`;
}

function memberHtml(s: StageState, m: Member, ui: Ui, secondsLeft: number) {
  const st = memberStatus(s, m);
  const song = SETLIST[m.song];
  const can = reachable(s, m);
  const label = memberButton(m);
  const playing = playingReaches(s, m);
  const held = memberHeld(s, m);
  const mid = !can ? `<button type="button" class="sdp__b sdm__mid" disabled>Offline</button>`
    : m.mode === 'following' ? `<button type="button" class="sdp__b sdm__mid is-on" role="switch" aria-checked="true" data-k="f-${m.id}" data-act="own" data-m="${m.id}"><b>${label}</b>${memberOver(s, m) ? '<span>End of the song</span>' : ''}</button>`
      : m.mode === 'peeking' ? `<button type="button" class="sdp__b sdm__mid is-back" data-k="f-${m.id}" data-act="follow" data-m="${m.id}"><b>${label}</b><span data-sd-auto="${m.id}">${autoIn(secondsLeft)}</span></button>`
        : `<button type="button" class="sdp__b sdm__mid is-follow" role="switch" aria-checked="false" data-k="f-${m.id}" data-act="follow" data-m="${m.id}">${label}</button>`;
  return `<div class="sdp__screen">` +
    `<p class="sdp__kick sdm__st" data-tone="${st.tone}"><span class="sdp__dot"></span>${st.label}</p>` +
    (m.mode === 'peeking' && can
      ? `<button type="button" class="sdm__follow" data-k="s-${m.id}" data-act="stay" data-m="${m.id}">Stay here</button>`
      : `<span class="sdm__follow is-none" aria-hidden="true"></span>`) +
    `<p class="sdm__n">${place(m.song)}</p>` +
    `<p class="sdm__title">${esc(song.title)}</p>` +
    `<p class="sdm__meta"><b>${keyText(song.key)}</b><span>${song.bpm} BPM</span><span>${song.dur}</span></p>` +
    `<div class="sds__bar sds__bar--sm" aria-hidden="true">${Array.from({ length: LINE_COUNT }, (_, i) => `<i${playing && i <= ui.line ? ' class="is-on"' : ''}></i>`).join('')}</div>` +
    `<p class="sdm__next">${nextLine(s, m.song)}</p>` +
    `<div class="sdp__bar sdp__bar--sm">` +
    stepHtml(ui, { k: `mp-${m.id}`, act: 'mprev', icon: 'chevron-left', label: `${m.name}: previous song`, held, member: m.id }) +
    (countInReaches(s, m) ? countHtml(ui.step, ' sdm__mid') : mid) +
    lightHtml(s, m) +
    stepHtml(ui, { k: `mn-${m.id}`, act: 'mnext', icon: 'chevron-right', label: `${m.name}: next song`, held, member: m.id }) +
    `</div></div>`;
}

export function initStageDemo(root: HTMLElement | null, reduce: boolean) {
  if (!root) return;
  const leader = root.querySelector<HTMLElement>('[data-sd-leader]');
  const wifi = root.querySelector<HTMLButtonElement>('[data-sd-wifi]');
  const reset = root.querySelector<HTMLButtonElement>('[data-sd-reset]');
  const log = root.querySelector<HTMLElement>('[data-sd-log]');
  const note = root.querySelector<HTMLElement>('[data-sd-note]');
  const memberEls = new Map(Array.from(root.querySelectorAll<HTMLElement>('[data-sd-member]')).map((el) => [el.dataset.sdMember!, el]));
  if (!leader) return;
  root.classList.add('is-live');

  let s = initialState();
  let minute = 0;
  let touched = false;
  const ui: Ui = { view: 'song', step: 0, line: 0, held: null };
  let countTimer = 0;
  let lineTimer = 0;
  /** When each member's look at another song ends (ms since the page opened). */
  const peeks = new Map<string, number>();
  let peekTimer = 0;

  const say = (msg: string) => {
    if (!log) return;
    const li = document.createElement('li');
    const t = 21 * 60 + 4 + minute++;
    li.innerHTML = `<time>${clock12(t)}</time>${msg}`;
    log.prepend(li);
    while (log.children.length > 4) log.lastElementChild?.remove();
    if (!reduce) gsap.fromTo(li, { autoAlpha: 0, y: -8 }, { autoAlpha: 1, y: 0, duration: 0.4 });
  };

  const screen = (id: string) => { const el = id === 'leader' ? leader : memberEls.get(id); return el?.querySelector<HTMLElement>('.sdp') ?? null; };
  /** The song a button of the bar is about: the leader's, or the one on that member's phone. */
  const songUnder = (id: string) => s.members.find((m) => m.id === id)?.song ?? s.leaderSong;
  const secondsLeft = (id: string) => Math.max(1, Math.ceil(((peeks.get(id) ?? 0) - performance.now()) / 1000));

  /* ── "Hold to change song", over the bar, for a moment ── */
  let told: { id: string; el: HTMLElement } | null = null;
  let toldTimer = 0;
  const untell = () => { window.clearTimeout(toldTimer); told?.el.remove(); told = null; };
  const tell = (id: string) => {
    untell();
    const el = document.createElement('p');
    el.className = 'sdp__told';
    el.setAttribute('role', 'status');
    el.innerHTML = '<span>Hold to change song</span>';
    told = { id, el };
    screen(id)?.querySelector('.sdp__bar')?.append(el);
    toldTimer = window.setTimeout(untell, TOLD_MS);
  };

  const render = () => {
    const focusKey = (document.activeElement as HTMLElement | null)?.dataset?.k;
    const lp = leader.querySelector<HTMLElement>('.sdp')!;
    const keepScroll = lp.querySelector('.sdl')?.scrollTop ?? 0;
    lp.innerHTML = leaderHtml(s, ui);
    const list = lp.querySelector<HTMLElement>('.sdl');
    if (list) {
      list.scrollTop = keepScroll;
      const cur = list.querySelector<HTMLElement>('.is-cur');
      if (cur && (cur.offsetTop < list.scrollTop || cur.offsetTop + cur.offsetHeight > list.scrollTop + list.clientHeight)) list.scrollTop = cur.offsetTop - list.clientHeight / 3;
    }
    s.members.forEach((m) => {
      const host = memberEls.get(m.id)?.querySelector<HTMLElement>('.sdp');
      if (!host) return;
      const was = host.dataset.song;
      host.innerHTML = memberHtml(s, m, ui, secondsLeft(m.id));
      host.dataset.song = String(m.song);
      host.classList.toggle('is-off', !reachable(s, m));
      if (!reduce && was !== undefined && was !== String(m.song)) {
        gsap.fromTo(host.querySelector('.sdm__title'), { autoAlpha: 0, y: 14 }, { autoAlpha: 1, y: 0, duration: 0.45, ease: 'power3.out', delay: 0.04 + Math.random() * 0.05 });
      }
    });
    if (wifi) { wifi.setAttribute('aria-checked', String(s.online)); wifi.classList.toggle('is-off', !s.online); }
    if (note) note.textContent = s.online ? '' : 'No internet: the phone apps keep following, with the beat light and the count-in, over Bluetooth. The web app has no Bluetooth: it catches up when the internet is back.';
    root.classList.toggle('is-click', clickOn(s));
    // A hold under way goes on through a new line of the song; it ends when the song changed by itself, or nothing is left to hold.
    if (ui.held) {
      const b = root.querySelector<HTMLButtonElement>(`[data-k="${ui.held.k}"]`);
      if (!b || b.disabled || !b.hasAttribute('data-hold') || songUnder(b.dataset.m ?? '') !== ui.held.song) endHold();
    }
    if (told) {
      const m = s.members.find((x) => x.id === told!.id);
      if (m ? memberHeld(s, m) : leaderHeld(s)) screen(told.id)?.querySelector('.sdp__bar')?.append(told.el);
      else untell();
    }
    // Play and Stop take each other's place under the fingers of who uses a keyboard.
    if (focusKey) {
      const at = (k: string) => root.querySelector<HTMLElement>(`[data-k="${k}"]:not([disabled])`);
      (at(focusKey) ?? (focusKey === 'play' ? at('stop') : focusKey === 'stop' ? at('play') : null))?.focus({ preventScroll: true });
    }
    beatLights();
  };

  /* ── Play: 1 2 3 4 on the song's beat, on every phone that gets it; then the song, line by line ── */
  const stopCount = () => { window.clearInterval(countTimer); countTimer = 0; ui.step = 0; };
  const stopLines = () => { window.clearInterval(lineTimer); lineTimer = 0; ui.line = 0; };
  function startLines() {
    stopLines();
    lineTimer = window.setInterval(() => {
      ui.line++;
      if (ui.line >= LINE_COUNT) { stopLines(); s = endSong(s); say(nextOf(s, s.leaderSong) < 0 ? 'End of the setlist' : 'The song is over · Next is a tap again'); }
      render();
    }, (60000 / SETLIST[s.leaderSong].bpm) * LINE_BEATS);
  }
  function startCount() {
    stopCount();
    countTimer = window.setInterval(() => {
      ui.step++;
      if (ui.step >= COUNT_STEPS.length) {
        stopCount();
        s = endCountIn(s);
        if (s.playing) { startLines(); say('The song starts on bar 1 for everyone who follows'); }
        render();
        return;
      }
      root!.querySelectorAll<HTMLElement>('[data-sd-count]').forEach((b) => { b.textContent = COUNT_STEPS[ui.step]; });
    }, 60000 / SETLIST[s.leaderSong].bpm);
  }

  /* ── A look at another song goes back to the leader's by itself ── */
  const name = (id: string) => s.members.find((m) => m.id === id)?.name ?? '';
  function watchPeeks() {
    if (peekTimer || !peeks.size) return;
    peekTimer = window.setInterval(() => {
      const now = performance.now();
      let back = false;
      for (const [id, until] of [...peeks]) {
        if (now < until) {
          const el = root!.querySelector<HTMLElement>(`[data-sd-auto="${id}"]`);
          const text = autoIn(secondsLeft(id));
          if (el && el.dataset.s !== text) { el.dataset.s = text; el.textContent = text; }
          continue;
        }
        peeks.delete(id);
        s = memberFollow(s, id);
        say(`${name(id)} is back with the band, by itself`);
        back = true;
      }
      if (!peeks.size) { window.clearInterval(peekTimer); peekTimer = 0; }
      if (back) render();
    }, 250);
  }
  const endPeek = (id: string) => { peeks.delete(id); if (!peeks.size) { window.clearInterval(peekTimer); peekTimer = 0; } };

  /* ── The beat light: a glow around the screen, brighter on beat one. The leader's is on every phone it reaches, a member's own on theirs alone. ── */
  const lights = new Map<string, { timer: number; bpm: number; beat: number; on: Set<HTMLElement> }>();
  const dark = (p: HTMLElement) => p.classList.remove('beat', 'beat1');
  function flash(p: HTMLElement, one: boolean) {
    dark(p);
    if (!reduce) void p.offsetWidth; // restart the CSS flash
    p.classList.add(one && !reduce ? 'beat1' : 'beat');
  }
  function beatLights() {
    /** Who beats, at what tempo, on which phones. */
    const want = new Map<string, { bpm: number; on: string[] }>();
    if (!document.hidden) {
      if (clickOn(s)) want.set('leader', { bpm: SETLIST[s.leaderSong].bpm, on: ['leader', ...s.members.filter((m) => memberLight(s, m) === 'band').map((m) => m.id)] });
      s.members.forEach((m) => { if (memberLight(s, m) === 'own') want.set(m.id, { bpm: SETLIST[m.song].bpm, on: [m.id] }); });
    }
    for (const [who, l] of [...lights]) if (want.get(who)?.bpm !== l.bpm) { window.clearInterval(l.timer); l.on.forEach(dark); lights.delete(who); }
    want.forEach((w, who) => {
      const on = new Set(w.on.map(screen).filter((p): p is HTMLElement => !!p));
      const l = lights.get(who);
      if (l) {
        // Goes on in time: a phone that joins lights up on the next beat.
        l.on.forEach((p) => { if (!on.has(p)) dark(p); });
        if (reduce) on.forEach((p) => p.classList.add('beat'));
        l.on = on;
        return;
      }
      const fresh = { timer: 0, bpm: w.bpm, beat: 0, on };
      const tick = () => { fresh.on.forEach((p) => flash(p, fresh.beat % 4 === 0)); fresh.beat++; };
      tick();
      // Less motion: lit, and still.
      if (!reduce) fresh.timer = window.setInterval(tick, 60000 / w.bpm);
      lights.set(who, fresh);
    });
  }
  document.addEventListener('visibilitychange', () => {
    beatLights();
    if (!document.hidden) return;
    endHold();
    if (s.count || s.playing) { stopCount(); stopLines(); s = stop(s); render(); }
  });

  // Held: Stop ends the song for everyone, Prev and Next change it. A short tap changes nothing, and says so; in the count-in a tap on Stop is enough.
  let holdTimer = 0;
  let startedAt = 0;
  /** When a finger or a mouse last pressed: some browsers give the click of a tap `detail` 0 too. */
  let pressedAt = -Infinity;
  /** The press under way was a screen reader's, a pointer of no kind and no size: its click acts. */
  let virtual = false;
  function endHold() {
    window.clearTimeout(holdTimer);
    holdTimer = 0;
    ui.held = null;
    root!.querySelector('.is-held')?.classList.remove('is-held');
  }
  const stopForAll = () => {
    endHold();
    if (!s.count && !s.playing) return;
    s = stop(s);
    stopCount();
    stopLines();
    say('Stop · for the whole band');
    render();
  };
  const onHold = (e: Event) => { const b = (e.target as HTMLElement).closest?.<HTMLButtonElement>('[data-hold]'); return b && !b.disabled ? b : null; };
  root.addEventListener('pointerdown', (e) => {
    pressedAt = performance.now();
    virtual = e.width === 0 && e.height === 0 && !['touch', 'mouse', 'pen'].includes(e.pointerType);
    const b = onHold(e);
    if (!b || e.button || virtual) return;
    endHold();
    touched = true;
    const { k = '', act = '', m = '' } = b.dataset;
    ui.held = { k, song: songUnder(m), at: pressedAt };
    b.style.setProperty('--held', '0ms');
    b.classList.add('is-held');
    holdTimer = window.setTimeout(() => {
      if (act === 'stop') { stopForAll(); return; }
      endHold();
      untell();
      press(act, m, 0);
    }, act === 'stop' ? HOLD_MS : STEP_HOLD_MS);
  });
  window.addEventListener('pointerup', () => {
    if (!virtual) pressedAt = performance.now();
    const k = ui.held?.k;
    if (!k) return;
    if (k !== 'stop') { endHold(); tell(k.includes('-') ? k.slice(k.indexOf('-') + 1) : 'leader'); }
    else if (s.count) stopForAll();
    else { endHold(); say('Hold Stop to end the song for everyone'); }
  });
  window.addEventListener('pointercancel', endHold);
  root.addEventListener('contextmenu', (e) => { if (onHold(e)) e.preventDefault(); });

  const syncLine = () => `${inSync(s)} of ${s.members.length} phones on it`;

  root.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (!b || (b as HTMLButtonElement).disabled) return;
    touched = true;
    root.classList.remove('is-hint');
    const act = b.dataset.act!;
    if (b.hasAttribute('data-hold')) {
      // A finger or a mouse holds; a keyboard or a screen reader acts at once (Stop: in the app from Options, "Stop the song for everyone").
      const byHand = !virtual && (e.detail !== 0 || performance.now() - pressedAt < HOLD_MS);
      virtual = false;
      if (byHand) return;
      // Not the tail of the press on Play.
      if (act === 'stop') { if (performance.now() - startedAt > HOLD_MS) stopForAll(); return; }
    }
    press(act, b.dataset.m ?? '', Number(b.dataset.i));
  });

  function press(act: string, id: string, i: number) {
    // The strip and Options change only what the leader's phone shows.
    if (act === 'list' || act === 'opts') { ui.view = ui.view === act ? 'song' : act; render(); return; }
    const before = s;
    switch (act) {
      case 'go': s = leaderGo(s, i); break;
      case 'prev': s = leaderStep(s, -1); break;
      case 'next': s = leaderStep(s, 1); break;
      case 'strike': s = toggleStrike(s, i); break;
      case 'click': s = toggleClick(s); break;
      case 'play': s = togglePlay(s); break;
      case 'mprev': s = memberStep(s, id, -1); break;
      case 'mnext': s = memberStep(s, id, 1); break;
      case 'follow': s = memberFollow(s, id); break;
      case 'own': case 'stay': s = memberOwn(s, id); break;
      case 'light': s = toggleLight(s, id); break;
    }
    if (s === before) return;
    // The count-in and the song run on their own clocks: started by Play, ended by Stop or by another song.
    // (Losing or finding the Wi‑Fi doesn't end them: the next render shows them where they now reach.)
    // On the setlist when it starts: the song opens, like the app, to be read under the count.
    if (s.count && !before.count) { startedAt = performance.now(); if (ui.view === 'list') ui.view = 'song'; startCount(); }
    else if (!s.count && before.count) stopCount();
    if (!s.playing && before.playing) stopLines();
    if (act === 'go' || act === 'prev' || act === 'next') {
      // A song picked from the setlist: back on the song, like the app.
      if (act === 'go') ui.view = 'song';
      say(`Leo → <b>${n2(s.leaderSong)} ${esc(SETLIST[s.leaderSong].title)}</b> · ${syncLine()}`);
      // The point of the demo: the leader moved and the band came along.
      if (inSync(s) > 0) demoComplete(root!);
    }
    else if (act === 'strike') say(s.struck.includes(i) ? `${esc(SETLIST[i].title)} skipped tonight, for everyone` : `${esc(SETLIST[i].title)} is back in the set`);
    else if (act === 'click') say(!s.click ? 'Beat light off' : s.online ? `Beat light on · ${SETLIST[s.leaderSong].bpm} BPM on every phone` : `Beat light on · ${SETLIST[s.leaderSong].bpm} BPM over Bluetooth · the web app misses it`);
    else if (act === 'play') {
      say(s.online ? 'Play · 1 2 3 4 on every phone, then the song' : 'Play · 1 2 3 4 over Bluetooth · the web app misses it');
      if (s.count) demoComplete(root!);
    }
    else if (act === 'light') {
      const light = memberLight(s, s.members.find((m) => m.id === id)!);
      say(light === 'own' ? `${name(id)} turns on a beat light · only on that screen`
        : light === 'hidden' ? `${name(id)} hides the beat light · the band keeps it`
          : light === 'band' ? `${name(id)} shows the beat light again` : `${name(id)} turns the beat light off · only on that screen`);
    }
    else if (act === 'follow') { endPeek(id); say(`${name(id)} follows the leader again`); }
    else if (act === 'own' || act === 'stay') { endPeek(id); say(`${name(id)} stays on another song · nothing moves that screen`); }
    else {
      // A step is a look: 8 seconds, and every touch starts them again. On their own already: no clock.
      const m = s.members.find((x) => x.id === id);
      if (m?.mode === 'peeking') { const fresh = !peeks.has(id); peeks.set(id, performance.now() + PEEK_MS); watchPeeks(); if (fresh) say(`${name(id)} looks at another song · back with the band in 8 s`); }
    }
    render();
  }

  wifi?.addEventListener('click', () => {
    touched = true;
    s = setOnline(s, !s.online);
    say(s.online ? `Venue Wi‑Fi back · everyone catches up · ${syncLine()}` : 'Venue Wi‑Fi down · Bluetooth takes over');
    render();
  });
  reset?.addEventListener('click', () => {
    endHold();
    untell();
    stopCount();
    stopLines();
    peeks.clear();
    window.clearInterval(peekTimer);
    peekTimer = 0;
    s = initialState();
    ui.view = 'song';
    minute = 0;
    if (log) log.innerHTML = '';
    render();
    say('Doors open · everyone follows Leo');
  });

  render();
  say('Doors open · everyone follows Leo');

  // A hint on Play until someone plays with it.
  if (!reduce) {
    new IntersectionObserver(([e], io) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      window.setTimeout(() => { if (!touched) root.classList.add('is-hint'); }, 1600);
    }, { threshold: 0.5 }).observe(root);
  }
}
