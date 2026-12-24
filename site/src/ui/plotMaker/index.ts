/**
 * The free stage plot maker at work (/stage-plot-maker/): fingers, mouse and
 * keys on the stage, Undo, saving, the link, the PNG and the PDF. The rules are
 * in model.ts, the words in view.ts.
 *
 * Nothing drawn here is sent anywhere: the plot lives in this browser
 * (shelf.ts), and a copied link carries it after the "#", which browsers keep
 * to themselves. The page takes it off the address before analytics can load
 * (the first script in stage-plot-maker/index.html).
 */
import { t, LANG } from '../../i18n/runtime';
import { INTL_LOCALE } from '../../i18n/langs';
import { demoComplete } from '../../core/track';
import { storageGet } from '../../core/storage';
import { copyText, setPageAddress } from '../inAppBar';
import * as M from './model';
import { drop, keep, kept, open, SHARED, type Box } from './shelf';
import { fileName, sheetPage } from './sheet';
import { esc, inputsHtml, mixesHtml, pickedHtml, stageHtml } from './view';

const METRIC = LANG !== 'en';
const write = (k: string, v: string, session = false) => { try { (session ? sessionStorage : localStorage).setItem(k, v); return true; } catch { return false; } };
const box: Box = { get: (k) => storageGet(k), set: (k, v) => write(k, v) };
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
/** `born`: the copy made by the first change to somebody else's plot. */
type Step = { id: string; s: M.PlotSheet; shared: boolean; born?: boolean };

