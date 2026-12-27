/**
 * The site's translator. The English pages are the source; IT and ES are
 * dictionaries from the English text to the translation (dict/it.ts,
 * dict/es.ts). The same code runs on the built HTML (site/tools/i18n.ts, with
 * jsdom) and in the browser (i18n/runtime.ts, for what the demos write).
 *
 * Units: the text of an element is cut into units at block elements, icons
 * and empty decorations. A unit with inline markup ("Play the <em>show.</em>")
 * is translated whole, as HTML, so a sentence is never split into pieces.
 * Whitespace inside a key is collapsed to one space.
 *
 * Keys may hold placeholders, so numbers can change at runtime:
 *   {n}   a whole number, kept         "{n} of 5 voted"
 *   {num} a number, re-formatted       "{num} BPM"
 *   {usd} an amount in dollars, re-formatted for the language ("$1,900" → "1.900 $")
 *   {x}   any text, translated on its own if it is a key ("Ask {x}")
 *   {t}   a clock time, written the US way in English and on the 24-hour clock here ("6:42 PM" → "18:42")
 *   {d}   a day as the app writes it, formatted for the language ("Tue, Dec 8" → "mar 8 dic", i18n/dates.ts)
 *   {dl}  a day in full ("Saturday, December 5" → "sabato 5 dicembre")
 *   {md}  a day without its weekday ("Dec 5" → "5 dic")
 *   {mo}  a month as a heading ("December" → "Dicembre")
 * A bare amount ("$2,400", "$2,400.00", "$900–$1,200") needs no key, nor does a bare time or time range ("3:00 PM", "7:00–10:00 PM")
 * or a bare day ("Tue, Dec 8", "Saturday, December 5", "Dec 5", "December").
 */
import type { Lang } from './langs';
import { INTL_LOCALE } from './langs';
import { EN_DAY_SRC, isLocalDay, localDay, localDaySrc, type DaySlot } from './dates';

export type Dict = Record<string, string>;

/** Strings that read the same in every language: names, products, symbols. */
export type Translator = {
  lang: Lang;
  /** A text (plain, not HTML) in the language, or null when the dictionary has none. */
  text: (s: string) => string | null;
  /** An HTML unit with inline markup, or null. */
  html: (s: string) => string | null;
  /** Whether a text needs no translation (no letters, a name, already translated). */
  skip: (s: string) => boolean;
  /** Whether a text is the same in every language (no letters, a name, a code): never part of a sentence key. */
  fixed: (s: string) => boolean;
  /** Units the dictionary didn't have (build: the report; browser: window.__bwI18nMisses). */
  misses: Set<string>;
  /** Dictionary keys used so far (finds keys no page needs any more). */
  hits: Set<string>;
};

const INLINE = new Set(['EM', 'STRONG', 'B', 'I', 'BR', 'A', 'SPAN', 'SMALL', 'CODE', 'KBD', 'SUP', 'SUB', 'U', 'MARK', 'ABBR', 'TIME', 'Q', 'S', 'DEL', 'INS', 'WBR']);
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'svg', 'SVG', 'CANVAS', 'CODE']);
/** Attributes people read or hear. */
export const TEXT_ATTRS = ['alt', 'aria-label', 'title', 'placeholder', 'aria-description', 'aria-roledescription'];
/** <meta> whose content is copy. */
const META_COPY = /^(description|og:title|og:description|twitter:title|twitter:description|og:image:alt)$/;

const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
/** The words of an HTML unit: tags dropped, the common entities read. */
const plainOf = (h: string) =>
  h.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const HAS_LETTER = /\p{L}/u;

const ESC_RE = /[.*+?^${}()|[\]\\]/g;
const SLOT_RE = /\{(n|num|usd|x|t|dl|d|md|mo)\}/;
const isDay = (slot: string): slot is DaySlot => slot === 'd' || slot === 'dl' || slot === 'md' || slot === 'mo';

/**
 * English copy writes clock times the US way ("3:00 PM", "7:00–10:00 PM", "8:30 PM–12:30 AM"); Italian and
 * Spanish read them on the 24-hour clock ("15:00", "19:00–22:00", "20:30–00:30"). Null when `s` is not a time.
 */
