/**
 * The free setlist maker at work (/setlist-maker/): typing, pasting, dragging
 * and moving with the keys, the paper that follows, the copies you take away.
 * The rules are in model.ts, the pasted lists in paste.ts, the paper in
 * sheet.ts, the words in view.ts; Undo, saving and the link in maker/desk.ts.
 */
import { t, LANG } from '../../i18n/runtime';
import { demoComplete } from '../../core/track';
import { about, esc } from '../maker/about';
import { openDesk, put } from '../maker/desk';
import { give, pdfOf } from '../maker/files';
import { svgOf } from '../maker/svg';
import * as M from './model';
import { heard, parseList } from './paste';
import { bandPages, blankPage, fileName, nameOf, pageOf, stagePages, tableOf, textOf } from './sheet';
import { setlists, SHARED } from './shelf';
import { setsHtml, SHUT, tabsHtml, timeHtml, totalHtml, type Out } from './view';

const PAPER = { metric: LANG !== 'en' };
/** A whole number inside its limits, or null. */
const whole = (v: string, lo: number, hi: number) => (/^\d+$/.test(v.trim()) && Number(v) >= lo && Number(v) <= hi ? Number(v) : null);

/** A table on the clipboard: as a table for a document, with tabs for the rest. */
async function copyRich(html: string, text: string): Promise<boolean> {
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]);
    return true;
  } catch { /* no ClipboardItem here, or not allowed: the copy event */ }
  let ok = false;
  const on = (e: ClipboardEvent) => { e.preventDefault(); e.clipboardData?.setData('text/html', html); e.clipboardData?.setData('text/plain', text); ok = !!e.clipboardData; };
  document.addEventListener('copy', on);
  try { document.execCommand('copy'); } catch { ok = false; }
  document.removeEventListener('copy', on);
  return ok;
}