export function initPlotMaker(root: HTMLElement | null) {
  if (!root) return;
  const $ = <T extends HTMLElement = HTMLElement>(q: string) => root.querySelector<T>(q)!;
  const [stage, pick, inputs, mixList, note, shared, list] = ['[data-stage]', '[data-pick]', '[data-inputs]', '[data-mixes]', '[data-say]', '[data-shared]', '[data-list]'].map((q) => $(q));
  // Everything the script writes is already in the page's language, and names belong to whoever typed them: the page's translator stays out.
  root.setAttribute('data-i18n-skip', '');

  let now: Step = { id: newId(), s: M.fromTemplate('rock4', t, METRIC), shared: false };
  let picked: string | null = null, last = '', fresh = new Set<string>(), warned = false;
  const past: Step[] = [];
  let hush = 0;
  /** Said over the buttons, which stay on screen; gone after a while, unless there is something to do about it (`ms` 0). */
  const say = (msg: string, ms = 8000) => { clearTimeout(hush); note.textContent = msg; if (ms) hush = window.setTimeout(() => { note.textContent = ''; }, ms); };
  const typing = (k: string) => last === k && past.length > 0;

  /* ── saving ── */
  let timer = 0;
  const save = () => {
    clearTimeout(timer);
    timer = 0;
    if (now.shared) return;
    const r = keep(box, now.id, M.encode(now.s), Date.now());
    if (r !== 'ok' && !warned) {
      warned = true;
      say(t(r === 'full' ? 'You have 20 plots here, so this one isn’t saved. Delete one you don’t need, or copy the link.' : 'This browser doesn’t let the page save. Copy the link or download the PDF before you leave.'), 0);
    }
    if (r === 'ok') warned = false;
    drawMine();
  };
  const later = () => { clearTimeout(timer); timer = window.setTimeout(save, 400); };
  addEventListener('pagehide', () => { if (timer) save(); });

  /* ── drawing ── */
  const put = (el: HTMLElement, html: string, typing: boolean) => {
    // Never under the fingers of who is typing in it.
    if (typing && el.contains(document.activeElement)) return;
    const k = el.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.k : undefined;
    el.innerHTML = html;
    if (k) el.querySelector<HTMLElement>(`[data-k="${CSS.escape(k)}"]`)?.focus({ preventScroll: true });
  };
  /** Somebody else's plot is remembered only while it is the one on the stage. */
  const remember = () => write(SHARED, now.shared ? M.HASH + M.encode(now.s) : '', true);
  const draw = (typing = false) => {
    const { s } = now;
    if (picked && !s.items.some((i) => i.id === picked)) picked = null;
    stage.style.setProperty('--r', String(s.width / s.depth));
    put(stage, stageHtml(s, t, picked), typing);
    put(pick, pickedHtml(s, t, picked), typing);
    put(inputs, inputsHtml(s, t, fresh), typing);
    put(mixList, mixesHtml(s, t), typing);
    fresh = new Set();
    root.querySelectorAll<HTMLInputElement>('[data-f]').forEach((f) => { const v = s[f.dataset.f as 'band']; if (f.value !== v && !(typing && f === document.activeElement)) f.value = v; });
    root.querySelectorAll<HTMLInputElement>('[data-dim]').forEach((f) => { f.value = M.lengthOf(s[f.dataset.dim as 'width'], METRIC).toLocaleString(INTL_LOCALE[LANG], { maximumFractionDigits: 1 }); });
    root.querySelectorAll<HTMLButtonElement>('[data-add],[data-gear]').forEach((b) => { b.disabled = s.items.length >= M.MAX.items; });
    $<HTMLButtonElement>('[data-newch]').disabled = s.inputs.length >= M.MAX.inputs;
    $<HTMLButtonElement>('[data-undo]').disabled = !past.length;
    shared.hidden = !now.shared;
  };
  const when = new Intl.DateTimeFormat(INTL_LOCALE[LANG], { month: 'short', day: 'numeric' });
  function drawMine() {
    const all = kept(box);
    $('[data-count]').textContent = String(all.length);
    // The page never moves for it: the list is always there, closed.
    put(list, all.map((k) => {
      const s = M.decode(k.code)!, name = s.band || t('No name yet');
      return `<p><button type="button" data-open="${k.id}" data-k="o-${k.id}"${k.id === now.id && !now.shared ? ' aria-current="true"' : ''}><b>${esc(name)}</b><span>${esc([s.event, when.format(k.at)].filter(Boolean).join(' · '))}</span></button><button type="button" class="pm-b" data-drop="${k.id}" data-k="d-${k.id}" aria-label="${esc(`${t('Delete')}: ${name}`)}">${esc(t('Delete'))}</button></p>`;
    }).join('') + `${all.length ? '' : `<p>${esc(t('Your first change is saved here.'))}</p>`}<button type="button" class="pm-b" data-new data-k="new">${esc(t('New plot'))}</button>`, false);
  }

  /* ── every change goes through here, so Undo brings any of them back ── */
  const go = (step: Step) => { past.push(now); if (past.length > 50) past.shift(); now = step; };
  const change = (s: M.PlotSheet, o: { key?: string; typing?: boolean } = {}) => {
    if (s === now.s) return;
    const first = now.shared;
    if (o.key && o.key === last) now = { ...now, s };
    // Somebody else's plot becomes a new one of yours at the first change; the ones you had stay as they are.
    else go({ id: first ? newId() : now.id, s, shared: false, ...(first ? { born: true } : {}) });
    if (first) { remember(); say(t('Saved here as a new plot.')); }
    last = o.key ?? '';
    draw(o.typing);
    later();
  };
  /** Another plot on the stage. The one you were on is saved first. */
  const show = (step: Step) => { if (timer) save(); go(step); remember(); picked = null; last = ''; draw(); drawMine(); };
  const undo = () => {
    const back = past.pop(), was = now;
    if (!back) return;
    now = back; last = '';
    // Back to somebody's plot as it came: the copy its first change had made goes too.
    if (was.born && back.shared) { clearTimeout(timer); timer = 0; drop(box, was.id); drawMine(); } else later();
    remember(); draw();
    say(t('Undone'));
  };

  const shareIn = (code: unknown): Step | null => {
    const s = M.fromHash(code);
    if (!s) return null;
    shared.innerHTML = `<p><b>${esc(t('This plot came from a link.'))}</b> ${esc(t('Download it, or change it and it’s saved here as a new plot. Yours stay as they are.'))}</p><button type="button" class="pm-b" data-back>${esc(t(kept(box).length ? 'Back to my plot' : 'Start my own'))}</button>`;
    return { id: newId(), s, shared: true };
  };
  const own = (): Step => {
    const k = kept(box)[0];
    return { id: k?.id ?? newId(), s: (k && open(box, k.id)) || M.fromTemplate('rock4', t, METRIC), shared: false };
  };

  const adding = (what: Parameters<typeof M.add>[1]) => {
    const w = stage.clientWidth, had = new Set(now.s.inputs.map((c) => c.id));
    const r = M.add(now.s, what, t, {}, w ? 48 / w : 0);
    if (!r) return;
    fresh = new Set(r.sheet.inputs.filter((c) => !had.has(c.id)).map((c) => c.id));
    picked = r.id;
    change(r.sheet);
    const name = M.calledOf(r.sheet.items.at(-1)!, t);
    if (!past.at(-1)?.shared) say(t(r.sheet.inputs.length >= M.MAX.inputs ? 'The input list is full: 48 channels.' : `${name} is on stage`));
  };
  const takeOff = (id: string) => { const i = now.s.items.find((x) => x.id === id); if (!i) return; picked = null; change(M.remove(now.s, id)); say(t(`${M.calledOf(i, t)} is off the stage`)); stage.focus({ preventScroll: true }); };

  /* ── the files ── */
  const page = () => sheetPage(now.s, t, { metric: METRIC, locale: INTL_LOCALE[LANG] });
  const give = (blob: Blob, ext: string) => {
    const a = document.createElement('a'), url = URL.createObjectURL(blob);
    a.href = url; a.download = `${fileName(now.s)}.${ext}`;
    a.click(); // not in the document: nothing on the page listens to this click
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    demoComplete(root);
  };
  const files = {
    pdf: async () => {
      const [{ wordsPdf, picturePdf, writable }, { paint, blobOf }] = await Promise.all([import('./pdf'), import('./paint')]);
      const p = page();
      let bytes: Uint8Array;
      if (writable(p)) bytes = wordsPdf(p);
      else { const cv = paint(p, 3); bytes = picturePdf(p, new Uint8Array(await (await blobOf(cv, 'image/jpeg', 0.92)).arrayBuffer()), cv.width, cv.height); }
      give(new Blob([bytes as BlobPart], { type: 'application/pdf' }), 'pdf');
    },
    png: async () => { const { paint, blobOf } = await import('./paint'); give(await blobOf(paint(page()), 'image/png'), 'png'); },
  };
  const file = (kind: 'pdf' | 'png') => files[kind]().then(() => say(t(kind === 'pdf' ? 'PDF ready, on one page.' : 'PNG ready.')), () => say(t('That didn’t work. Load the page again and retry: your plot is saved.')));
  const link = async () => {
    const url = M.linkOf(location.href, now.s);
    if (await copyText(url)) { say(t('Link copied. Whoever opens it sees this plot and can download it.')); demoComplete(root); return; }
    say(t('Copy the link from here:'), 0);
    const f = document.createElement('input');
    f.readOnly = true; f.value = url; f.setAttribute('aria-label', t('Link to this plot'));
    note.append(f); f.focus(); f.select();
  };

  /** The page's own bar in Facebook's and Instagram's browser: what is drawn here goes along to the real one. */
  setPageAddress(() => (now.shared || M.encode(now.s) !== M.encode(M.fromTemplate('rock4', t, METRIC)) ? M.linkOf(location.href, now.s) : location.href));

  /* ── buttons ── */
  const focus = (el: HTMLElement | null | undefined) => (el ?? stage).focus({ preventScroll: true });
  /** The button at the same place in the list, now that one is gone; the last one, or what comes after the list. */
  const nextOf = (all: NodeListOf<HTMLElement>, n: number, after: string) => focus(all[Math.min(n, all.length - 1)] ?? $(after));
  const placeOf = (all: NodeListOf<HTMLElement>, el: HTMLElement) => [...all].indexOf(el);
  root.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b || b.closest('[data-stage]')) return;
    const d = b.dataset, held = b === document.activeElement;
    if ('t' in d) { picked = null; change(M.fromTemplate(d.t!, t, METRIC, now.s)); say(t('A new stage. Undo brings the last one back.')); }
    else if ('add' in d) adding({ key: d.add! });
    else if ('gear' in d) adding({ kind: d.gear as M.MakerKind });
    else if ('sings' in d && picked) change(M.setSings(now.s, picked, !now.s.items.find((i) => i.id === picked)?.sings, t));
    else if ('turn' in d && picked) change(M.turn(now.s, picked), { key: `turn:${picked}` });
    else if ('off' in d && picked) takeOff(picked);
    else if ('ch' in d) { const all = () => root.querySelectorAll<HTMLElement>('[data-ch]'), n = placeOf(all(), b); change(M.removeChannel(now.s, d.ch!)); nextOf(all(), n, '[data-newch]'); }
    else if ('newch' in d) { change(M.addChannel(now.s)); inputs.querySelector<HTMLInputElement>('li:last-child input')?.focus(); }
    else if ('undo' in d) undo();
    else if ('pdf' in d) void file('pdf');
    else if ('png' in d) void file('png');
    else if ('link' in d) void link();
    else if ('back' in d) { show(own()); focus(stage); }
    else if ('new' in d) show({ id: newId(), s: M.fromTemplate('rock4', t, METRIC), shared: false });
    else if ('open' in d) { const s = open(box, d.open!); if (s) show({ id: d.open!, s, shared: false }); }
    else if ('drop' in d) {
      if (!('sure' in d)) { d.sure = ''; b.textContent = t('Delete for good?'); b.removeAttribute('aria-label'); return; }
      const gone = d.drop!, n = placeOf(list.querySelectorAll('[data-drop]'), b);
      if (gone === now.id) { clearTimeout(timer); timer = 0; }
      drop(box, gone);
      if (gone === now.id) { now = own(); remember(); picked = null; }
      for (let i = past.length - 1; i >= 0; i--) if (past[i].id === gone) past.splice(i, 1);
      warned = false;
      draw(); drawMine();
      nextOf(list.querySelectorAll('[data-open]'), n, '[data-new]');
      say(t('Deleted'));
    }
    // A button that went away, or that can't be pressed any more, hands the keyboard to the stage.
    if (held && (document.activeElement === document.body || (document.activeElement as HTMLButtonElement | null)?.disabled)) focus(stage);
  });

  /* ── words ── */
  root.addEventListener('input', (e) => {
    const f = e.target as HTMLInputElement, d = f.dataset, s = now.s, v = f.value;
    const key = `text:${d.k}:${d.name ?? d.who ?? ''}`, typed = (next: M.PlotSheet) => change(next, { key, typing: true });
    if (d.f === 'notes') { typed({ ...s, notes: M.cleanNotes(v) }); if (v.split('\n').length > M.MAX.noteLines) say(t('Notes take six lines: what comes after goes on the sixth.')); }
    else if (d.f) typed({ ...s, [d.f]: v });
    // From the name it had before you started typing: on the way, a half-written one may be a colleague's.
    else if (d.name) typed(M.rename(typing(key) ? past.at(-1)!.s : s, d.name, v, t));
    else if (d.who) typed(M.setMix(s, d.who, { who: v }));
    else if (d.wants) typed(M.setMix(s, d.wants, { wants: v }));
    else if (d.src) typed(M.editChannel(s, d.src, { source: v }));
    else if (d.mic) typed(M.editChannel(s, d.mic, { mic: v }));
  });
  root.addEventListener('change', (e) => {
    const f = e.target as HTMLInputElement, dim = f.dataset.dim as 'width' | 'depth' | undefined;
    last = '';
    if (f.dataset.f) f.value = now.s[f.dataset.f as 'notes'];
    if (!dim) return;
    const n = Number(f.value.replace(',', '.'));
    if (f.value.trim() && Number.isFinite(n) && n > 0) change({ ...now.s, [dim]: M.cmOf(n, METRIC) });
    draw();
  });

  $<HTMLTextAreaElement>('[data-f=notes]').addEventListener('beforeinput', (e) => {
    if (e.inputType !== 'insertLineBreak' && e.inputType !== 'insertParagraph') return;
    const f = e.target as HTMLTextAreaElement, left = f.value.slice(0, f.selectionStart) + f.value.slice(f.selectionEnd);
    if (left.split('\n').length < M.MAX.noteLines) return;
    e.preventDefault();
    say(t('Notes take six lines.'));
  });

  // Tab never lands under the bar: the CSS margins do it for most fields, but not for the notes.
  root.addEventListener('keyup', (e) => {
    const el = e.target as HTMLElement, bar = $('.pm-dock');
    if (e.key !== 'Tab' || bar.contains(el)) return;
    const r = el.getBoundingClientRect(), over = r.bottom + 12 - bar.getBoundingClientRect().top;
    if (over > 0) scrollBy(0, Math.min(over, Math.max(0, r.top - 90)));
  });

  /* ── the stage: a finger, a mouse, the keys, a screen reader ── */
  stage.tabIndex = -1;
  let drag: { id: string; pid: number; x: number; y: number; dx: number; dy: number; moved: boolean; el: HTMLElement } | null = null;
  const at = (e: PointerEvent) => { const r = stage.getBoundingClientRect(); return { x: (e.clientX - r.left - stage.clientLeft) / stage.clientWidth, y: (e.clientY - r.top - stage.clientTop) / stage.clientHeight }; };
  const inside = (v: number) => Math.min(0.97, Math.max(0.03, v));
  stage.addEventListener('pointerdown', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('.pmk');
    if (drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (!el) { if (picked) { picked = null; draw(); } return; }
    e.preventDefault();
    el.focus({ preventScroll: true });
    el.setPointerCapture(e.pointerId);
    const p = at(e), i = now.s.items.find((x) => x.id === el.dataset.id)!;
    drag = { id: i.id, pid: e.pointerId, x: e.clientX, y: e.clientY, dx: i.x - p.x, dy: i.y - p.y, moved: false, el };
    el.classList.add('up');
  });
  stage.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pid) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
    drag.moved = true;
    const p = at(e);
    drag.el.style.left = `${inside(p.x + drag.dx) * 100}%`;
    drag.el.style.top = `${inside(p.y + drag.dy) * 100}%`;
  });
  const up = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.pid) return;
    const { id, moved, el, dx, dy } = drag;
    drag = null;
    el.classList.remove('up');
    if (moved && e.type === 'pointerup') { picked = id; const p = at(e); change(M.move(now.s, id, p.x + dx, p.y + dy)); return; }
    if (!moved && e.type === 'pointerup') picked = picked === id ? null : id;
    draw();
  };
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);
  // Enter, Space and a screen reader press the button with no pointer: a click that counts no taps. A finger's is already done above.
  stage.addEventListener('click', (e) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('.pmk')?.dataset.id;
    if (!id || e.detail) return;
    picked = picked === id ? null : id;
    draw();
  });
  /** Where the arrows took it, once they stop. */
  let quiet = 0;
  const place = (id: string) => {
    clearTimeout(quiet);
    quiet = window.setTimeout(() => {
      const i = now.s.items.find((x) => x.id === id);
      if (i) $('[data-where]').textContent = t(`${M.calledOf(i, t)}: ${Math.round(i.x * 100)}% from the left, ${Math.round(i.y * 100)}% from the back`);
    }, 700);
  };
  stage.addEventListener('keydown', (e) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('.pmk')?.dataset.id;
    const i = now.s.items.find((x) => x.id === id);
    if (!i || !id || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); return takeOff(id); }
    const d = e.shiftKey ? 0.05 : 0.01;
    const v = ({ ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] } as Record<string, [number, number]>)[e.key];
    if (!v) return;
    e.preventDefault();
    const same = picked === id, to = M.move(now.s, id, i.x + v[0], i.y + v[1]), at = to.items.find((x) => x.id === id)!;
    picked = id;
    // The button under the keys stays the same one, so a screen reader doesn't read it again at every step.
    change(to, { key: `move:${id}`, typing: same });
    const el = stage.querySelector<HTMLElement>(`[data-id="${id}"]`)!;
    el.style.left = `${+(at.x * 100).toFixed(2)}%`; el.style.top = `${+(at.y * 100).toFixed(2)}%`;
    place(id);
  });
  addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() !== 'z' || e.shiftKey || !(e.metaKey || e.ctrlKey) || !past.length) return;
    const on = document.activeElement;
    if (on instanceof HTMLInputElement || on instanceof HTMLTextAreaElement || (on && on !== document.body && !root.contains(on))) return;
    e.preventDefault();
    undo();
  });

  /* ── what to open first: a link's plot, the last one kept here, or a four-piece ── */
  const w = window as unknown as { __bwPlot?: string };
  /** A link was opened: its plot goes on the stage, or a word says it can't. False when there was none. */
  const arrive = () => {
    const code = w.__bwPlot;
    delete w.__bwPlot;
    if (!code) return false;
    const step = shareIn(code);
    if (!step) { say(t('This link doesn’t hold a plot we can read. Ask for a new one.'), 20000); return true; }
    if (timer) save();
    now = step; remember(); past.length = 0; picked = null; last = '';
    return true;
  };
  const toTool = () => (root.closest('section') ?? root).scrollIntoView?.();
  const came = arrive();
  if (!now.shared) { now = shareIn(storageGet(SHARED, 'session')) ?? own(); remember(); }
  draw(); drawMine();
  // Whoever opens a link wants the plot, or the word about it, not the page's headline.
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
  addEventListener('bw-plot', () => { if (arrive()) { draw(); drawMine(); toTool(); } });
}