const TIME_RE = /^(\d{1,2}):(\d{2}) ?(AM|PM)$/;
const RANGE_RE = /^(\d{1,2}):(\d{2})(?: ?(AM|PM))?(\s?[–-]\s?)(\d{1,2}):(\d{2}) ?(AM|PM)$/;
const h24 = (h: string, m: string, ap: string) => `${String((Number(h) % 12) + (ap === 'PM' ? 12 : 0)).padStart(2, '0')}:${m}`;
export function time24(s: string): string | null {
  const t = TIME_RE.exec(s);
  if (t) return h24(t[1], t[2], t[3]);
  const r = RANGE_RE.exec(s);
  return r ? `${h24(r[1], r[2], r[3] ?? r[7])}${r[4]}${h24(r[5], r[6], r[7])}` : null;
}

type Pattern = { key: string; re: RegExp; slots: string[]; out: string };

function compilePatterns(dict: Dict): Pattern[] {
  const out: Pattern[] = [];
  for (const [k, v] of Object.entries(dict)) {
    if (!SLOT_RE.test(k)) continue;
    const slots: string[] = [];
    const src = k.split(/(\{(?:n|num|usd|x|t|dl|d|md|mo)\})/).map((part) => {
      const m = /^\{(n|num|usd|x|t|dl|d|md|mo)\}$/.exec(part);
      if (!m) return part.replace(ESC_RE, '\\$&');
      slots.push(m[1]);
      if (m[1] === 'n') return '(\\d+)';
      if (m[1] === 'num') return '(\\d[\\d,]*(?:\\.\\d+)?)';
      if (m[1] === 'usd') return '\\$(\\d[\\d,]*(?:\\.\\d+)?)';
      if (m[1] === 't') return '(\\d{1,2}:\\d{2} ?[AP]M)';
      if (isDay(m[1])) return `(${EN_DAY_SRC[m[1]]})`;
      return '(.+?)';
    }).join('');
    out.push({ key: k, re: new RegExp(`^${src}$`, 'u'), slots, out: v });
  }
  // The most specific first: the one with the most text of its own ("1 of 5 voted" before "{n} of 5 voted").
  const own = (p: Pattern) => p.key.replace(/\{(?:n|num|usd|x|t|dl|d|md|mo)\}/g, '').length;
  return out.sort((a, b) => own(b) - own(a) || b.re.source.length - a.re.source.length);
}

/** An amount on its own, with a minus when it is taken away ("–$300"), or a range of two ("$900–$1,200"). */
const BARE_USD = /^([–−-]?)\$(\d[\d,]*(?:\.\d+)?)(?:–\$(\d[\d,]*(?:\.\d+)?))?$/;

