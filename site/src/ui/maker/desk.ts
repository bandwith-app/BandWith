/**
 * What every free maker does around its sheet (the stage plot, the setlist):
 * every change with its Undo, saving in this browser, somebody else's sheet
 * opened from a link, the link itself, and the word that says what happened.
 * The maker brings its own rules (model.ts), what it draws (view.ts) and the
 * words of the page.
 *
 * Nothing made here is sent anywhere: the sheet lives in this browser
 * (shelf.ts), and a copied link carries it after the "#", which browsers keep
 * to themselves. The page takes it off the address before analytics can load
 * (its first script: content/render.ts, own-link).
 */
import { t, LANG } from '../../i18n/runtime';
import { INTL_LOCALE } from '../../i18n/langs';
import { demoComplete } from '../../core/track';
import { dressStarts } from '../../core/startDoor';
import { storageGet } from '../../core/storage';
import { copyText, setPageAddress } from '../inAppBar';
import { esc } from './about';
import { openInvite, steady } from './invite';
import { sentBefore, sentNow } from './sent';
import { openBubble } from './say';
import { linkTo } from './code';
import type { Box, Shelf } from './shelf';

/** `born`: the copy made by the first change to somebody else's sheet. */
export type Step<S> = { id: string; s: S; shared: boolean; born?: boolean };
/** What the page says, already in its language. */
type Words = {
  full: string; blocked: string; unsaved: string; away: string; none: string; first: string; fresh: string;
  /** Opened from a link. */
  saved: string; came: string; cameMore: string; back: string; own: string; broken: string;
  copied: string; link: string;
};
type Maker<S> = {
  root: HTMLElement;
  /** Which one it is, for the way to the app (invite.ts). */
  tool: 'setlist' | 'stage-plot';
  /** Takes the keyboard when a button goes away. */
  stage: HTMLElement;
  /** The part after the "#" up to the sheet ("#plot="), where the page's first script leaves it, and what it calls when it does. */
  link: { hash: string; left: string; event: string };
  shelf: Shelf<S>; shared: string;
  /** A starting point nobody has changed: another one may take its place. */
  example: (s: S) => boolean;
  /** Nothing on it yet. */
  nothing: (s: S) => boolean;
  encode: (s: S) => string; decode: (code: unknown) => S | null;
  /** The sheet the page opens with. */
  first: () => S;
  /** Draws the sheet. `typing`: never under the fingers of who is typing. */
  draw: (typing: boolean) => void;
  /** Another sheet is coming: what was picked, open or half written goes. */
  leave: () => void;
  words: Words;
};

const write = (k: string, v: string, session = false) => { try { (session ? sessionStorage : localStorage).setItem(k, v); return true; } catch { return false; } };
const box: Box = { get: (k) => storageGet(k), set: (k, v) => write(k, v) };
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/** New HTML in a piece of the page, with the keyboard back where it was (data-k). */
export const put = (el: HTMLElement, html: string, typing: boolean) => {
  // Never under the fingers of who is typing in it.
  if (typing && el.contains(document.activeElement)) return;
  const k = el.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.k : undefined;
  el.innerHTML = html;
  if (k) el.querySelector<HTMLElement>(`[data-k="${CSS.escape(k)}"]`)?.focus({ preventScroll: true });
};

