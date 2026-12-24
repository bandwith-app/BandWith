/**
 * The free templates at work (/templates/…): the sheet follows the form, Undo,
 * saving, the PDF, the blank PDF and the copy for a document. The words and the
 * sums are in rider.ts, contract.ts and invoice.ts, the markup in view.ts.
 *
 * What is typed stays in this browser and nowhere else: there is no link to
 * share, because these papers hold names, addresses and money. Emptying the
 * form, or going back to the example, keeps a copy of the words it replaces:
 * Undo brings them back, after a reload too, and a button deletes them all.
 */
import { t, LANG } from '../../i18n/runtime';
import { demoComplete } from '../../core/track';
import { storageGet } from '../../core/storage';
import { copyText } from '../inAppBar';
import { give, pdfOf } from '../maker/files';
import { openInvite } from '../maker/invite';
import { openBubble } from '../maker/say';
import { docHtml, docText, toPages } from './doc';
import { clean, emptyValues, list, str, tidy, type Ctx, type Field, type Paper, type Row, type Values } from './form';
import { flaw } from './money';
import { errId, formHtml, noteHtml, PAPERS, spoken } from './view';

/** The older way to copy with its formatting, where the Clipboard API is missing or refuses. */
function copyHtml(html: string) {
  const box = document.createElement('div'), sel = getSelection(), was = document.activeElement as HTMLElement | null;
  box.innerHTML = html;
  box.style.cssText = 'position:fixed;left:0;top:0;width:640px;opacity:0;pointer-events:none;color:#000;background:#fff;-webkit-user-select:text;user-select:text';
  document.body.append(box);
  let ok = false;
  try { sel?.selectAllChildren(box); ok = document.execCommand('copy'); } catch { ok = false; }
  sel?.removeAllRanges();
  box.remove();
  was?.focus({ preventScroll: true });
  return ok;
}