export function makeTranslator(lang: Lang, dict: Dict, same: Iterable<string> = []): Translator {
  const locale = INTL_LOCALE[lang];
  // The examples are in dollars. Italian writes 1.900 $; Spanish groups from five digits (1900 $, 12.500 $), as its
  // style guides say. An amount with cents keeps them (2.400,00 $), one without stays whole.
  const grouping = (lang === 'it' ? 'always' : 'auto') as unknown as boolean;
  const usdFmt = (cents: boolean) => new Intl.NumberFormat(locale, {
    style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol', useGrouping: grouping,
    minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0,
  });
  const [usdWhole, usdCents] = [usdFmt(false), usdFmt(true)];
  const numFmt = new Intl.NumberFormat(locale, { maximumFractionDigits: 2, useGrouping: grouping });
  const parseNum = (s: string) => Number(s.replace(/,/g, ''));
  const usd = (s: string) => (s.includes('.') ? usdCents : usdWhole).format(parseNum(s)).replace(/\u00a0/g, ' ');
  const plain = new Map<string, string>();
  const htmlMap = new Map<string, string>();
  for (const [k, v] of Object.entries(dict)) {
    if (SLOT_RE.test(k)) continue;
    (k.includes('<') ? htmlMap : plain).set(norm(k), v);
  }
  const patterns = compilePatterns(dict);
  // Text already in the language (dictionary values and everything produced so far), as HTML and as plain text:
  // a re-rendered piece of a translated page is not a miss.
  const values = new Set<string>();
  const known = (v: string) => { values.add(norm(v)); values.add(norm(plainOf(v))); return v; };
  Object.values(dict).forEach(known);
  const sameSet = new Set([...same].map(norm));
  const misses = new Set<string>();
  const hits = new Set<string>();

  const viaPattern = (s: string): string | null => {
    for (const p of patterns) {
      const m = p.re.exec(s);
      if (!m) continue;
      hits.add(p.key);
      let i = 0;
      return p.out.replace(/\{(n|num|usd|x|t|dl|d|md|mo)\}/g, (_, slot: string) => {
        const val = m[1 + p.slots.indexOf(slot, i)] ?? '';
        i = p.slots.indexOf(slot, i) + 1;
        if (slot === 'usd') return usd(val);
        if (slot === 'num') return numFmt.format(parseNum(val));
        if (slot === 'x') return text(val) ?? val;
        if (slot === 't') return time24(val) ?? val;
        if (isDay(slot)) return localDay(val, lang) ?? val;
        return val;
      });
    }
    return null;
  };

  function text(s0: string): string | null {
    const s = norm(s0);
    if (plain.has(s)) { hits.add(s); return plain.get(s)!; }
    const bare = BARE_USD.exec(s);
    if (bare) return known(bare[1] + usd(bare[2]) + (bare[3] ? `–${usd(bare[3])}` : ''));
    const tm = time24(s);
    if (tm) return known(tm);
    // A day ("Tue, Dec 8"): formatted, so a day that moves needs no key (i18n/dates.ts).
    const dy = localDay(s, lang);
    if (dy) return known(dy);
    const p = viaPattern(s);
    return p == null ? null : known(p);
  }
  const html = (s0: string): string | null => {
    const s = norm(s0);
    if (htmlMap.has(s)) { hits.add(s); return htmlMap.get(s)!; }
    const p = viaPattern(s);
    return p == null ? null : known(p);
  };
  const fixed = (s0: string) => {
    const s = norm(s0);
    if (BARE_USD.test(s)) return false; // a bare amount: re-formatted
    return !HAS_LETTER.test(s) || sameSet.has(s) || SAME_RE.test(s);
  };
  // A {x} pattern's output around a name already in the language ("Descubre Calendario y conciertos" for
  // "Explore {x}"): the build wrote it into the page, so the browser meets it without having produced it.
  const outShapes = patterns.filter((p) => p.slots.every((x) => x === 'x'))
    .map((p) => new RegExp(`^${p.out.split('{x}').map((part) => part.replace(ESC_RE, '\\$&')).join('(.+?)')}$`, 'u'));
  // The same for a pattern with numbers, amounts, times or days ("Annuale <span>Risparmi il 17%</span>",
  // "12,42 $ al mese…"): a script that moves or re-renders such a piece meets text the build already wrote.
  // Both as HTML and as plain text: the observer meets either.
  const numShapes = patterns.filter((p) => p.slots.length && !p.slots.every((x) => x === 'x'))
    .flatMap((p) => [p.out, plainOf(p.out)])
    // A number's place holds a number, and a day's a day: "{n} set" is not the shape of "Valerie is back in the set".
    .map((out) => new RegExp(`^${out.split(/(\{(?:n|num|usd|x|t|dl|d|md|mo)\})/).map((part, i) => (i % 2 ? (part === '{n}' ? '\\s*\\d+\\s*' : part === '{num}' ? '\\s*\\d[\\d.,]*\\s*' : isDay(part.slice(1, -1)) ? `\\s*${localDaySrc(part.slice(1, -1) as DaySlot, lang)}\\s*` : '.+?') : norm(part).replace(ESC_RE, '\\$&'))).join('')}$`, 'u'));
  const produced = (s: string) => numShapes.some((re) => re.test(s)) || outShapes.some((re) => {
    const m = re.exec(s);
    return !!m && m.slice(1).every((x) => values.has(norm(x)) || fixed(x));
  });
  // Words with their own entry are English, even when they look like a pattern's output ("Songs per set" and "{x} per {n}" in Italian).
  const own = (s: string) => plain.has(s) || htmlMap.has(s);
  const skip = (s0: string) => fixed(s0) || values.has(norm(s0)) || (!own(norm(s0)) && produced(norm(s0))) || isLocalDay(norm(s0), lang);
  return { lang, text, html, skip, fixed, misses, hits };
}