export function openDesk<S extends { band: string; event: string }>(m: Maker<S>) {
  const { root, stage, words, shelf } = m;
  const $ = <T extends HTMLElement = HTMLElement>(q: string) => root.querySelector<T>(q)!;
  const [note, shared, list] = ['[data-say]', '[data-shared]', '[data-list]'].map((q) => $(q));
  // Everything the script writes is already in the page's language, and names belong to whoever typed them: the page's translator stays out.
  root.setAttribute('data-i18n-skip', '');

  let now: Step<S> = { id: newId(), s: m.first(), shared: false };
  let last = '', warned = false;
  const past: Step<S>[] = [];
  /** Said over the buttons, which stay on screen. */
  const bubble = openBubble(root), { say } = bubble;

  /* ── saving ── */
  let timer = 0;
  /** What the shelf held for each sheet when this tab last read it or wrote it. */
  const seen = new Map<string, string>();
  const onShelf = (id: string) => shelf.kept(box).find((x) => x.id === id)?.code;
  const save = () => {
    clearTimeout(timer);
    timer = 0;
    if (now.shared) return;
    // Another tab wrote this sheet since: neither goes over the other. This one, with its Undo, goes on as a new sheet.
    const there = onShelf(now.id), was = now.id;
    if (there && there !== seen.get(was) && there !== m.encode(now.s)) {
      const id = newId();
      for (const x of past) if (x.id === was) x.id = id;
      now = { ...now, id };
      say(t('This one also changed in another tab. Both versions are kept here.'));
    }
    const r = shelf.keep(box, now.id, m.encode(now.s), Date.now());
    if (r !== 'ok' && !warned) {
      warned = true;
      say(r === 'full' ? words.full : words.blocked, 0);
    }
    if (r === 'ok') { warned = false; seen.set(now.id, m.encode(now.s)); }
    drawMine();
  };
  const later = () => { clearTimeout(timer); timer = window.setTimeout(save, 400); };
  addEventListener('pagehide', () => { if (timer) save(); });
  // What another tab keeps or deletes shows in the list here too.
  addEventListener('storage', () => drawMine());
  /** Kept on the shelf just as it is on the page; or changed there by another tab, with nothing of this one's to lose. */
  const safe = () => { const code = onShelf(now.id), s = code && m.decode(code), mine = m.encode(now.s); return !!s && (m.encode(s) === mine || seen.get(now.id) === mine); };
  /** Your own work, with nowhere to find it again once it leaves the page. */
  const loose = () => { if (timer) save(); return !now.shared && !m.example(now.s) && !safe(); };
  let asked: S | null = null;
  /** Work that isn't saved goes off the page only when you ask twice. */
  const mayLeave = () => {
    if (asked === now.s || !loose()) return true;
    asked = now.s;
    say(words.unsaved, 0);
    return false;
  };

  /* ── the way to the app: after a file or a copy, and over somebody else's sheet ── */
  /** The strip over somebody else's sheet was sent away. */
  let shut = false;
  const next = openInvite(root, m.tool, bubble, { carry: () => { sent(); return m.link.hash + m.encode(now.s); }, closed: () => { shut = true; draw(); focus(stage); } });

  /** With nothing on it, it is one more blank page: nothing to take along. */
  const taken = () => { if (m.nothing(now.s)) next.hide(); else next.done(); };

  /* ── drawing ── */
  /** Somebody else's sheet is remembered only while it is the one on the page. */
  const remember = () => write(m.shared, now.shared ? m.link.hash + m.encode(now.s) : '', true);
  const draw = (typing = false) => {
    m.draw(typing);
    $<HTMLButtonElement>('[data-undo]').disabled = !past.length;
    const hide = !now.shared || shut, on = document.activeElement;
    if (hide === shared.hidden) return;
    // It goes with your first change: the field you are in stays where it is, and without one (a button of the bar) what is at the middle of the screen, all of it under the strip.
    const below = shared.nextElementSibling!, held = root.contains(on) && !shared.contains(on) && !$('.pm-dock').contains(on);
    steady(held ? on : below.getBoundingClientRect().top < innerHeight / 2 ? below : null, () => { shared.hidden = hide; });
  };
  const when = new Intl.DateTimeFormat(INTL_LOCALE[LANG], { month: 'short', day: 'numeric' });
  function drawMine() {
    const all = shelf.kept(box);
    $('[data-count]').textContent = String(all.length);
    // The page never moves for it: the list is always there, closed.
    put(list, all.map((k) => {
      const s = m.decode(k.code)!, name = s.band || words.none;
      return `<p><button type="button" data-open="${k.id}" data-k="o-${k.id}"${k.id === now.id && !now.shared ? ' aria-current="true"' : ''}><b>${esc(name)}</b><span>${esc([s.event, when.format(k.at)].filter(Boolean).join(' · '))}</span></button><button type="button" class="pm-b" data-drop="${k.id}" data-k="d-${k.id}" aria-label="${esc(`${t('Delete')}: ${name}`)}">${esc(t('Delete'))}</button></p>`;
    }).join('') + `${all.length ? '' : `<p>${esc(words.first)}</p>`}<button type="button" class="pm-b" data-new data-k="new">${esc(words.fresh)}</button>`, false);
  }

  /* ── every change goes through here, so Undo brings any of them back ── */
  const go = (step: Step<S>) => { past.push(now); if (past.length > 50) past.shift(); now = step; };
  const change = (s: S, o: { key?: string; typing?: boolean } = {}) => {
    if (s === now.s) return;
    const first = now.shared;
    if (o.key && o.key === last) now = { ...now, s };
    // Somebody else's sheet becomes a new one of yours at the first change; the ones you had stay as they are.
    else go({ id: first ? newId() : now.id, s, shared: false, ...(first ? { born: true } : {}) });
    if (first) { remember(); say(words.saved); }
    last = o.key ?? '';
    draw(o.typing);
    later();
  };
  /** Another sheet on the page. The one you were on is saved first. */
  const show = (step: Step<S>) => { if (timer) save(); warned = false; go(step); remember(); m.leave(); last = ''; draw(); drawMine(); };
  /**
   * A starting point on the page. An example nobody touched gives its place; a
   * sheet you worked on stays on the shelf and this is a new one, which Undo
   * takes off again. Says what became of the old one; null when it has to ask first.
   */
  const begin = (s: S): 'gave way' | 'kept' | 'loose' | null => {
    if (now.shared || m.example(now.s)) { change(s); return 'gave way'; }
    if (!mayLeave()) return null;
    const kept = safe();
    warned = false;
    go({ id: newId(), s, shared: false, born: true });
    last = '';
    draw(); later();
    return kept ? 'kept' : 'loose';
  };
  const undo = () => {
    const back = past.pop(), was = now;
    if (!back) return;
    asked = null;
    now = back; last = '';
    // Back to somebody's sheet as it came, or to yours from before a starting point: the one made since goes too.
    if (was.born && back.id !== was.id) { clearTimeout(timer); timer = 0; shelf.drop(box, was.id); drawMine(); }
    later();
    remember(); draw();
    say(t('Undone'));
  };

  const shareIn = (code: unknown): Step<S> | null => {
    const s = typeof code === 'string' && code.startsWith(m.link.hash) ? m.decode(code.slice(m.link.hash.length)) : null;
    if (!s) return null;
    // One of your own, opened from its link, is only that; somebody else's says what the app does with it.
    const kept = shelf.kept(box), back = kept.length ? words.back : words.own, code1 = m.encode(s);
    const ask = kept.some((k) => m.encode(m.decode(k.code)!) === code1) || sentBefore(m.tool, code1) ? null : next.strip(back);
    shut = false;
    shared.className = ask ? 'pm-from' : 'pm-note';
    shared.innerHTML = ask ?? `<p><b>${esc(words.came)}</b> ${esc(words.cameMore)}</p><button type="button" class="pm-b" data-back>${esc(back)}</button>`;
    dressStarts(shared);
    return { id: newId(), s, shared: true };
  };
  const own = (): Step<S> => {
    const k = shelf.kept(box)[0];
    if (k) seen.set(k.id, k.code);
    return { id: k?.id ?? newId(), s: (k && shelf.open(box, k.id)) || m.first(), shared: false };
  };

  /* ── the link ── */
  /** On the clipboard; where the browser refuses, in a field to copy it from. */
  const copy = async (text: string, done: string, name: string, ask = t('Copy the link from here:')) => {
    if (await copyText(text)) { say(done); demoComplete(root); taken(); return; }
    say(ask, 0);
    const f = document.createElement(text.includes('\n') ? 'textarea' : 'input');
    f.readOnly = true; f.value = text; f.setAttribute('aria-label', name);
    note.append(f); f.focus(); f.select();
  };
  const address = () => linkTo(location.href, m.link.hash, m.encode(now.s));
  /** The link leaves this page, with a sheet of yours: opened here again, it is yours. */
  const sent = () => { if (!now.shared) sentNow(m.tool, m.encode(now.s)); };
  /** The page's own bar in Facebook's and Instagram's browser: what is made here goes along to the real one. */
  setPageAddress(() => { if (!now.shared && m.encode(now.s) === m.encode(m.first())) return location.href; sent(); return address(); });

  /* ── the keyboard ── */
  const focus = (el: HTMLElement | null | undefined) => (el ?? stage).focus({ preventScroll: true });
  /** The button at the same place in the list, now that one is gone; the last one, or what comes after the list. */
  const nextOf = (all: NodeListOf<HTMLElement>, n: number, after: string) => focus(all[Math.min(n, all.length - 1)] ?? $(after));
  const placeOf = (all: NodeListOf<HTMLElement>, el: HTMLElement) => [...all].indexOf(el);
  /** A button that went away, or that can't be pressed any more, hands the keyboard to the stage. */
  const keepFocus = () => { if (document.activeElement === document.body || (document.activeElement as HTMLButtonElement | null)?.disabled) focus(stage); };
  /** The buttons every maker has. True when `b` was one of them. */
  const press = (b: HTMLButtonElement): boolean => {
    const d = b.dataset;
    if ('undo' in d) undo();
    else if ('link' in d) { sent(); void copy(address(), words.copied, words.link); }
    else if ('back' in d) { show(own()); focus(stage); }
    else if ('new' in d) { if (mayLeave()) show({ id: newId(), s: m.first(), shared: false }); }
    else if ('open' in d) { const s = shelf.open(box, d.open!); if (s && mayLeave()) { seen.set(d.open!, onShelf(d.open!)!); show({ id: d.open!, s, shared: false }); } }
    else if ('drop' in d) {
      if (!('sure' in d)) { d.sure = ''; b.textContent = t('Delete for good?'); b.removeAttribute('aria-label'); return true; }
      const gone = d.drop!, n = placeOf(list.querySelectorAll('[data-drop]'), b);
      if (gone === now.id) { clearTimeout(timer); timer = 0; }
      shelf.drop(box, gone);
      if (gone === now.id) { now = own(); remember(); m.leave(); }
      for (let i = past.length - 1; i >= 0; i--) if (past[i].id === gone) past.splice(i, 1);
      // There is room again for the one that had none.
      if (warned) later();
      warned = false;
      draw(); drawMine();
      nextOf(list.querySelectorAll('[data-open]'), n, '[data-new]');
      say(t('Deleted'));
    } else return false;
    return true;
  };

  // Tab never lands under the bar: the CSS margins do it for most fields, but not for the notes.
  root.addEventListener('keyup', (e) => {
    const el = e.target as HTMLElement, bar = $('.pm-dock');
    if (e.key !== 'Tab' || bar.contains(el)) return;
    const r = el.getBoundingClientRect(), over = r.bottom + 12 - bar.getBoundingClientRect().top;
    if (over > 0) scrollBy(0, Math.min(over, Math.max(0, r.top - 90)));
  });
  addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() !== 'z' || e.shiftKey || !(e.metaKey || e.ctrlKey) || !past.length) return;
    const on = document.activeElement;
    if (on instanceof HTMLInputElement || on instanceof HTMLTextAreaElement || (on && on !== document.body && !root.contains(on))) return;
    e.preventDefault();
    undo();
  });

  /* ── what to open first: a link's sheet, the last one kept here, or the example ── */
  const w = window as unknown as Record<string, string | undefined>;
  /** A link was opened: its sheet goes on the page, or a word says it can't. False when there was none. */
  const arrive = () => {
    const code = w[m.link.left];
    delete w[m.link.left];
    if (!code) return false;
    const step = shareIn(code);
    if (!step) { say(words.broken, 20000); return true; }
    const left = loose() ? now : null;
    now = step; remember(); past.length = 0; warned = false;
    // What wasn't saved is one Undo away.
    if (left) { past.push(left); say(words.away, 0); } else say(''); m.leave(); last = '';
    return true;
  };
  const toTool = () => (root.closest('section') ?? root).scrollIntoView?.();
  const start = () => {
    const came = arrive();
    if (!now.shared) { now = shareIn(storageGet(m.shared, 'session')) ?? own(); remember(); }
    draw(); drawMine();
    // Whoever opens a link wants the sheet, or the word about it, not the page's headline.
    if (came) {
      toTool();
      // The headline changes height when its font arrives: once more then, unless the reader has already moved.
      let moved = false;
      const mark = () => { moved = true; };
      for (const e of ['wheel', 'touchstart', 'pointerdown', 'keydown']) addEventListener(e, mark, { once: true, passive: true });
      const again = () => { if (!moved) toTool(); };
      void document.fonts?.ready.then(() => requestAnimationFrame(again));
      if (document.readyState !== 'complete') addEventListener('load', () => setTimeout(again, 300), { once: true });
    }
    // Another link pasted over this page: same document, only the part after the "#" changes.
    addEventListener(m.link.event, () => { if (arrive()) { draw(); drawMine(); toTool(); } });
  };

  return {
    get s() { return now.s; },
    /** What the sheet was before the words being typed under this key; as it is now when nothing is. */
    before: (key: string) => (last === key && past.length > 0 ? past.at(-1)!.s : now.s),
    /** The last change made somebody else's sheet yours: that has its own message. */
    justTaken: () => !!past.at(-1)?.shared,
    /** What comes next is a change of its own, with an Undo of its own. */
    settle: () => { last = ''; },
    /** They have their file or their copy. */
    done: () => taken(),
    $, say, change, begin, draw, undo, copy, focus, nextOf, placeOf, keepFocus, press, start,
  };
}