/** A file's name in any alphabet: out goes only what a disk refuses, and it stays short enough for one (240 bytes). */
export const fileName = (...parts: string[]) => parts.map((s) => [...s.normalize('NFC').toLowerCase().replace(/[\s\\/:*?"<>|\p{C}]+/gu, '-').replace(/^[-.]+|[-.]+$/g, '')].slice(0, 50).join('')).filter(Boolean).join('-');

export function initPaper(root: HTMLElement | null) {
  const p: Paper | undefined = PAPERS[root?.dataset.paper as Paper['id']];
  if (!root || !p) return;
  const $ = <T extends HTMLElement = HTMLElement>(q: string) => root.querySelector<T>(q)!;
  const [form, sheet, note, live] = ['[data-form]', '[data-sheet]', '[data-note]', '[data-live]'].map((q) => $(q));
  // Everything here is already in the page's language, and what is typed belongs to whoever typed it.
  root.setAttribute('data-i18n-skip', '');
  const c: Ctx = { say: t, lang: LANG }, KEY = `bw-paper-${p.id}`, OLD = `${KEY}-before`;
  const fields = new Map<string, Field>(p.groups.flatMap((g) => [...(g.fields ?? []).map((f): [string, Field] => [f.k, f]), ...(g.rows?.cols ?? []).map((f): [string, Field] => [`${g.rows!.k}.${f.k}`, f])]));
  const fieldOf = (k: string) => fields.get(k.replace(/\.\d+\./, '.'));

  const stored = (key: string): Values | null => { try { return clean(p, JSON.parse(storageGet(key) ?? 'null')); } catch { return null; } };
  /** The same words make the same string, wherever they come from. */
  const id = (x: Values) => JSON.stringify(clean(p, x)), example = id(p.example(t, LANG)), menus = [...fields.values()].filter((f) => f.kind === 'pick').map((f) => f.k);
  /** Two marks other tabs read: the example is back, the old copies are deleted. */
  const EXAMPLE = 'example', DELETED = 'deleted';
  const written = (x: Values) => Object.entries(x).some(([k, s]) => !menus.includes(k) && (typeof s === 'string' ? s.trim() : s.some((r) => Object.values(r).some((y) => y.trim()))));
  /** Somebody's words: not the example as it comes, not a form with nothing in it. */
  const real = (x: Values) => id(x) !== example && written(x);
  let v: Values = stored(KEY) ?? p.example(t, LANG), last = '', warned = false, timer = 0, tell = 0, seen = storageGet(KEY);
  const past: Values[] = [];
  const bubble = openBubble(root), { say } = bubble;

  /* ── saving: from the first change on. The example alone is not kept. ── */
  const put = (key: string, x: Values | Values[] | string | null) => {
    try { if (x) localStorage.setItem(key, JSON.stringify(x)); else localStorage.removeItem(key); warned = false; return true; } catch {
      if (!warned) { warned = true; say(t('This browser doesn’t let the page save. Download the PDF before you leave.'), 0); }
      return false;
    }
  };
  const save = () => {
    clearTimeout(timer);
    timer = 0;
    const ok = put(KEY, id(v) === example ? EXAMPLE : v);
    if (ok) seen = storageGet(KEY);
    return ok;
  };
  addEventListener('pagehide', () => { if (timer) save(); });

  /* ── the copies of what "Empty" and "Back to the example" replace, newest first ── */
  const copies = (): Values[] => { try { const x = JSON.parse(storageGet(OLD) ?? 'null') as unknown; return (Array.isArray(x) ? x : []).map((y) => clean(p, y)).filter((y): y is Values => !!y && real(y)); } catch { return []; } };
  /** How much of it is somebody's own: the example with one word changed is one. */
  const base = p.example(t, LANG), own = (x: Values) => Object.entries(clean(p, x)!).reduce((n, [k, s]) => n + (typeof s === 'string' ? Number(!!s.trim() && s !== str(base, k)) : s.reduce((m, r, i) => m + Object.entries(r).filter(([c1, y]) => y.trim() && y !== list(base, k)[i]?.[c1]).length, 0)), 0);
  let old = copies(), seenOld = storageGet(OLD), latest: Values | null = null, sure = false;
  past.push(...old.filter((x) => id(x) !== id(v)).reverse());
  const putOld = (x: Values[]) => {
    const ok = put(OLD, x.length ? x : null);
    if (ok) { old = x; seenOld = storageGet(OLD); }
    return ok;
  };
  /** Keeps `x` before it's replaced (and lets go of `not`, back in the form). Three at most: after the newest, the ones with least in them go first. */
  const keep = (x: Values, not?: Values) => {
    const rest = old.filter((y) => id(y) !== id(x) && (!not || id(y) !== id(not)));
    while (rest.length > 2) rest.splice(rest.reduce((low, y, i) => (own(y) <= own(rest[low]) ? i : low), 0), 1);
    if (putOld([x, ...rest]) || sure) { sure = false; return true; }
    sure = true; // no room for it: what is saved stays, unless they ask again
    say(t('This browser can’t keep a copy. Nothing has changed: download the PDF, or tap again to go on without one.'), 0);
    return false;
  };
  const replace = (next: Values, mine: string, done: string) => {
    if (id(next) !== id(v)) {
      if (real(v) && !keep(v)) return;
      change(next);
      if (!save()) { redraw(); return; }
    }
    redraw();
    say(old.length ? mine : done);
  };

  /* ── the same template in another tab: the newest words win, and Undo has this tab's ── */
  const sync = () => {
    const rawOld = storageGet(OLD);
    if (rawOld !== seenOld) {
      seenOld = rawOld;
      old = copies();
      // "Delete the old copy", over there: this tab forgets them too.
      if (rawOld === JSON.stringify(DELETED)) { past.length = 0; latest = null; last = ''; }
    }
    const raw = storageGet(KEY);
    // Typing here right now: this tab is the newest, and saves in a moment.
    if (!timer && raw !== seen) {
      seen = raw;
      const next = raw === JSON.stringify(EXAMPLE) ? p.example(t, LANG) : stored(KEY);
      if (next && id(next) !== id(v)) {
        if (last !== '@') { past.push(v); say(t('Changed in another tab: this is the newest version. Undo brings back the one you had here.')); }
        v = next; last = '@'; latest = null;
        redraw();
        return;
      }
    }
    show();
  };
  addEventListener('storage', (e) => { if (e.key === KEY || e.key === OLD) sync(); });
  addEventListener('pageshow', sync);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });

  /* ── drawing ── */
  let heard = spoken(p, v, c);
  const show = () => {
    sheet.innerHTML = docHtml(p.doc(v, c), 'page');
    note.innerHTML = noteHtml(p, v, c);
    $<HTMLButtonElement>('[data-undo]').disabled = !past.length;
    $<HTMLButtonElement>('[data-forget]').hidden = !old.length;
    clearTimeout(tell);
    tell = window.setTimeout(() => { const s = spoken(p, v, c); if (s !== heard) { heard = s; live.textContent = s; } }, 1200);
    // "This is an example. Write over it.": only while it is.
    $('.pp-top > :first-child').style.visibility = id(v) === example ? '' : 'hidden';
  };
  const redraw = () => {
    const k = form.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.k : undefined;
    form.innerHTML = formHtml(p, v, c);
    form.querySelectorAll<HTMLInputElement>('[data-k]').forEach((f) => check(f, true));
    if (k) form.querySelector<HTMLElement>(`[data-k="${CSS.escape(k)}"]`)?.focus({ preventScroll: true });
    show();
  };
  /** Every change goes through here. The same field typed in is one step back, not one a letter. */
  const change = (next: Values, key = '') => {
    if (!key || key !== last) { past.push(v); if (past.length > 60) past.shift(); }
    v = next; last = key; latest = next; sure = false;
    clearTimeout(timer);
    timer = window.setTimeout(save, 400);
  };

  /* ── figures it can't read: said by the field, when you leave it ── */
  const wrong = (f: Field | undefined, s: string) => {
    if (f?.kind !== 'money' && f?.kind !== 'qty' && f?.kind !== 'rate') return '';
    const no = flaw(f.kind, s, f.paid);
    return !no ? '' : f.kind === 'rate' ? t('Write the rate in figures, from 0 to 100.')
      : no === 'minus' ? (f.k === 'price' ? t('Take the minus away. To give a discount, lower the price.') : t('Take the minus away.'))
      : f.kind === 'qty' ? (no === 'big' ? t('Write a quantity up to 10,000.') : t('Write the quantity in figures.'))
      : no === 'big' ? t('Write an amount under 100,000,000.') : t('Write the amount in figures, like 2,400 or 2,400.50.');
  };
  function check(el: HTMLInputElement, tell: boolean) {
    const k = el.dataset.k!, msg = wrong(fieldOf(k), el.value), at = document.getElementById(errId(p!, k));
    if (!at || (msg && !tell)) return;
    at.textContent = msg;
    if (msg) { el.setAttribute('aria-invalid', 'true'); el.setAttribute('aria-describedby', at.id); } else { el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); }
  }
  const setAt = (k: string, x: string): Values => {
    const [name, i, col] = k.split('.');
    return i == null ? { ...v, [name]: x } : { ...v, [name]: list(v, name).map((r, n) => (n === Number(i) ? { ...r, [col]: x } : r)) };
  };
  form.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement, k = el.dataset.k, f = k ? fieldOf(k) : undefined;
    if (!k || !f) return;
    change(setAt(k, tidy(el.value, f)), k);
    check(el, false);
    show();
  });
  // Beside the form the sheet has its own scroll: it shows the part being filled in (a group with no heading of its own there is at the top).
  form.addEventListener('focusin', (e) => {
    const card = (e.target as HTMLElement).closest('.pm-card'), name = card?.querySelector('h3')?.textContent ?? '';
    if (!name) return;
    const h = [...sheet.querySelectorAll('h4')].find((x) => { const s = (x.textContent ?? '').replace(/^\d+\. /, ''); return name.startsWith(s) || s.startsWith(name); });
    if (h) sheet.scrollTop += h.getBoundingClientRect().top - sheet.getBoundingClientRect().top - 16;
    else if (card === form.firstElementChild) sheet.scrollTop = 0;
  });
  // The error makes the form taller. Said while a button is being pressed, it would move the button away and lose the click: it waits for the press to end.
  let pressed = false, later = '';
  const tellAt = (k: string) => { const el = form.querySelector<HTMLInputElement>(`[data-k="${CSS.escape(k)}"]`); if (el) check(el, true); };
  addEventListener('pointerdown', () => { pressed = true; }, true);
  for (const up of ['pointerup', 'pointercancel']) addEventListener(up, () => { pressed = false; if (later) { const k = later; later = ''; setTimeout(() => tellAt(k)); } }, true);
  form.addEventListener('change', (e) => { const k = (e.target as HTMLElement).dataset.k ?? ''; last = ''; if (pressed) later = k; else tellAt(k); });

  /* ── the files ── */
  const next = openInvite(root, p.id, bubble);
  /** With nothing typed in it, it is one more blank page: nothing to take along. */
  const taken = () => { if (written(v)) next.done(); else next.hide(); };
  /** The field that leaves the totals blank, if one does: its name for the message, and the focus on it. */
  const blanks = () => {
    const k = p.stop?.(v)[0];
    if (!k) return '';
    const [name, i] = k.split('.'), el = form.querySelector<HTMLInputElement>(`[data-k="${k}"]`), r = p.groups.find((g) => g.rows?.k === name)?.rows;
    if (el) { check(el, true); el.focus({ preventScroll: true }); el.scrollIntoView?.({ block: 'center' }); } // clear of the bar and its message
    return t(fieldOf(k)!.l) + (r && i ? `, ${t(r.one).toLowerCase()} ${Number(i) + 1}` : '');
  };
  const file = (blank: boolean) => {
    const d = blank ? p.doc(emptyValues(p), { ...c, blank }) : p.doc(v, c);
    const name = fileName(p.file?.(t, LANG) ?? t(p.title), blank ? t('To fill in') : str(v, p.who)), none = blank ? [] : p.missing(v);
    return pdfOf(toPages(d, LANG)).then((blob) => {
      give(blob, `${name}.pdf`);
      demoComplete(root);
      const fix = blank ? '' : blanks();
      if (fix) { next.hide(); say((p.id === 'contract' ? t('PDF ready, but the balance is blank. To fix: {field}.') : t('PDF ready, but the totals are blank. To fix: {field}.')).replace('{field}', () => fix), 20000); return; }
      say(blank ? t('Blank PDF ready: print it and write on the lines.') : none.length ? `${t('PDF ready. Still empty:')} ${none.map(t).join(', ')}.` : t('PDF ready.'));
      if (!blank) taken();
    }).catch(() => say(t('That didn’t work. Load the page again and retry.')));
  };
  const copy = async () => {
    const d = p.doc(v, c), html = docHtml(d, 'copy'), text = docText(d);
    let how: 'rich' | 'plain' | '' = '';
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]);
      how = 'rich';
    } catch { how = copyHtml(html) ? 'rich' : (await copyText(text)) ? 'plain' : ''; }
    if (how) demoComplete(root);
    const fix = how && blanks();
    if (fix) { next.hide(); say((p.id === 'contract' ? t('Copied, but the balance is blank. To fix: {field}.') : t('Copied, but the totals are blank. To fix: {field}.')).replace('{field}', () => fix), 20000); return; }
    say(how === 'rich' ? t('Copied. Paste it into Word, Google Docs or an email.') : how ? t('Copied without the formatting. Paste it where you write.') : t('This browser doesn’t let the page copy. Download the PDF.'));
    if (how) taken();
  };

  /* ── buttons ── */
  const focus = (el: HTMLElement | null | undefined) => el?.focus({ preventScroll: true });
  root.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    const d = b.dataset;
    if ('add' in d) {
      const r = p.groups.find((g) => g.rows?.k === d.add)!.rows!, rows = list(v, r.k);
      if (rows.length >= r.max) { say(t('The list is full.')); return; }
      change({ ...v, [r.k]: [...rows, Object.fromEntries(r.cols.map((f) => [f.k, '']))] });
      redraw();
      form.querySelector<HTMLElement>(`[data-k="${r.k}.${rows.length}.${r.cols[0].k}"]`)?.focus();
    } else if ('del' in d) {
      const [k, i] = d.del!.split('.'), rows = list(v, k) as Row[];
      change({ ...v, [k]: rows.filter((_, n) => n !== Number(i)) });
      redraw();
      // The button at the same place, now that one is gone; the last one, or the one that adds.
      const all = form.querySelectorAll<HTMLElement>(`[data-del^="${k}."]`);
      focus(all[Math.min(Number(i), all.length - 1)] ?? form.querySelector<HTMLElement>(`[data-add="${k}"]`));
      say(t('Removed. Undo brings it back.'));
    } else if ('undo' in d) {
      const back = past[past.length - 1];
      if (!back) return;
      // Going back to a copy: the words written since are kept in its place, at the far end of Undo. Nobody's are lost.
      const copy = old.some((x) => id(x) === id(back)), since = copy ? [latest, v].find((x) => x && real(x) && id(x) !== id(back)) : null;
      if (since && !keep(since, back)) return;
      past.pop();
      if (since) past.unshift(since);
      v = back; last = '';
      if (copy) latest = back;
      const ok = save();
      if (ok && copy && !since) putOld(old.filter((x) => id(x) !== id(v)));
      redraw();
      if (!past.length) focus(form.querySelector<HTMLElement>('[data-k]'));
      if (ok) say(since ? t('Your earlier version is back. Keep tapping Undo for the newer one.') : t('Undone'));
    } else if ('empty' in d) {
      replace(emptyValues(p), t('Empty. Undo brings your words back, today or another day.'), t('The form is empty.'));
      focus(form.querySelector<HTMLElement>('[data-k]'));
    } else if ('example' in d) replace(p.example(t, LANG), t('The example is back. Undo brings your words back.'), t('The example is back.'));
    else if ('forget' in d) {
      if (!put(OLD, DELETED)) return;
      old = []; seenOld = storageGet(OLD);
      past.length = 0; last = ''; latest = null;
      show();
      focus($('[data-empty]'));
      say(t('Deleted. The old copy isn’t on this device anymore.'));
    }
    else if ('pdf' in d) void file(false);
    else if ('blank' in d) void file(true);
    else if ('copy' in d) void copy();
  });

  // Tab never lands under the bar.
  root.addEventListener('keyup', (e) => {
    const el = e.target as HTMLElement, bar = $('.pm-dock');
    if (e.key !== 'Tab' || bar.contains(el)) return;
    const r = el.getBoundingClientRect(), over = r.bottom + 12 - bar.getBoundingClientRect().top;
    if (over > 0) scrollBy(0, Math.min(over, Math.max(0, r.top - 90)));
  });
  redraw();
}