/** Never translated: channel numbers, times, keys, units, codes. */
const SAME_RE = /^(CH \d+|CH \d+ · CH \d+|[A-G][b#♭♯]?(m|maj|min|dim|aug|sus)?\d*(\/[A-G][b#♭♯]?)?|\d+(:\d+)?\s?(am|pm|h|min|s|BPM|bpm|x|×)?|[A-Z]{1,3}|v\d+(\.\d+)*|\d+\/\d+)$/u;

// ─────────────────────────── DOM walk ───────────────────────────

const isEl = (n: Node): n is Element => n.nodeType === 1;
const isText = (n: Node): n is Text => n.nodeType === 3;

/** An inline element that is only words: it can be part of a sentence unit. */
export function wordy(el: Element): boolean {
  if (!INLINE.has(el.tagName.toUpperCase())) return false;
  if (el.hasAttribute('data-i18n-skip')) return false; // written in the language already (a script translated it whole)
  if (el.tagName.toUpperCase() === 'BR' || el.tagName.toUpperCase() === 'WBR') return true;
  if (!HAS_LETTER.test(el.textContent ?? '') && !/\d/.test(el.textContent ?? '')) return false;
  for (const c of Array.from(el.childNodes)) {
    if (isEl(c) && !wordy(c)) return false;
  }
  return true;
}

const serialize = (nodes: Node[]) =>
  nodes.map((n) => (isText(n) ? escapeText(n.data) : (n as Element).outerHTML)).join('');
const escapeText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/ /g, '&nbsp;');

function translateAttrs(el: Element, t: Translator) {
  for (const a of TEXT_ATTRS) {
    const v = el.getAttribute(a);
    if (v == null || !v.trim() || t.skip(v)) continue;
    const out = t.text(v);
    if (out != null) el.setAttribute(a, out);
    else t.misses.add(norm(v));
  }
  if (el.tagName.toUpperCase() === 'META') {
    const name = el.getAttribute('name') ?? el.getAttribute('property') ?? '';
    const v = el.getAttribute('content');
    if (META_COPY.test(name) && v && !t.skip(v)) {
      const out = t.text(v);
      if (out != null) el.setAttribute('content', out);
      else t.misses.add(norm(v));
    }
  }
  if (el.tagName.toUpperCase() === 'INPUT' && /^(submit|button)$/i.test(el.getAttribute('type') ?? '')) {
    const v = el.getAttribute('value');
    if (v && !t.skip(v)) {
      const out = t.text(v);
      if (out != null) el.setAttribute('value', out);
      else t.misses.add(norm(v));
    }
  }
}

function replaceRun(run: Node[], out: string, asHtml: boolean, doc: Document) {
  const first = run[0];
  const last = run[run.length - 1];
  const parent = first.parentNode!;
  const lead = isText(first) ? /^\s*/.exec(first.data)![0] : '';
  const trail = isText(last) ? /\s*$/.exec(last.data)![0] : '';
  const frag = doc.createDocumentFragment();
  if (lead) frag.appendChild(doc.createTextNode(lead));
  if (asHtml) {
    const tpl = doc.createElement('template');
    tpl.innerHTML = out;
    frag.appendChild(tpl.content);
  } else {
    frag.appendChild(doc.createTextNode(out));
  }
  if (trail) frag.appendChild(doc.createTextNode(trail));
  parent.insertBefore(frag, first);
  for (const n of run) parent.removeChild(n);
}

function translateRun(run: Node[], t: Translator, doc: Document) {
  const textOnly = run.every(isText);
  const raw = textOnly ? run.map((n) => (n as Text).data).join('') : serialize(run);
  const plainText = run.map((n) => n.textContent ?? '').join('');
  if (!norm(plainText) || t.skip(plainText)) return;
  if (textOnly) {
    const out = t.text(raw);
    if (out == null) { t.misses.add(norm(raw)); return; }
    if (out === norm(raw)) return;
    if (run.length === 1) {
      const n = run[0] as Text;
      const lead = /^\s*/.exec(n.data)![0];
      const trail = /\s*$/.exec(n.data)![0];
      n.data = lead + out + trail;
    } else replaceRun(run, out, false, doc);
    return;
  }
  const out = t.html(raw);
  if (out == null) {
    // No key for the sentence: reported, left in English.
    t.misses.add(norm(raw));
    return;
  }
  replaceRun(run, out, true, doc);
}

/**
 * Translates every unit inside `root` (an element, a fragment or a document).
 * `skip`: a selector of elements to leave alone (in the browser: pieces cut for motion).
 */
export function translateTree(root: Node, t: Translator, skip?: string) {
  const doc = (root.nodeType === 9 ? root : root.ownerDocument) as Document;
  const visit = (node: Node) => {
    if (isEl(node)) {
      if (SKIP_TAGS.has(node.tagName) || node.hasAttribute('data-i18n-skip') || (skip && node.matches(skip))) return;
      // With scripts on, a <noscript> holds its markup as one text node, already translated by the build: nothing to read.
      if (node.tagName === 'NOSCRIPT' && node.firstChild && !node.firstElementChild) return;
      translateAttrs(node, t);
      // A month as a heading: "May" on its own is also the short one of a date tile, with its own entry.
      if (node.hasAttribute('data-month')) { node.textContent = localDay((node.textContent ?? '').trim(), t.lang) ?? node.textContent; return; }
    }
    if (isEl(node) && node.tagName.toUpperCase() === 'TITLE') {
      const v = node.textContent ?? '';
      if (v.trim() && !t.skip(v)) {
        const out = t.text(v);
        if (out != null) node.textContent = out; else t.misses.add(norm(v));
      }
      return;
    }
    const kids = Array.from(node.childNodes);
    let run: Node[] = [];
    let hasText = false;
    const flush = () => {
      // A unit already in the language (a re-rendered piece of a translated page): leave it whole.
      if (hasText && t.skip(run.map((n) => n.textContent ?? '').join(''))) { run = []; hasText = false; return; }
      // Names and numbers at the edges ("CH 04", "01") are not part of the sentence.
      // So is a clock time in its own element (a timeline's "9:00 PM" cell): translated on its own, to 21:00.
      const edge = (n: Node | undefined) => !!n && isEl(n) && (t.fixed(n.textContent ?? '') || time24((n.textContent ?? '').trim()) != null);
      const head: Node[] = [];
      const tail: Node[] = [];
      while (run.length && (edge(run[0]) || (isText(run[0]) && !run[0].data.trim() && edge(run[1])))) head.push(run.shift()!);
      while (run.length && (edge(run[run.length - 1]) || (isText(run[run.length - 1]) && !(run[run.length - 1] as Text).data.trim() && edge(run[run.length - 2])))) tail.unshift(run.pop()!);
      hasText = run.some((n) => isText(n) && !!n.data.trim());
      [...head, ...tail].forEach((n) => isEl(n) && visit(n));
      if (run.length) {
        if (hasText) translateRun(run, t, doc);
        else run.forEach((n) => isEl(n) && visit(n));
      }
      run = [];
      hasText = false;
    };
    for (const k of kids) {
      if (isText(k)) { run.push(k); if (k.data.trim()) hasText = true; continue; }
      if (isEl(k) && wordy(k)) { run.push(k); continue; }
      flush();
      if (isEl(k)) visit(k);
    }
    flush();
  };
  if (root.nodeType === 9) visit((root as Document).documentElement);
  else visit(root);
}
