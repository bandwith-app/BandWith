/**
 * The free stage plot maker at work (/stage-plot-maker/): fingers, mouse and
 * keys on the stage, the PNG and the PDF. The rules are in model.ts, the words
 * in view.ts; Undo, saving and the link in maker/desk.ts.
 */
import { t, LANG } from '../../i18n/runtime';
import { INTL_LOCALE } from '../../i18n/langs';
import { demoComplete } from '../../core/track';
import { storageGet } from '../../core/storage';
import { about } from '../maker/about';
import { openDesk, put } from '../maker/desk';
import { give, pdfOf } from '../maker/files';
import * as M from './model';
import { plots, SHARED } from './shelf';
import { fileName, sheetPage } from './sheet';
import { inputsHtml, mixesHtml, pickedHtml, stageHtml } from './view';

/** The unit the visitor picked, kept in this browser. */
const UNIT = 'bw-plot-unit';

export function initPlotMaker(root: HTMLElement | null) {
  if (!root) return;
  const [stage, pick, inputs, mixList] = ['[data-stage]', '[data-pick]', '[data-inputs]', '[data-mixes]'].map((q) => root.querySelector<HTMLElement>(q)!);
  let picked: string | null = null, fresh = new Set<string>();
  const chosen = storageGet(UNIT);
  let metric = chosen ? chosen === 'm' : M.metricFor(navigator.languages ?? [], LANG);

  const desk = openDesk<M.PlotSheet>({
    root, tool: 'stage-plot', stage, shelf: plots, shared: SHARED, encode: M.encode, decode: M.decode, example: (s) => (M.isExample(s, t, false) || M.isExample(s, t, true)), nothing: (s) => !s.items.length && !s.inputs.length,
    link: { hash: M.HASH, left: '__bwPlot', event: 'bw-plot' },
    first: () => M.fromTemplate('rock4', t, metric),
    leave: () => { picked = null; },
    draw: (typing) => {
      const s = desk.s;
      if (picked && !s.items.some((i) => i.id === picked)) picked = null;
      stage.style.setProperty('--r', String(s.width / s.depth));
      put(stage, stageHtml(s, t, picked), typing);
      put(pick, pickedHtml(s, t, picked), typing);
      put(inputs, inputsHtml(s, t, fresh), typing);
      put(mixList, mixesHtml(s, t), typing);
      fresh = new Set();
      root.querySelectorAll<HTMLInputElement>('[data-f]').forEach((f) => { const v = s[f.dataset.f as 'band']; if (f.value !== v && !(typing && f === document.activeElement)) f.value = v; });
      const unit = $<HTMLButtonElement>('[data-unit]');
      unit.textContent = metric ? 'm' : 'ft';
      unit.setAttribute('aria-label', t(metric ? 'Show the stage in feet' : 'Show the stage in meters'));
      root.querySelectorAll<HTMLInputElement>('[data-dim]').forEach((f) => { f.value = M.lengthOf(s[f.dataset.dim as 'width'], metric).toLocaleString(INTL_LOCALE[LANG], { maximumFractionDigits: 1 }); });
      root.querySelectorAll<HTMLButtonElement>('[data-add],[data-gear]').forEach((b) => { b.disabled = s.items.length >= M.MAX.items; });
      $<HTMLButtonElement>('[data-newch]').disabled = s.inputs.length >= M.MAX.inputs;
    },
    words: {
      full: t('You have 20 plots here, so this one isn’t saved. Delete one you don’t need, or copy the link.'),
      blocked: t('This browser doesn’t let the page save. Copy the link or download the PDF before you leave.'),
      unsaved: t('This plot isn’t saved here. Copy the link or download the PDF to keep it, or tap again to go on.'),
      away: t('The plot you had wasn’t saved here. Undo brings it back.'),
      none: t('No name yet'), first: t('Your first change is saved here.'), fresh: t('New plot'),
      saved: t('Saved here as a new plot.'), came: t('This plot came from a link.'), cameMore: t('Download it, or change it and it’s saved here as a new plot. Yours stay as they are.'),
      back: t('Back to my plot'), own: t('Start my own'), broken: t('This link doesn’t hold a plot we can read. Ask for a new one.'),
      copied: t('Link copied. Whoever opens it sees this plot and can download it.'), link: t('Link to this plot'),
    },
  });
  const { $, say, change, draw } = desk;

  const adding = (what: Parameters<typeof M.add>[1]) => {
    const w = stage.clientWidth, had = new Set(desk.s.inputs.map((c) => c.id));
    const r = M.add(desk.s, what, t, {}, w ? 48 / w : 0);
    if (!r) return;
    fresh = new Set(r.sheet.inputs.filter((c) => !had.has(c.id)).map((c) => c.id));
    picked = r.id;
    change(r.sheet);
    const name = M.calledOf(r.sheet.items.at(-1)!, t);
    if (!desk.justTaken()) say(r.sheet.inputs.length >= M.MAX.inputs ? t('The input list is full: 48 channels.') : about(t, (it) => `${it} is on stage`, name));
  };
  const takeOff = (id: string) => { const i = desk.s.items.find((x) => x.id === id); if (!i) return; picked = null; change(M.remove(desk.s, id)); say(about(t, (it) => `${it} is off the stage`, M.calledOf(i, t))); stage.focus({ preventScroll: true }); };

  /* ── the files ── */
  const page = () => sheetPage(desk.s, t, { metric, locale: INTL_LOCALE[LANG] });
  const files = {
    pdf: () => pdfOf([page()]),
    png: async () => { const { paint, blobOf } = await import('../maker/paint'); return blobOf(paint(page()), 'image/png'); },
  };
  const file = (kind: 'pdf' | 'png') => files[kind]().then((blob) => { give(blob, `${fileName(desk.s)}.${kind}`); demoComplete(root); say(t(kind === 'pdf' ? 'PDF ready, on one page.' : 'PNG ready.')); desk.done(); }).catch(() => say(t('That didn’t work. Load the page again and retry: your plot is saved.')));

  /* ── buttons ── */
  root.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b || b.closest('[data-stage]')) return;
    const d = b.dataset, held = b === document.activeElement;
    if (desk.press(b)) { /* Undo, the link, the plots kept here */ }
    else if ('t' in d) {
      const was = picked;
      picked = null;
      const old = desk.begin(M.fromTemplate(d.t!, t, metric, desk.s));
      if (!old) picked = was; else say(t(old === 'kept' ? 'A new plot. The one you had is kept in Your plots here.' : 'A new stage. Undo brings the last one back.'));
    }
    else if ('unit' in d) {
      metric = !metric;
      try { localStorage.setItem(UNIT, metric ? 'm' : 'ft'); } catch { /* kept until the page is left */ }
      draw();
    }
    else if ('add' in d) adding({ key: d.add! });
    else if ('gear' in d) adding({ kind: d.gear as M.MakerKind });
    else if ('sings' in d && picked) change(M.setSings(desk.s, picked, !desk.s.items.find((i) => i.id === picked)?.sings, t));
    else if ('turn' in d && picked) change(M.turn(desk.s, picked), { key: `turn:${picked}` });
    else if ('off' in d && picked) takeOff(picked);
    else if ('ch' in d) { const all = () => root.querySelectorAll<HTMLElement>('[data-ch]'), n = desk.placeOf(all(), b); change(M.removeChannel(desk.s, d.ch!)); desk.nextOf(all(), n, '[data-newch]'); }
    else if ('newch' in d) { change(M.addChannel(desk.s)); inputs.querySelector<HTMLInputElement>('li:last-child input')?.focus(); }
    else if ('pdf' in d) void file('pdf');
    else if ('png' in d) void file('png');
    if (held) desk.keepFocus();
  });

  /* ── words ── */
  root.addEventListener('input', (e) => {
    const f = e.target as HTMLInputElement, d = f.dataset, s = desk.s, v = f.value;
    const key = `text:${d.k}:${d.name ?? d.who ?? ''}`, typed = (next: M.PlotSheet) => change(next, { key, typing: true });
    if (d.f === 'notes') { typed({ ...s, notes: M.cleanNotes(v) }); if (v.split('\n').length > M.MAX.noteLines) say(t('Notes take six lines: what comes after goes on the sixth.')); }
    else if (d.f) typed({ ...s, [d.f]: v });
    // From the name it had before you started typing: on the way, a half-written one may be a colleague's.
    else if (d.name) typed(M.rename(desk.before(key), d.name, v, t));
    else if (d.who) typed(M.setMix(s, d.who, { who: v }));
    else if (d.wants) typed(M.setMix(s, d.wants, { wants: v }));
    else if (d.src) typed(M.editChannel(s, d.src, { source: v }));
    else if (d.mic) typed(M.editChannel(s, d.mic, { mic: v }));
  });
  root.addEventListener('change', (e) => {
    const f = e.target as HTMLInputElement, dim = f.dataset.dim as 'width' | 'depth' | undefined;
    desk.settle();
    if (f.dataset.f) f.value = desk.s[f.dataset.f as 'notes'];
    if (!dim) return;
    const n = Number(f.value.replace(',', '.'));
    // The field may have let go with the keyboard on its way to the next one: drawn once it is there.
    setTimeout(() => {
      if (f.value.trim() && Number.isFinite(n) && n > 0) change({ ...desk.s, [dim]: M.cmOf(n, metric) });
      draw();
    });
  });

  $<HTMLTextAreaElement>('[data-f=notes]').addEventListener('beforeinput', (e) => {
    if (e.inputType !== 'insertLineBreak' && e.inputType !== 'insertParagraph') return;
    const f = e.target as HTMLTextAreaElement, left = f.value.slice(0, f.selectionStart) + f.value.slice(f.selectionEnd);
    if (left.split('\n').length < M.MAX.noteLines) return;
    e.preventDefault();
    say(t('Notes take six lines.'));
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
    const p = at(e), i = desk.s.items.find((x) => x.id === el.dataset.id)!;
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
    if (moved && e.type === 'pointerup') { picked = id; const p = at(e); change(M.move(desk.s, id, p.x + dx, p.y + dy)); return; }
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
      const i = desk.s.items.find((x) => x.id === id);
      if (i) $('[data-where]').textContent = about(t, (it) => `${it}: ${Math.round(i.x * 100)}% from the left, ${Math.round(i.y * 100)}% from the back`, M.calledOf(i, t));
    }, 700);
  };
  stage.addEventListener('keydown', (e) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('.pmk')?.dataset.id;
    const i = desk.s.items.find((x) => x.id === id);
    if (!i || !id || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); return takeOff(id); }
    const d = e.shiftKey ? 0.05 : 0.01;
    const v = ({ ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] } as Record<string, [number, number]>)[e.key];
    if (!v) return;
    e.preventDefault();
    const same = picked === id, to = M.move(desk.s, id, i.x + v[0], i.y + v[1]), at = to.items.find((x) => x.id === id)!;
    picked = id;
    // The button under the keys stays the same one, so a screen reader doesn't read it again at every step.
    change(to, { key: `move:${id}`, typing: same });
    const el = stage.querySelector<HTMLElement>(`[data-id="${id}"]`)!;
    el.style.left = `${+(at.x * 100).toFixed(2)}%`; el.style.top = `${+(at.y * 100).toFixed(2)}%`;
    place(id);
  });

  desk.start();
}