export function initSetlistMaker(root: HTMLElement | null) {
  if (!root) return;
  const [sets, paper, tabs, total, where] = ['[data-sets]', '[data-onpaper]', '[data-tabs]', '[data-total]', '[data-where]'].map((q) => root.querySelector<HTMLElement>(q)!);
  let out: Out = { ...SHUT }, page = 0;
  /** A field is letting go, and the keyboard is on its way to the next one: the rows stay the same ones. */
  let going = false;
  sets.tabIndex = -1;
  if (PAPER.metric) paper.classList.add('a4');

  const desk = openDesk<M.Show>({
    root, tool: 'setlist', stage: sets, shelf: setlists, shared: SHARED, encode: M.encode, decode: M.decode, example: (s) => M.isExample(s, t), nothing: (s) => !M.showTime(s).songs,
    link: { hash: M.HASH, left: '__bwSetlist', event: 'bw-setlist' },
    first: () => M.fromTemplate('original', t),
    leave: () => { out = { ...SHUT }; page = 0; },
    draw: (typing) => {
      const s = desk.s, busy = document.activeElement;
      if (out.open && !M.whereIs(s, out.open)) out.open = null;
      const html = setsHtml(s, t, out);
      if (!going) put(sets, html, typing);
      // While somebody types in a row, what is around it still follows: the times, and the names it is read out with.
      if (typing) {
        const now = document.createElement('template'); now.innerHTML = html;
        const [to, from] = [sets, now.content].map((x) => [...x.querySelectorAll('[aria-label],option')]);
        if (to.length === from.length) to.forEach((el, i) => { const l = from[i].getAttribute('aria-label'); if (l !== null) el.setAttribute('aria-label', l); else el.textContent = from[i].textContent; });
      }
      if (typing) for (const x of s.sets) { const el = sets.querySelector(`[data-time="${x.id}"]`); if (el) el.innerHTML = timeHtml(x, s.gap, t); }
      total.innerHTML = totalHtml(s, t);
      root.querySelectorAll<HTMLInputElement>('[data-f]').forEach((f) => { const v = s[f.dataset.f as 'band']; if (f.value !== v && !(typing && f === busy)) f.value = v; });
      const gap = $<HTMLInputElement>('[data-gap]');
      if (gap !== busy) gap.value = String(s.gap);
      for (const k of ['keys', 'notes'] as const) $(`[data-flag=${k}]`).setAttribute('aria-pressed', String(s[k]));
      $<HTMLButtonElement>('[data-addset]').disabled = s.sets.length >= M.MAX.sets;
      sheet();
    },
    words: {
      full: t('You have 20 setlists here, so this one isn’t saved. Delete one you don’t need, or copy the link.'),
      blocked: t('This browser doesn’t let the page save. Copy the link or download the PDF before you leave.'),
      unsaved: t('This setlist isn’t saved here. Copy the link or download the PDF to keep it, or tap again to go on.'),
      away: t('The setlist you had wasn’t saved here. Undo brings it back.'),
      none: t('No name yet'), first: t('Your first change is saved here.'), fresh: t('New setlist'),
      saved: t('Saved here as a new setlist.'), came: t('This setlist came from a link.'), cameMore: t('Download it, or change it and it’s saved here as a new setlist. Yours stay as they are.'),
      back: t('Back to my setlist'), own: t('Start my own'), broken: t('This link doesn’t hold a setlist we can read. Ask for a new one.'),
      copied: t('Link copied. Whoever opens it sees this setlist and can download it.'), link: t('Link to this setlist'),
    },
  });
  const { $, say, change, draw } = desk;
  /** The words in a title and in the twin that gives it its height. */
  const retitle = (f: HTMLElement & { value: string }, v = f.value) => { if (f.value !== v) f.value = v; f.parentElement!.dataset.v = v; };

  /** The page of the set you are on, as it will be printed. */
  function sheet() {
    const s = desk.s;
    page = Math.min(page, s.sets.length - 1);
    const p = pageOf(s, page, t, PAPER);
    put(tabs, tabsHtml(s, page, t), false);
    paper.innerHTML = p ? svgOf(p, `${t('Stage sheet')}: ${nameOf(s.sets[page], page, t)}`) : `<p>${esc(t('Add a song and its page shows up here.'))}</p>`;
  }
  const turnTo = (n: number) => { if (n >= 0 && n !== page) { page = n; sheet(); } };
  const setOf = (el: Element) => desk.s.sets.findIndex((x) => x.id === el.closest<HTMLElement>('[data-set]')?.dataset.set);
  const byKey = (k: string) => sets.querySelector<HTMLElement>(`[data-k="${k}"]`);
  /** To the keyboard and in sight: over the bar, under the menu. */
  const onto = (k: string) => { const el = byKey(k); if (el) { desk.focus(el); el.scrollIntoView?.({ block: 'nearest' }); } };
  const tell = (msg: string) => { where.textContent = ''; setTimeout(() => { where.textContent = msg; }, 60); };

  /* ── songs in ── */
  /** A set's paste box: out or away, and what is in it. */
  const box = (id: string, open: boolean, text = out.text[id] ?? '') => { out = { ...out, paste: [...out.paste.filter((x) => x !== id), ...(open ? [id] : [])], text: { ...out.text, [id]: text } }; };
  /** Lines into a set. What doesn't fit stays in that set's paste box, as it was. */
  const bring = (setId: string, text: string, loud: boolean, boxed = false) => {
    const r = M.addList(desk.s, setId, parseList(text));
    if (boxed) box(setId, r.left.length > 0, r.left.join('\n'));
    // A list that came in another way leaves what you were writing in the box, and goes under it.
    else if (r.left.length) box(setId, true, [...(out.text[setId]?.trim() ? [out.text[setId]] : []), ...r.left].join('\n'));
    if (r.show === desk.s) { draw(); if (r.left.length) say(heard(r, t)); return null; }
    change(r.show);
    if (desk.justTaken()) return r.last;
    if (loud || r.left.length) say(heard(r, t)); else tell(heard(r, t));
    return r.last;
  };
  const fresh = (id: string) => setTimeout(() => { sets.querySelector(`[data-row="${id}"]`)?.classList.add('new'); });
  root.addEventListener('submit', (e) => {
    const f = (e.target as HTMLElement).closest<HTMLFormElement>('[data-add]');
    if (!f) return;
    e.preventDefault();
    const field = f.querySelector('input')!, id = f.dataset.add!, text = field.value;
    if (!text.trim()) return desk.focus(field);
    const last = bring(id, text, false);
    if (last) fresh(last);
    onto(`a-${id}`);
  });
  root.addEventListener('paste', (e) => {
    const f = (e.target as HTMLElement).closest<HTMLInputElement>('[data-new-song]'), text = e.clipboardData?.getData('text/plain') ?? '';
    if (!f || !/[\r\n]/.test(text.trim())) return;
    e.preventDefault();
    const id = f.closest<HTMLElement>('[data-add]')!.dataset.add!;
    // Where it would have gone in the field, with what was already typed there.
    const v = f.value, from = f.selectionStart ?? v.length;
    bring(id, v.slice(0, from) + text + v.slice(f.selectionEnd ?? from), true);
    onto(`a-${id}`);
  });

  /* ── the copies ── */
  const oops = () => say(t('That didn’t work. Copy the link to keep your setlist, then load the page again.'));
  const some = () => { if (M.showTime(desk.s).songs) return true; say(t('Add a song first. For an empty page, take the empty template.')); return false; };
  const file = (kind: 'stage' | 'band' | 'blank') => {
    if (kind !== 'blank' && !some()) return;
    const pages = kind === 'blank' ? [blankPage(t, PAPER)] : (kind === 'band' ? bandPages : stagePages)(desk.s, t, PAPER);
    void pdfOf(pages, true).then((blob) => {
      give(blob, `${fileName(desk.s, kind)}.pdf`);
      demoComplete(root);
      say(t(pages.length === 1 ? 'PDF ready, on one page.' : kind === 'stage' ? 'PDF ready, with one page for each set.' : `PDF ready, on ${pages.length} pages.`));
      if (kind !== 'blank') desk.done();
    }).catch(oops);
  };
  const copyTable = async () => {
    const { html, text } = tableOf(desk.s, t), copied = t('Table copied. Paste it into a document or a spreadsheet.');
    if (await copyRich(html, text)) { say(copied); demoComplete(root); desk.done(); } else await desk.copy(text, copied, t('The setlist as a table'), t('Copy it from here:'));
  };

  /* ── buttons ── */
  /** Off the list; the keyboard goes to the row that takes its place, or to the box for a new one. */
  const takeOff = (id: string) => {
    const at = M.whereIs(desk.s, id);
    if (!at) return;
    const x = desk.s.sets[at.set], name = M.isSong(at.row) ? at.row.title : t('Encore');
    change(M.remove(desk.s, id));
    const rows = desk.s.sets[at.set].rows, next = rows[Math.min(at.at, rows.length - 1)];
    onto(next ? `h-${next.id}` : `a-${x.id}`);
    say(about(t, (it) => `${it} is off the list`, name));
  };
  const step = (id: string, d: 1 | -1, focus: string) => {
    const to = M.step(desk.s, id, d);
    if (to === desk.s) return;
    page = M.whereIs(to, id)!.set;
    change(to, { key: `move:${id}` });
    // At the first or the last place that button can't be pressed any more: the handle takes over.
    const b = byKey(focus) as HTMLButtonElement | null;
    onto(b && !b.disabled ? focus : `h-${id}`);
  };
  root.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    const d = b.dataset, held = b === document.activeElement;
    if (desk.press(b)) { /* Undo, the link, the setlists kept here */ }
    else if ('t' in d) {
      const was = out, turned = page;
      out = { ...SHUT }; page = 0;
      const old = desk.begin(M.fromTemplate(d.t!, t, desk.s));
      if (!old) { out = was; page = turned; } else say(t(old === 'kept' ? 'A new setlist. The one you had is kept in Your setlists here.' : d.t === 'blank' ? 'An empty list. Undo brings the last one back.' : 'A new list. Undo brings the last one back.'));
    }
    else if ('h' in d || 'more' in d) { if (!skip) { const id = d.h ?? d.more!; out.open = out.open === id ? null : id; draw(); } }
    else if ('up' in d) step(d.up!, -1, d.k!);
    else if ('dn' in d) step(d.dn!, 1, d.k!);
    else if ('off' in d) takeOff(d.off!);
    else if ('paste' in d) { const id = d.paste!, open = !out.paste.includes(id); box(id, open); draw(); if (open) onto(`box-${id}`); }
    else if ('shut' in d) { box(d.shut!, false, ''); draw(); onto(`p-${d.shut}`); }
    else if ('pasted' in d) { const id = d.pasted!, text = out.text[id] ?? ''; if (text.trim()) bring(id, text, true, true); onto(!text.trim() || out.paste.includes(id) ? `box-${id}` : `p-${id}`); }
    else if ('enc' in d) { const id = d.enc!; change(M.addEncore(desk.s, id)); const r = desk.s.sets.find((x) => x.id === id)?.rows.find((x) => !M.isSong(x)); if (r) { onto(`h-${r.id}`); fresh(r.id); } }
    else if ('rmset' in d) { change(M.removeSet(desk.s, d.rmset!)); desk.focus(sets); say(t('Set removed')); }
    else if ('addset' in d) { change(M.addSet(desk.s)); const x = desk.s.sets.at(-1)!; page = desk.s.sets.length - 1; sheet(); onto(`a-${x.id}`); }
    else if ('page' in d) turnTo(Number(d.page));
    else if ('flag' in d) { const k = d.flag as 'keys' | 'notes'; change({ ...desk.s, [k]: !desk.s[k] }); }
    else if ('pdf' in d) file('stage');
    else if ('band' in d) file('band');
    else if ('blank' in d) file('blank');
    else if ('text' in d) { if (some()) void desk.copy(textOf(desk.s, t), t('Text copied. Paste it in the chat.'), t('The setlist as text'), t('Copy it from here:')); }
    else if ('table' in d) { if (some()) void copyTable(); }
    if (held) desk.keepFocus();
  });
  // The page on the right follows the set you are working on.
  sets.addEventListener('focusin', (e) => turnTo(setOf(e.target as Element)));

  /* ── words and numbers ── */
  root.addEventListener('input', (e) => {
    const f = e.target as HTMLInputElement, d = f.dataset, s = desk.s, v = f.value;
    const typed = (next: M.Show) => change(next, { key: `text:${d.k}`, typing: true });
    if (d.box) box(d.box, true, v);
    else if (d.f) typed({ ...s, [d.f]: v });
    else if (d.title) { retitle(f); typed(M.edit(s, d.title, { title: v })); }
    else if (d.key) typed(M.edit(s, d.key, { key: v }));
    else if (d.note) typed(M.edit(s, d.note, { note: v }));
    else if (d.bpm) { const n = whole(v, M.BPM.min, M.BPM.max); if (n || !v.trim()) typed(M.edit(s, d.bpm, { bpm: n })); }
    else if (d.len) { const n = M.parseLen(v); if (n !== undefined) typed(M.edit(s, d.len, { len: n })); }
    else if (d.name) typed(M.editSet(s, d.name, { name: v }));
    else if (d.target) { const n = whole(v, 1, M.MAX.target); if (n || !v.trim()) typed(M.editSet(s, d.target, { target: n })); }
    else if (d.rest) { const n = whole(v, 0, M.MAX.rest); if (n !== null) typed(M.editSet(s, d.rest, { rest: n })); }
    else if ('gap' in d) { const n = whole(v, 0, M.MAX.gap); if (n !== null) typed({ ...s, gap: n }); }
  });
  /** What a field says once you leave it: what was understood, or what it said before with a word about it. */
  root.addEventListener('change', (e) => {
    const f = e.target as HTMLInputElement, d = f.dataset, v = f.value.trim(), was = desk.before(`text:${d.k}`);
    if (d.to) {
      const id = d.to, x = desk.s.sets.find((y) => y.id === f.value), to = x ? M.move(desk.s, id, x.id, x.rows.length) : desk.s;
      if (x && to === desk.s) { f.value = ''; return say(t('That set is full, or it has its encore already.')); }
      if (!x) return;
      page = to.sets.findIndex((y) => y.id === x.id);
      change(to); onto(`h-${id}`);
      return say(about(t, (it) => `Moved to ${it}`, nameOf(x, page, t)));
    }
    const song = (id: string, s = desk.s) => { const r = M.whereIs(s, id)?.row; return r && M.isSong(r) ? r : null; };
    /** Back to what it was before you typed something that can't be read. */
    const back = (next: M.Show, value: string, msg: string) => { going = true; change(next, { key: `text:${d.k}`, typing: true }); going = false; f.value = value; say(msg); };
    if (d.f) f.value = desk.s[d.f as 'band'];
    else if (d.title) {
      const old = song(d.title, was)?.title ?? '';
      if (!v) back(M.edit(desk.s, d.title, { title: old }), old, t('A song needs a title. To take it off, use Remove.'));
      retitle(f, song(d.title)?.title ?? '');
    }
    else if (d.len) {
      const old = song(d.len, was)?.len ?? null;
      if (M.parseLen(v) === undefined) back(M.edit(desk.s, d.len, { len: old }), old ? M.clock(old) : '', t('Write the length as 3:45.'));
      else { const n = song(d.len)?.len; f.value = n ? M.clock(n) : ''; }
    } else if (d.bpm) {
      const old = song(d.bpm, was)?.bpm ?? null;
      if (v && whole(v, M.BPM.min, M.BPM.max) === null) back(M.edit(desk.s, d.bpm, { bpm: old }), old ? String(old) : '', t('Write the BPM as a number from 20 to 400.'));
    } else if (d.target || d.rest || 'gap' in d) {
      const now = (s: M.Show) => { const x = s.sets.find((y) => y.id === (d.target ?? d.rest)); return 'gap' in d ? s.gap : d.target ? x?.target ?? null : x?.rest ?? 0; };
      const max = 'gap' in d ? M.MAX.gap : d.target ? M.MAX.target : M.MAX.rest, lo = d.target ? 1 : 0, old = now(was);
      if ((v || !d.target) && whole(v, lo, max) === null) back('gap' in d ? { ...desk.s, gap: old ?? 0 } : M.editSet(desk.s, (d.target ?? d.rest)!, d.target ? { target: old } : { rest: old ?? 0 }), old === null ? '' : String(old), t(`Write a whole number from ${lo} to ${max}.`));
    }
    desk.settle();
  });

  // A title is one line of words, however many it takes on the screen: Enter says you are done.
  sets.addEventListener('keydown', (e) => {
    const f = e.target as HTMLElement;
    if (e.key !== 'Enter' || e.isComposing || !f.matches('[data-title]')) return;
    e.preventDefault();
    f.dispatchEvent(new Event('change', { bubbles: true }));
  });

  /* ── the handles: the keys, a finger, a mouse ── */
  sets.addEventListener('keydown', (e) => {
    const h = (e.target as HTMLElement).closest<HTMLElement>('[data-h]'), id = h?.dataset.h;
    if (!id || e.metaKey || e.ctrlKey || e.altKey || drag) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); takeOff(id); } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); step(id, e.key === 'ArrowUp' ? -1 : 1, `h-${id}`); }
  });

  type Spot = { set: string; at: number; y: number };
  let drag: { id: string; pid: number; y0: number; y: number; moved: boolean; el: HTMLElement; h: HTMLElement; spots: Spot[]; spot: Spot | null; raf: number } | null = null;
  /** The click that comes after a drag opens nothing. */
  let skip = false;
  const mark = document.createElement('i');
  mark.className = 'sl-drop';
  /** Every place it can land, in the page's own height: they don't move while you drag. */
  const spotsFor = (id: string): Spot[] => [...sets.querySelectorAll<HTMLElement>('[data-rows]')].flatMap((ol) => {
    const top = (el: Element) => el.getBoundingClientRect().top + scrollY, rows = [...ol.querySelectorAll<HTMLElement>('[data-row]')], others = rows.filter((r) => r.dataset.row !== id);
    const at = (r: HTMLElement) => others.indexOf(r), end = rows.at(-1);
    return [...others.map((r) => ({ set: ol.dataset.rows!, at: at(r), y: top(r) })), { set: ol.dataset.rows!, at: others.length, y: end ? end.getBoundingClientRect().bottom + scrollY : top(ol) }];
  });
  const follow = () => {
    if (!drag) return;
    const y = drag.y + scrollY, spot = drag.spots.reduce((a, b) => (Math.abs(b.y - y) < Math.abs(a.y - y) ? b : a));
    drag.el.style.transform = `translateY(${y - drag.y0}px)`;
    drag.spot = spot;
    const area = sets.getBoundingClientRect();
    mark.style.top = `${spot.y - (area.top + scrollY)}px`;
  };
  /** Near the top or the bottom of the screen the page goes on by itself. */
  const roll = () => {
    if (!drag?.moved) return;
    const low = innerHeight - 110, d = drag.y < 90 ? drag.y - 90 : drag.y > low ? drag.y - low : 0;
    if (d) { scrollBy({ top: Math.max(-16, Math.min(16, d / 5)), behavior: 'instant' }); follow(); }
    drag.raf = requestAnimationFrame(roll);
  };
  const drop = (done: boolean) => {
    if (!drag) return;
    const { id, moved, el, h, pid, raf, spot } = drag;
    drag = null;
    cancelAnimationFrame(raf);
    if (h.hasPointerCapture?.(pid)) h.releasePointerCapture(pid);
    el.classList.remove('up'); el.style.transform = ''; mark.remove(); sets.classList.remove('drag');
    if (!moved) return;
    skip = true; setTimeout(() => { skip = false; });
    if (!done || !spot) return;
    const to = M.move(desk.s, id, spot.set, spot.at);
    if (to === desk.s) { if (spot.set !== desk.s.sets[M.whereIs(desk.s, id)!.set].id) say(t('That set is full, or it has its encore already.')); return; }
    page = to.sets.findIndex((x) => x.id === spot.set);
    change(to);
    desk.focus(byKey(`h-${id}`));
    const at = M.whereIs(desk.s, id)!;
    tell(about(t, (it) => `Place ${at.at + 1} of ${desk.s.sets[at.set].rows.length} in ${it}`, nameOf(desk.s.sets[at.set], at.set, t)));
  };
  sets.addEventListener('pointerdown', (e) => {
    const h = (e.target as HTMLElement).closest<HTMLElement>('[data-h]');
    if (!h || drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
    h.setPointerCapture?.(e.pointerId);
    drag = { id: h.dataset.h!, pid: e.pointerId, y0: e.clientY + scrollY, y: e.clientY, moved: false, el: h.closest<HTMLElement>('[data-row]')!, h, spots: [], spot: null, raf: 0 };
  });
  sets.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pid) return;
    drag.y = e.clientY;
    if (!drag.moved) {
      if (Math.abs(e.clientY + scrollY - drag.y0) < 5) return;
      drag.moved = true;
      drag.spots = spotsFor(drag.id);
      drag.el.classList.add('up'); sets.classList.add('drag'); sets.append(mark);
      drag.raf = requestAnimationFrame(roll);
    }
    follow();
  });
  sets.addEventListener('pointerup', (e) => { if (drag && e.pointerId === drag.pid) drop(true); });
  sets.addEventListener('pointercancel', (e) => { if (drag && e.pointerId === drag.pid) drop(false); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && drag?.moved) { e.preventDefault(); drop(false); } });

  desk.start();
}
