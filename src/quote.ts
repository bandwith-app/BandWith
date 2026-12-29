// /quote.html — the client's quote page (migration 099). No account.
// The link carries a 64-character token. bw_quote_link_seen marks the
// first open (the admins hear it) and returns what the client may see:
// the client summary the band published, its version, the PDF and the
// conversation. The client accepts (typed name + "I accept", recorded
// with the time, on the version they saw), declines (optional reason) or
// writes to the band; the band answers from the app and the reply shows
// up here. `&preview=1` is the admin's own preview: nothing is recorded
// (`&k=` adds the draft balance the admin is looking at, 185).
//
// 168: once the band asks for the final balance, the same page shows the
// balance due, by when, and how to pay it (bank details with Copy buttons,
// the band's own Stripe payment link, cash), above the same quote with
// what was already received. When the band records it as received, the
// page says thank you instead.

import { clientQuotePdfUrl, isQuoteStoragePdf, type QuotePdfKeys } from './lib/quotePdfLink';
import type { ClientBalance, ClientQuoteSnapshot, QuoteLinkView } from './quote/types';
import { QUOTE_STRINGS, fill, pickQuoteLang, type QuoteLang, type QuoteStrings } from './quote/strings';
import { pageChanges, type PageChange } from './quote/changes';
import { moneyCameIn, withMoneyNow } from './quote/moneyNow';
import { paidAndLeft } from '../supabase/functions/_shared/quote-money';
import { rememberFocus, restoreFocus } from './quote/focus';
import { formatClock } from './lib/clockFormat';
import { dayIn } from './lib/dayName';
import { invoiceNumber, readClientInvoice } from './lib/invoice';
import { BW_LIME, brandTheme, safeBrandLogo, withAlpha } from './lib/quoteBrand';
import './styles/geist-mono.css';
import { iconNode, type GlyphName } from './app/components/icons/glyphs';
import { pageLargeText } from './lib/pageLargeText';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

const params = new URL(window.location.href).searchParams;
const token = (params.get('t') ?? '').toLowerCase();
// 176: each PDF has its own key (bw_quote_link_pdf_keys), never the token:
// a copied PDF link opens that one PDF only, not a later one or the page.
let pdfKeys: QuotePdfKeys = {};
const preview = params.get('preview') === '1';
// 185: the admin's draft balance (Preview in the app), shown only with its key.
const previewKey = preview && /^[0-9a-f]{64}$/.test(params.get('k') ?? '') ? (params.get('k') as string) : '';
const forcedLang = params.get('l') ?? '';
let lang: QuoteLang = pickQuoteLang([forcedLang, ...(navigator.languages ?? []), navigator.language ?? '']);
let S: QuoteStrings = QUOTE_STRINGS[lang];
document.documentElement.lang = lang;

const app = document.getElementById('app') as HTMLElement;

// ---------------------------------------------------------------- DOM

type Child = Node | string | null | undefined | false;
function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | boolean | ((e: Event) => void)> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === 'function') el.addEventListener(k.replace(/^on/, ''), v);
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false) el.setAttribute(k, v);
  }
  for (const c of children) if (c) el.append(c);
  return el;
}
/** A button's icon, before its word, as in the app. */
const ico = (name: GlyphName) => iconNode(name, { size: 20 });

// ---------------------------------------------------------------- formatting

/** One clock per language (U1.8): "8:30 PM" for an English client, "20:30" otherwise. */
const english = () => String(lang).startsWith('en');
const hhmm = (v?: string | null) => formatClock(v, english()) || (v ? v.slice(0, 5) : '');
const ymd = (v: string) => {
  const [y, m, d] = v.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
};
const shortDate = (v?: string | null) =>
  v ? new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', year: 'numeric' }).format(ymd(v)) : '';
const stampDate = (iso: string) => new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));
const clockOpts = (): Intl.DateTimeFormatOptions =>
  english() ? { hour: 'numeric', minute: '2-digit', hour12: true } : { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
const stampTime = (iso: string) => new Intl.DateTimeFormat(lang, clockOpts()).format(new Date(iso));
const stamp = (iso: string) =>
  dayIn(lang, new Date(iso), { day: 'numeric', month: 'short', ...clockOpts() });
let currency = 'EUR';
/** `cur`: another currency than the quote's (183: the deposit in the gig's currency). */
const money = (n: number, cur = currency) => {
  try {
    return new Intl.NumberFormat(lang, { style: 'currency', currency: cur, maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);
  } catch {
    return `${n} ${cur}`;
  }
};

// ---------------------------------------------------------------- data

type Api = {
  seen: () => Promise<QuoteLinkView | null>;
  view: () => Promise<QuoteLinkView | null>;
  respond: (action: 'accept' | 'decline', name: string | null, reason: string | null, version: number, option?: string | null) => Promise<QuoteLinkView | null>;
  message: (body: string) => Promise<QuoteLinkView | null>;
  /** 352: the answer to a change of the accepted quote. */
  change: (action: 'accept' | 'decline', name: string | null, reason: string | null, version: number) => Promise<QuoteLinkView | null>;
};

class RpcError extends Error {
  constructor(public status: number, public code: string) {
    super(code || String(status));
  }
}

async function rpc<T>(fn: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    // Publishable keys go on `apikey` only: they are not JWTs.
    headers: { 'Content-Type': 'application/json', apikey: PUBLISHABLE_KEY as string },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let code = '';
    try {
      code = ((await res.json()) as { code?: string }).code ?? '';
    } catch {
      /* no body */
    }
    throw new RpcError(res.status, code);
  }
  return (await res.json()) as T;
}

const remoteApi: Api = {
  seen: () => rpc('bw_quote_link_seen', { p_token: token }),
  view: () =>
    previewKey
      ? rpc('bw_quote_link_preview', { p_token: token, p_key: previewKey })
      : rpc('bw_quote_link_view', { p_token: token }),
  // 245: the option only when there is one (a server before 245 has no p_option).
  respond: (action, name, reason, version, option) =>
    rpc('bw_quote_link_respond', { p_token: token, p_action: action, p_name: name, p_reason: reason, p_version: version, ...(option ? { p_option: option } : {}) }),
  message: (body) => rpc('bw_quote_link_message', { p_token: token, p_body: body }),
  change: (action, name, reason, version) =>
    rpc('bw_quote_change_respond', { p_token: token, p_action: action, p_name: name, p_version: version, p_reason: reason }),
};
let api: Api = remoteApi;

let view: QuoteLinkView | null = null;
// The page could not be loaded (no signal, server down): not a bad link.
let offline = false;
let busy = false;
let failure: string | null = null;
let fieldError: { field: 'name' | 'check' | 'option'; text: string } | null = null;
let stale = false;
/** The band changed the quote and its new version is not here yet: the server refused the answer, the page is the same. */
let behind = false;
// Typed text survives re-renders.
const draft = { name: '', checked: false, reason: '', message: '', option: '' };

/** 245 (point 8): options the client chooses from; choosing one is the acceptance. */
function choosable(q: ClientQuoteSnapshot | null | undefined): boolean {
  const opts = q?.options;
  return !!opts && opts.length > 1 && opts.every((o) => !!o.id && !!o.choice);
}

/** The option picked on this version, if it is still offered. */
function pickedOption(q: ClientQuoteSnapshot) {
  return choosable(q) ? q.options!.find((o) => o.id === draft.option) ?? null : null;
}

/** The quote as it reads with the option picked: its rows, totals and deposit. */
function shown(v: QuoteLinkView): ClientQuoteSnapshot {
  const o = v.status !== 'accepted' ? pickedOption(v.quote) : null;
  return o?.choice ? { ...v.quote, ...o.choice } : v.quote;
}

function readFields() {
  const v = (id: string) => (document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | null)?.value;
  draft.name = v('acc-name') ?? draft.name;
  draft.reason = v('reason') ?? draft.reason;
  draft.message = v('message') ?? draft.message;
  const box = document.getElementById('acc-check') as HTMLInputElement | null;
  if (box) draft.checked = box.checked;
  const picked = document.querySelector<HTMLInputElement>('input[name="quote-option"]:checked');
  if (picked) draft.option = picked.value;
}

/** With everything the band recorded (F1): the page never asks for what already came in. */
const moneyNow = (v: QuoteLinkView) => withMoneyNow(v, S.depositReceivedRow);

/**
 * Show a view from the server. `keepStale` (the poll): a notice already on
 * screen stays. A different version of a quote not yet accepted is a new
 * quote for the client: the "I accept" box ticked for the old one is
 * cleared (the typed name stays) and the page says it was updated, so an
 * acceptance is always given on the version on screen.
 */
function applyView(next: QuoteLinkView | null, keepStale = false) {
  if (!next) return;
  const asked = (v: QuoteLinkView | null) => (v?.change?.status === 'asked' ? v.change.version : null);
  // Another quote to say yes to, or (352) another change: the box ticked for the old one is not a yes to it.
  const revised = !!view && (next.status !== 'accepted' ? next.version !== view.version : asked(next) !== null && asked(view) !== null && asked(next) !== asked(view));
  if (next.stale) behind = !revised && !!view;
  else if (revised || next.status !== view?.status) behind = false;
  if (revised) draft.checked = false;
  view = next;
  stale = !!next.stale || revised || (keepStale && stale);
  currency = next.quote?.currency || 'EUR';
  if (!forcedLang && next.lang && next.lang in QUOTE_STRINGS && next.lang !== lang) {
    lang = next.lang as QuoteLang;
    S = QUOTE_STRINGS[lang];
    document.documentElement.lang = lang;
  }
  // Last: its line is in the page's language.
  view = moneyNow(next);
}

async function act(run: () => Promise<QuoteLinkView | null>, focus?: string) {
  if (busy || !view || preview) return;
  readFields();
  busy = true;
  failure = null;
  render();
  try {
    const next = await run();
    if (!next) {
      // The link was turned off or replaced meanwhile: nothing was recorded.
      view = null;
    } else {
      applyView(next);
      if (focus === 'sent') draft.message = '';
      // Accepting changes the PDF shown (the accepted one): its own key.
      await refreshPdfKeys();
    }
  } catch (e) {
    if (e instanceof RpcError && e.code === 'BWQ01' && view) {
      // 187 round 10: the band cancelled or deleted the date meanwhile; nothing was recorded.
      view = { ...view, unavailable: true };
    } else if (e instanceof RpcError && e.code === 'BWQ02') {
      // 245: the option is not on the quote any more (a new version): nothing was recorded.
      draft.option = '';
      fieldError = { field: 'option', text: S.optionsChanged };
      applyView(await api.view().catch(() => null));
    } else {
      failure = e instanceof RpcError && e.code === '54000' ? S.tooMany : S.error;
    }
  }
  busy = false;
  render();
  app.querySelector<HTMLElement>(focus === 'sent' ? '#message' : '[data-focus]')?.focus();
}

function accept() {
  readFields();
  fieldError = null;
  const option = pickedOption(view!.quote);
  if (choosable(view!.quote) && !option) fieldError = { field: 'option', text: S.needOption };
  else if (draft.name.trim().length < 2) fieldError = { field: 'name', text: S.needName };
  else if (!draft.checked) fieldError = { field: 'check', text: S.needCheck };
  if (fieldError) {
    render();
    const target = fieldError.field === 'option' ? 'quote-options' : fieldError.field === 'name' ? 'acc-name' : 'acc-check';
    (document.getElementById(target)?.querySelector<HTMLElement>('input') ?? document.getElementById(target))?.focus();
    return;
  }
  const version = view!.version;
  void act(() => api.respond('accept', draft.name.trim(), null, version, option?.id ?? null));
}

function decline() {
  readFields();
  const version = view!.version;
  void act(() => api.respond('decline', null, draft.reason.trim() || null, version));
}

/** 352: yes or no to the change of a quote accepted before. */
function answerChange(action: 'accept' | 'decline') {
  readFields();
  const c = view!.change;
  if (c?.status !== 'asked') return;
  fieldError = null;
  if (action === 'accept') {
    if (draft.name.trim().length < 2) fieldError = { field: 'name', text: S.needName };
    else if (!draft.checked) fieldError = { field: 'check', text: S.needCheck };
    if (fieldError) {
      render();
      document.getElementById(fieldError.field === 'name' ? 'acc-name' : 'acc-check')?.focus();
      return;
    }
  }
  void act(() => api.change(action, action === 'accept' ? draft.name.trim() : null, action === 'decline' ? draft.reason.trim() || null : null, c.version));
}

function send() {
  readFields();
  const body = draft.message.trim();
  if (!body) {
    document.getElementById('message')?.focus();
    return;
  }
  void act(() => api.message(body), 'sent');
}

// ---------------------------------------------------------------- views

function simpleCard(kicker: string, title: string, body: string) {
  return h('section', { class: 'card ink' }, h('div', { class: 'kicker' }, kicker), title ? h('h1', {}, title) : null, body ? h('p', {}, body) : null);
}

const vars = (v: QuoteLinkView) => ({
  band: v.band_name,
  name: (v.client_name || '').trim().split(/\s+/)[0] || '',
  ref: v.quote.ref,
  n: v.version,
});

// ---------------------------------------------------------------- the look ("Stage ticket", 11-30)

/**
 * The band's colour (or BandWith ink + lime) as CSS variables on the page,
 * the text on it picked by contrast (quoteBrand.ts).
 */
function applyTheme(v: QuoteLinkView) {
  const t = brandTheme(v.quote?.brand?.color);
  const vars: Record<string, string> = {
    '--tq-bg': t.quote.bg,
    '--tq-fg': t.quote.fg,
    '--tq-acc': t.quote.accent,
    '--tq-line': withAlpha(t.quote.fg, 0.32),
    '--tq-track': withAlpha(t.quote.fg, 0.2),
    '--ti-bg': t.invoice.bg,
    '--ti-fg': t.invoice.fg,
    '--ti-acc': t.invoice.accent,
    '--ti-line': withAlpha(t.invoice.fg, 0.32),
    '--ti-track': withAlpha(t.invoice.fg, 0.18),
    '--act-bg': t.action.bg,
    '--act-fg': t.action.fg,
    // The step the client is on: ink + lime, or the band's colour.
    '--now-bg': t.quote.bg,
    '--now-fg': t.isDefault ? t.quote.accent : t.quote.fg,
    '--now-bar': t.isDefault ? BW_LIME : t.quote.bg,
    '--bar-btn-bg': t.isDefault ? BW_LIME : t.quote.fg,
    '--bar-btn-fg': t.quote.bg,
    '--hl': t.highlight,
  };
  for (const [k, val] of Object.entries(vars)) app.style.setProperty(k, val);
}

/** The band's logo (https only), or its name; a logo that fails to load falls back to the name. */
function bandMark(v: QuoteLinkView) {
  const mark = h('div', { class: 'mark', 'data-testid': 'band-mark' });
  const logo = safeBrandLogo(v.quote.brand?.logo);
  if (logo) {
    const img = h('img', { src: logo, alt: v.band_name, referrerpolicy: 'no-referrer', decoding: 'async' });
    img.addEventListener('error', () => mark.replaceChildren(v.band_name));
    mark.append(img);
  } else {
    mark.append(v.band_name);
  }
  return mark;
}

function topBar(v: QuoteLinkView, label: string) {
  return h('header', { class: 'topbar' }, bandMark(v), h('span', { class: 'kicker' }, `${label}${v.quote.ref ? ` ${v.quote.ref}` : ''}`));
}

/** "Sat, Jun 12, 2027": short enough for the ticket's two columns. */
const factDate = (v?: string | null) =>
  v ? dayIn(lang, ymd(v), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '';
const pillDate = (v: string) => dayIn(lang, ymd(v), { day: 'numeric', month: 'short' });

/** The event and the total on one ticket; its stub is the price. */
function quoteTicket(v: QuoteLinkView, q: ClientQuoteSnapshot, asTitle: 'h1' | 'h2') {
  const facts = h('div', { class: 'facts' });
  const fact = (label: string, value?: string | null, sub?: string | null, wide = false) =>
    value && facts.append(h('div', wide ? { class: 'wide' } : {}, h('span', { class: 'kicker' }, label), value, sub ? h('span', { class: 'sub' }, sub) : null));
  fact(S.date, factDate(q.date));
  fact(S.time, q.start ? `${hhmm(q.start)}${q.end ? `–${hhmm(q.end)}` : ''}` : null);
  if (q.venue) fact(S.venue, q.venue, q.city);
  else fact(S.city, q.city);
  fact(S.guests, q.guests ? String(q.guests) : null);
  fact(S.lineup, q.lineup);
  fact(S.sets, q.sets, null, true);
  const client = (v.client_name || '').trim();
  const said =
    v.called_off ? null : v.status === 'accepted' ? S.acceptedPill : q.validUntil && !v.expired ? fill(S.validTo, { date: pillDate(q.validUntil) }) : null;
  const tax = q.vatLabel ? (q.vat > 0 ? `${q.vatLabel} · ${money(q.vat)}` : q.vatLabel) : null;
  return h(
    'section',
    { class: 'ticket quote', 'data-testid': 'quote-ticket' },
    h(
      'div',
      { class: 'main' },
      h('div', { class: 'kicker acc' }, client ? fill(S.forClient, { name: client }) : S.kicker),
      h(asTitle, { class: 'title' }, q.title || v.band_name),
      v.updated_at ? h('p', { class: 'kicker upd' }, fill(S.updated, { date: stampDate(v.updated_at) })) : null,
      facts.childElementCount ? facts : null,
    ),
    h('div', { class: 'perf', 'aria-hidden': 'true' }),
    h(
      'div',
      { class: 'stub' },
      h(
        'div',
        {},
        h('div', { class: 'kicker dim' }, S.total),
        h('div', { class: 'amount acc', 'data-testid': 'ticket-total' }, money(q.total)),
        tax ? h('div', { class: 'tax' }, tax) : null,
      ),
      said ? h('span', { class: 'said-so' }, v.status === 'accepted' ? iconNode('check') : null, said) : null,
    ),
  );
}

type StepState = 'now' | 'next' | 'later' | 'done';

/**
 * The deposit as the band recorded it (183, 342): how much came in, and in which currency. `amount` null: received,
 * no amount recorded; 0: the band said that none of it came in. undefined: not received.
 */
function cameIn(v: QuoteLinkView): { amount: number | null; cur: string } | undefined {
  if (!v.deposit_paid) return undefined;
  const cur = v.deposit_paid_currency && /^[A-Z]{3}$/.test(v.deposit_paid_currency) ? v.deposit_paid_currency : currency;
  return { amount: v.deposit_paid_amount ?? null, cur };
}

/** Accept → deposit → balance, and where the client is now. */
function stepsCard(v: QuoteLinkView, q: ClientQuoteSnapshot) {
  if (v.called_off || v.unavailable || (v.expired && v.status !== 'accepted')) return null;
  // Marked paid for less than they accepted: what is left isn't asked, so no step is "now".
  if (v.gig_paid === 'part' && !v.balance) return null;
  const b = balanceOf(v);
  const accepted = v.status === 'accepted';
  const dep = q.deposit && q.deposit.amount > 0 ? q.deposit : null;
  // The balance asked with no deposit in: the deposit step is gone, also when something else came in (the sums
  // say that by its own name). "Received" is only for a deposit that was.
  const got = cameIn(v);
  // Nor is it there when the band said that none of it came in: all of it is left.
  const none = got?.amount === 0;
  const other = b ? 0 : v.other_paid ?? 0;
  const showDeposit = !!dep && !none && !((b || other > 0) && !v.deposit_paid);
  const list = h('ol', { class: 'steps' });
  let n = 0;
  const step = (key: string, title: string, note: string | null, state: StepState, paid = false) => {
    const label = { now: S.stateNow, next: S.stateNext, later: S.stateLater, done: paid ? S.statePaid : S.stateDone }[state];
    list.append(
      h(
        'li',
        { class: `step ${state}`, 'data-step': key, 'data-state': state },
        h('span', { class: 'n', 'aria-hidden': 'true' }, String(++n).padStart(2, '0')),
        h('div', {}, h('b', {}, title), note ? h('small', {}, note) : null),
        h('span', { class: 'st' }, state === 'done' ? iconNode('check', { size: 14 }) : null, label),
      ),
    );
  };
  step(
    'accept',
    S.stepAccept,
    accepted && v.accepted_at ? fill(S.stepAcceptedOn, { date: stampDate(v.accepted_at) }) : S.stepAcceptNote,
    accepted ? 'done' : v.status === 'declined' ? 'next' : 'now',
  );
  if (showDeposit && dep) {
    const depDone = accepted && !!v.deposit_paid;
    step(
      'deposit',
      // What came in, not what was asked; not recorded: no amount.
      !depDone ? fill(S.stepDeposit, { amount: money(dep.amount) }) : got?.amount ? fill(S.stepDeposit, { amount: money(got.amount, got.cur) }) : S.depositRow,
      depDone
        ? S.stepReceived
        : `${fill(S.stepDepositNote, { percent: dep.percent })}${dep.dueDate ? ` · ${fill(S.balanceDueBy, { date: shortDate(dep.dueDate) })}` : ''}`,
      depDone ? 'done' : accepted ? 'now' : 'next',
      true,
    );
  }
  // 352: something else came in, and its balance is to be asked again: what is left counts it.
  if (other > 0) step('other', S.otherPaidRow, money(other), 'done', true);
  const before = none ? 0 : got?.amount && got.cur === currency ? got.amount : showDeposit ? dep?.amount ?? 0 : 0;
  const rest = b ? b.amount : Math.max(0, q.total - before - other);
  step(
    'balance',
    fill(dep && !none ? S.stepBalance : S.stepPayment, { amount: money(rest) }),
    v.balance_paid
      ? v.balance_paid_at
        ? fill(S.stepAcceptedOn, { date: stampDate(v.balance_paid_at) })
        : null
      : b
        ? b.dueDate
          ? fill(S.balanceDueBy, { date: shortDate(b.dueDate) })
          : null
        : fill(S.stepBalanceLater, vars(v)),
    v.balance_paid ? 'done' : b ? 'now' : 'later',
    true,
  );
  return h('section', { class: 'card' }, h('h2', {}, S.howItGoes), list);
}

/**
 * The next action stays in reach while the client reads (a quote to answer,
 * a balance to pay): it takes them to the form, and steps aside once the
 * form itself is on screen.
 */
function actionBar(label: string, amount: string, action: string, icon: GlyphName, target: string) {
  const go = () => {
    const el = document.querySelector<HTMLElement>(target);
    if (!el) return;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView?.({ behavior: still ? 'auto' : 'smooth', block: 'center' });
    el.focus({ preventScroll: true });
  };
  return h(
    'div',
    { class: 'actionbar no-print', 'data-testid': 'action-bar' },
    h('div', { class: label.includes(' ') ? 'what long' : 'what' }, h('span', { class: 'kicker' }, label), h('b', {}, amount)),
    h('button', { class: 'go', type: 'button', onclick: go }, ico(icon), action),
  );
}

let barWatch: IntersectionObserver | null = null;
/** Hide the bar while what it points to is on screen. */
function watchBar(bar: HTMLElement, target: HTMLElement | null) {
  barWatch?.disconnect();
  barWatch = null;
  if (!target || typeof IntersectionObserver === 'undefined') return;
  try {
    barWatch = new IntersectionObserver((entries) => {
      const seen = entries.some((e) => e.isIntersecting);
      if (seen) bar.setAttribute('data-away', '');
      else bar.removeAttribute('data-away');
    });
    barWatch.observe(target);
  } catch {
    // A nicety only: the bar simply stays.
    barWatch = null;
  }
}

let barSize: ResizeObserver | null = null;
/** The page keeps as much room under it as the bar is tall: with a long due date, or larger text, the bar has two rows. */
function keepClearOf(bar: HTMLElement) {
  barSize?.disconnect();
  const room = () => document.body.style.setProperty('--bar', `${bar.offsetHeight}px`);
  room();
  if (typeof ResizeObserver === 'undefined') return;
  barSize = new ResizeObserver(room);
  barSize.observe(bar);
}

function quoteCard(v: QuoteLinkView, q: ClientQuoteSnapshot) {
  const list = h('ul', { class: 'items' });
  for (const [i, it] of (q.items || []).entries()) {
    list.append(
      h(
        'li',
        {},
        h('span', { class: 'n', 'aria-hidden': 'true' }, String(i + 1).padStart(2, '0')),
        h('div', { class: 'what' }, h('b', {}, it.label), it.detail ? h('span', {}, it.detail) : null),
        h('div', { class: 'amt' }, it.amount == null ? S.included : money(it.amount)),
      ),
    );
  }
  const totals = h('div', { class: 'totals' });
  const line = (label: string, value: Child, cls = '') => totals.append(h('div', cls ? { class: cls } : {}, h('span', {}, label), h('span', {}, value)));
  if (q.discount > 0) {
    line(S.subtotal, h('s', {}, money(q.subtotal)));
    line(S.discount, `−${money(q.discount)}`);
    line(S.net, money(q.net));
  } else {
    line(S.subtotal, money(q.subtotal));
  }
  if (q.vatLabel) line(q.vatLabel, money(q.vat));
  const b = balanceOf(v);
  if (b) {
    // The balance: the agreed total, what was received, what is left.
    line(b.total !== q.total ? S.agreedTotal : S.total, money(b.total), 'grand');
    for (const r of b.received) line(r.label, `−${money(r.amount)}`);
    // F13: paid, the payment that closed it is a line too: the lines reach the $0 under them.
    const last = v.balance_paid ? Math.round((b.total - b.received.reduce((sum, r) => sum + r.amount, 0)) * 100) / 100 : 0;
    if (last > 0) line(S.balanceReceived, `−${money(last)}`);
    line(S.balanceRow, money(v.balance_paid ? 0 : b.amount), v.balance_paid ? 'grand' : 'grand due');
  } else {
    line(S.total, money(q.total), 'grand');
    const m = v.other_paid ? paidAndLeft(v) : null;
    if (m && m !== 'unsaid') {
      // 352: paid on a balance that is to be asked again: the lines say all of it, and what is left.
      if (m.paid > m.other) line(S.depositReceivedRow, `−${money(m.paid - m.other)}`);
      line(S.otherPaidRow, `−${money(m.other)}`);
      line(S.balanceRow, money(m.left), 'grand');
    } else if (q.deposit) {
      // Something else came in, or the date is off (344): this is what was asked, and says so.
      const got = cameIn(v);
      const other = v.called_off || (got?.amount != null && (got.amount !== q.deposit.amount || got.cur !== currency));
      line(fill(other ? S.depositAsked : S.deposit, { percent: q.deposit.percent }), money(q.deposit.amount));
    }
    if (q.validUntil) line(S.validUntil, shortDate(q.validUntil));
  }

  const card = h('section', { class: 'card' }, h('h2', {}, S.itemsTitle), list, totals);
  if (q.discountNote) card.append(h('p', { class: 'mute small' }, q.discountNote));
  if (q.options && q.options.length > 1 && !(choosable(q) && answerable(v))) {
    const opts = h('ul', { class: 'items' });
    for (const o of q.options) {
      opts.append(h('li', {}, h('div', { class: 'what' }, h('b', {}, o.label), o.detail ? h('span', {}, o.detail) : null), h('div', { class: 'amt' }, money(o.total))));
    }
    card.append(h('div', { class: 'kicker', style: 'margin-top:22px' }, S.options), opts);
  }
  if (q.notes) card.append(h('div', { class: 'kicker', style: 'margin-top:22px' }, S.notes), h('p', { class: 'pre' }, q.notes));
  // 12-20 #127: cancellation, how to pay and the hotel the band chose (as on the PDF).
  const conds = Array.isArray(q.conditions) ? q.conditions.filter((c) => c && typeof c.label === 'string' && typeof c.value === 'string') : [];
  if (conds.length) {
    const dl = h('dl', { class: 'cond', 'data-testid': 'quote-conditions' });
    for (const c of conds) dl.append(h('dt', {}, c.label), h('dd', {}, c.value));
    card.append(h('div', { class: 'kicker', style: 'margin-top:22px' }, S.conditions), dl);
  }
  if (q.terms) card.append(h('div', { class: 'kicker', style: 'margin-top:22px' }, S.terms), h('p', { class: 'pre mute small' }, q.terms));
  // 176: the PDF through the link (checked by the server each time).
  // F1: money came in after it was drawn, and the quote's own PDF still asks for it: the page itself is the paper.
  const old = !b?.pdfUrl && moneyCameIn(v);
  const storedPdf = old ? null : b?.pdfUrl || v.pdf_url;
  const pdf =
    clientQuotePdfUrl(storedPdf, SUPABASE_URL, b?.pdfUrl ? pdfKeys.balance : pdfKeys.doc, b?.pdfUrl ? 'balance' : 'doc', lang) ??
    // No gate yet (176 not applied): the stored PDF link, as before.
    (pdfGateMissing && isQuoteStoragePdf(storedPdf) ? storedPdf : null) ??
    (import.meta.env.DEV && token === 'demo' ? storedPdf : null);
  if (b) {
    // The balance as a document of its own: the page itself, printed.
    card.append(
      h(
        'div',
        { class: 'stack no-print' },
        h('button', { class: 'btn light', type: 'button', onclick: () => window.print() }, ico('download'), S.savePdf),
        pdf ? h('a', { class: 'btn light', href: pdf, target: '_blank', rel: 'noopener' }, ico('download'), S.pdf) : null,
      ),
    );
    return card;
  }
  card.append(
    pdf
      ? h('div', { class: 'stack' }, h('a', { class: 'btn light', href: pdf, target: '_blank', rel: 'noopener' }, ico('download'), S.pdf))
      : // Not answered yet: the PDF of this version can still be on its way. Accepted, no other is made, not after a
        // chosen option (245) nor after a change (352): the page itself is saved as a PDF, as the final email says.
        h(
          'div',
          { class: 'stack' },
          old || v.status === 'accepted' ? null : h('p', { class: 'mute small' }, S.pdfPending),
          h('button', { class: 'btn light no-print', type: 'button', onclick: () => window.print() }, ico('download'), S.savePdf),
        ),
  );
  return card;
}

// ---------------------------------------------------------------- balance (168)

/** The balance request, only on an accepted quote (the server already checks). */
const balanceOf = (v: QuoteLinkView): ClientBalance | null => (v.status === 'accepted' && !v.called_off && v.balance && v.balance.amount > 0 ? v.balance : null);

/** A payment link the page may turn into a button: https only. */
const safeHref = (url?: string | null) => (url && /^https:\/\/[^\s"'<>\\]+$/i.test(url) ? url : null);

let copiedKey: string | null = null;
function copyValue(key: string, value: string) {
  const done = () => {
    copiedKey = key;
    render();
    window.setTimeout(() => {
      if (copiedKey === key) {
        copiedKey = null;
        render();
      }
    }, 2000);
  };
  try {
    void navigator.clipboard.writeText(value).then(done, () => selectValue(key));
  } catch {
    selectValue(key);
  }
}
/** No clipboard: select the value so the client can copy it by hand. */
function selectValue(key: string) {
  const el = document.querySelector<HTMLElement>(`[data-copy="${key}"]`);
  if (!el) return;
  const range = document.createRange();
  range.selectNodeContents(el);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
}

/** An IBAN reads in groups of four (IT60 X054 2811…); Copy still gives the plain value. */
const groupIban = (value: string) =>
  /^[A-Z]{2}\d{2}[A-Z0-9]{8,30}$/.test(value) ? value.replace(/(.{4})(?=.)/g, '$1 ') : value;

function copyRow(dl: HTMLElement, key: string, label: string, value: string) {
  dl.append(
    h('dt', {}, label),
    h(
      'dd',
      { class: 'copy-row' },
      h('span', { 'data-copy': key, ...(/amount$/.test(key) ? { class: 'amt' } : {}) }, groupIban(value)),
      h(
        'button',
        { class: 'copy no-print', type: 'button', 'aria-label': fill(S.copyLabel, { label }), onclick: () => copyValue(key, value) },
        copiedKey === key ? S.copied : S.copy,
      ),
    ),
  );
}

/**
 * A horizontal fold on screen (dual-screen phone half folded, "laptop"):
 * the app shell's regions, or the browser's Viewport Segments API.
 */
function horizontalFold(): { top: number; bottom: number } | null {
  const w = window as unknown as {
    __bwRegions?: { division?: { y: number; w: number; h: number } | null };
    viewport?: { segments?: DOMRect[] };
  };
  const d = w.__bwRegions?.division;
  if (d && d.w > d.h) return { top: d.y, bottom: d.y + d.h };
  const segs = w.viewport?.segments;
  if (segs && segs.length === 2 && segs[0].bottom <= segs[1].top) return { top: segs[0].bottom, bottom: segs[1].top };
  return null;
}

/** The balance card (or the accepted card above the deposit) reaches past the fold, so the Copy buttons and Pay start below it. */
function clearFold(hero: HTMLElement) {
  const fold = horizontalFold();
  hero.style.minHeight = '';
  if (!fold) return;
  const top = hero.getBoundingClientRect().top + window.scrollY;
  if (top < fold.top) hero.style.minHeight = `${Math.ceil(fold.bottom + 12 - top)}px`;
}

// The fold moves with the hinge (and the window): follow it without a re-render.
for (const type of ['bwregions', 'resize']) {
  window.addEventListener(type, () => {
    const hero = document.querySelector<HTMLElement>('[data-balance-hero]');
    if (hero) clearFold(hero);
  });
}

/** The invoice: the balance due on its own ticket, its stub what was already paid. */
function invoiceTicket(v: QuoteLinkView, b: ClientBalance) {
  const paidAll = !!v.balance_paid;
  const paid = paidAll ? b.total : Math.max(0, b.total - b.amount);
  const pct = b.total > 0 ? Math.min(100, Math.round((paid / b.total) * 100)) : 0;
  const progress = fill(S.paidOf, { paid: money(paid), total: money(b.total) });
  // 211 (plan F5): the balance as a numbered invoice (the band's own series),
  // its receipt once paid. Absent on balances sent before: nothing is shown.
  const inv = readClientInvoice(b.invoice);
  const number = invoiceNumber(paidAll ? 'receipt' : 'invoice', inv, lang);
  const docName = number
    ? fill(paidAll ? S.receiptDoc : S.invoiceDoc, { number })
    : paidAll ? S.receiptDocPlain : S.invoiceDocPlain;
  const docLine = inv
    ? h(
        'div',
        { class: 'doc', 'data-testid': 'invoice-doc' },
        h('b', {}, docName),
        inv.issuedOn ? h('span', { class: 'dim' }, ` · ${fill(S.issuedOn, { date: shortDate(inv.issuedOn) })}`) : null,
      )
    : null;
  return h(
    'section',
    { class: 'ticket invoice', 'data-testid': 'invoice-ticket', ...(paidAll ? { role: 'status' } : {}) },
    h(
      'div',
      { class: 'main' },
      h('div', { class: 'kicker acc' }, v.quote.title || v.band_name),
      docLine,
      paidAll
        ? h('h1', { 'data-focus': true, tabindex: '-1' }, S.paidTitle)
        : h('h1', {}, S.balanceTitle),
      paidAll
        ? h('p', {}, v.balance_paid_at ? fill(S.paidBody, { band: v.band_name, date: stampDate(v.balance_paid_at) }) : fill(S.paidBodyNoDate, { band: v.band_name }))
        : h('div', { class: 'big', 'data-testid': 'balance-amount' }, money(b.amount)),
      !paidAll && b.dueDate ? h('div', { class: 'due' }, fill(S.balanceDueBy, { date: shortDate(b.dueDate) })) : null,
      inv?.payer
        ? h(
            'div',
            { class: 'billto', 'data-testid': 'invoice-payer' },
            h('span', { class: 'kicker' }, S.billTo),
            h('b', {}, inv.payer.name),
            inv.payer.company ? h('span', {}, inv.payer.company) : null,
            inv.payer.email ? h('span', {}, inv.payer.email) : null,
          )
        : null,
      inv?.notFiscal ? h('p', { class: 'fine', 'data-testid': 'invoice-not-fiscal' }, S.notFiscal) : null,
    ),
    h('div', { class: 'perf', 'aria-hidden': 'true' }),
    h(
      'div',
      { class: 'stub full' },
      h('div', { class: 'progress-row' }, h('span', {}, progress), h('span', { class: 'dim' }, `${pct}%`)),
      h(
        'div',
        { class: 'progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(pct), 'aria-label': progress },
        h('i', { style: `width:${pct}%` }),
      ),
    ),
  );
}

function payCard(v: QuoteLinkView, b: ClientBalance) {
  const card = h('section', { class: 'card', 'data-testid': 'pay-card' }, h('h2', { id: 'pay-title', tabindex: '-1' }, S.howTitle));
  if (b.note) {
    card.append(h('div', { class: 'kicker', style: 'margin-top:18px' }, fill(S.bandNote, { band: v.band_name })), h('p', { class: 'pre' }, b.note));
  }
  // The quickest way first: the band's own card payment page.
  const stripe = safeHref(b.stripeUrl);
  if (stripe) {
    card.append(
      h('div', { class: 'kicker', style: 'margin-top:22px' }, S.cardTitle),
      h(
        'div',
        { class: 'stack' },
        h('a', { class: 'btn lime acc', href: stripe, target: '_blank', rel: 'noopener noreferrer' }, ico('arrowUpRight'), fill(S.payCard, { amount: money(b.amount) })),
      ),
      h('p', { class: 'mute small' }, fill(S.cardNote, { band: v.band_name, amount: money(b.amount) })),
    );
  }
  if (b.bank && b.bank.length) {
    const dl = h('dl', { class: 'pay' });
    b.bank.forEach((r, i) => copyRow(dl, `bank-${i}`, r.label, r.value));
    copyRow(dl, 'amount', S.balanceRow, money(b.amount));
    if (b.reference) copyRow(dl, 'ref', S.reference, b.reference);
    card.append(h('div', { class: 'kicker', style: 'margin-top:22px' }, S.bankTitle), h('div', { style: 'margin-top:12px' }, dl));
  }
  if (b.cash) card.append(h('div', { class: 'kicker', style: 'margin-top:22px' }, S.cashTitle), h('p', { class: 'pre' }, b.cash));
  card.append(h('p', { class: 'mute small', style: 'margin-top:22px' }, fill(S.alreadyPaid, vars(v))));
  return card;
}

// ---------------------------------------------------------------- deposit (168)

/**
 * After the client accepted: how to pay the deposit (the band's bank details
 * with Copy buttons, its own payment link), or that it was received.
 */
function depositCard(v: QuoteLinkView, q: ClientQuoteSnapshot) {
  // Called off: nothing is asked and nothing is said to have come in (the band knows, statusCard sends there).
  if (v.status !== 'accepted' || v.called_off || !q.deposit || !(q.deposit.amount > 0)) return null;
  const amount = money(q.deposit.amount);
  const kicker = h('div', { class: 'kicker' }, `${v.band_name} · ${S.depositKicker}${q.ref ? ` ${q.ref}` : ''}`);
  const came = cameIn(v);
  // The band said that nothing came in: no thank you for it, and no asking for it twice.
  if (came?.amount === 0) return null;
  if (came) {
    // 183: what the band recorded, in the gig's currency ($300 on a €500
    // deposit says $300). No amount recorded (or a server before 183): no
    // amount, never the one asked.
    const got = came.amount ? money(came.amount, came.cur) : null;
    return h(
      'section',
      { class: 'card', role: 'status', 'data-testid': 'deposit-paid' },
      kicker,
      h('h2', {}, S.depositPaidTitle),
      h('p', {}, got ? fill(S.depositPaidBody, { ...vars(v), amount: got }) : fill(S.depositPaidBodyNoAmount, vars(v))),
    );
  }
  // The band marked the gig paid (F1), or something else came in (352): no deposit is asked.
  if (v.gig_paid || v.other_paid) return null;
  const pay = q.pay;
  // No way to pay on the page (a cancelled date, or a summary from before 168): nothing.
  if (!pay) return null;
  if (pay.later) {
    // 12-20 #154/#307: the band has no bank details or payment link on the
    // quote: the client reads who sends them.
    return h(
      'section',
      { class: 'card', role: 'status', 'data-testid': 'deposit-next' },
      kicker,
      h('h2', {}, S.nextTitle),
      h('p', {}, fill(S.payDetailsLater, { ...vars(v), amount })),
    );
  }
  const card = h(
    'section',
    { class: 'card', 'data-testid': 'deposit-pay' },
    kicker,
    h('h2', {}, S.depositTitle),
    h('div', { class: 'big' }, amount),
    q.deposit.dueDate ? h('p', { class: 'kicker', style: 'margin-top:10px' }, fill(S.balanceDueBy, { date: shortDate(q.deposit.dueDate) })) : null,
    h('p', {}, fill(S.depositIntro, vars(v))),
  );
  if (pay.bank && pay.bank.length) {
    const dl = h('dl', { class: 'pay' });
    pay.bank.forEach((r, i) => copyRow(dl, `dep-bank-${i}`, r.label, r.value));
    copyRow(dl, 'dep-amount', S.depositRow, amount);
    if (pay.reference) copyRow(dl, 'dep-ref', S.reference, pay.reference);
    card.append(h('div', { class: 'kicker', style: 'margin-top:22px' }, S.bankTitle), h('div', { style: 'margin-top:12px' }, dl));
  }
  const stripe = safeHref(pay.stripeUrl);
  if (stripe) {
    card.append(
      h('div', { class: 'kicker', style: 'margin-top:22px' }, S.cardTitle),
      h('div', { class: 'stack' }, h('a', { class: 'btn lime acc', href: stripe, target: '_blank', rel: 'noopener noreferrer' }, ico('arrowUpRight'), fill(S.payCard, { amount }))),
      h('p', { class: 'mute small' }, fill(S.cardNote, { band: v.band_name, amount })),
    );
  }
  card.append(h('p', { class: 'mute small', style: 'margin-top:22px' }, fill(S.alreadyPaid, vars(v))));
  return card;
}

function statusCard(v: QuoteLinkView) {
  if (v.called_off) {
    // 344: first of all, that the date is off, and who to write to for what was paid. No sum: the band knows it.
    return h(
      'section',
      { class: 'card ink', role: 'status', 'data-testid': 'called-off' },
      h('h2', { 'data-focus': true, tabindex: '-1' }, S.offTitle),
      h('p', {}, fill(S.offBody, vars(v))),
    );
  }
  if (v.change?.status === 'asked') return null;
  if (v.status === 'accepted' && v.accepted_at) {
    const at = { ...vars(v), who: v.accepted_by_band || v.accepted_name || '', date: stampDate(v.accepted_at), time: stampTime(v.accepted_at) };
    return h(
      'section',
      { class: 'card ink', role: 'status' },
      h('h2', { 'data-focus': true, tabindex: '-1' }, S.acceptedTitle),
      // No name: the band recorded the client's yes (by phone, in person).
      h('p', {}, fill(v.accepted_by_band ? S.acceptedBodyBy : v.accepted_name ? S.acceptedBody : S.acceptedBodyBand, at)),
      // 245: the option the client chose.
      v.quote.chosenOption?.label
        ? h('p', { 'data-testid': 'accepted-option' }, h('b', {}, fill(S.acceptedChoice, { option: v.quote.chosenOption.label })))
        : null,
      v.accepted_by_band ? null : h('p', { class: 'mute small' }, S.acceptedLegal),
    );
  }
  if (v.unavailable) {
    // 187 round 10: the band cancelled or deleted the date: no accept, the chat stays.
    return h('section', { class: 'card ink', role: 'status', 'data-testid': 'date-unavailable' }, h('h2', { 'data-focus': true, tabindex: '-1' }, S.unavailableTitle), h('p', {}, S.unavailableBody));
  }
  if (behind) {
    return h('section', { class: 'card ink', role: 'status', 'data-testid': 'quote-updating' }, h('h2', { 'data-focus': true, tabindex: '-1' }, S.updatingTitle), h('p', {}, S.updatingBody));
  }
  if (stale) {
    // Round 4: a polite status: it arrives on a refresh, while the client may be typing.
    return h('section', { class: 'card ink', role: 'status' }, h('h2', { 'data-focus': true, tabindex: '-1' }, S.staleTitle), h('p', {}, S.staleBody));
  }
  if (v.status === 'declined') {
    return h(
      'section',
      { class: 'card', role: 'status' },
      h('h2', { 'data-focus': true, tabindex: '-1' }, S.declinedTitle),
      v.decline_reason ? h('p', { class: 'mute' }, `“${v.decline_reason}”`) : null,
      h('p', {}, fill(S.declinedBody, vars(v))),
    );
  }
  if (v.expired && v.quote.validUntil) {
    return h(
      'section',
      { class: 'card ink', role: 'status' },
      h('h2', {}, fill(S.expiredTitle, { date: shortDate(v.quote.validUntil) })),
      h('p', {}, fill(S.expiredBody, vars(v))),
    );
  }
  return null;
}

/** One value of a change, as the page writes it elsewhere. */
function changeWords(c: PageChange, side: 'was' | 'now', cur: string): string {
  const x = c[side];
  if (x === null) return S.chgNone;
  if (c.fact === 'price' || c.fact === 'deposit') return money(Number(x), cur);
  if (c.fact === 'day') return factDate(String(x));
  if (c.fact === 'validUntil') return shortDate(String(x));
  if (c.fact === 'hours') return String(x).split('-').filter(Boolean).map((p) => hhmm(p)).join('–');
  return String(x);
}

/** 352: the band asks to change what was accepted: what it was, what it would be, yes or no. Until then nothing moves. */
function changeCard(v: QuoteLinkView) {
  const c = v.change;
  if (!c || v.status !== 'accepted' || v.called_off) return null;
  if (c.status === 'declined') {
    return h('section', { class: 'card', role: 'status', 'data-testid': 'change-declined' }, h('h2', {}, S.chgDeclinedTitle), h('p', {}, fill(S.chgDeclinedBody, vars(v))));
  }
  const q = c.quote;
  const names: Record<PageChange['fact'], string> = {
    day: S.date, hours: S.time, place: S.venue, city: S.city, lineup: S.lineup, sets: S.sets, included: S.itemsTitle, tax: q.vatLabel || v.quote.vatLabel || S.total,
    price: S.total, deposit: S.depositRow, validUntil: S.validUntil, guests: S.guests, title: S.chgEvent, conditions: S.conditions, terms: S.terms, notes: S.notes,
  };
  const rows = h('dl', { class: 'chg', 'data-testid': 'change-rows' });
  for (const x of pageChanges(v.quote, q)) {
    rows.append(
      h('dt', {}, names[x.fact]),
      x.was === null && x.now === null
        ? h('dd', {}, h('b', {}, S.chgChanged))
        : h('dd', {}, h('s', {}, changeWords(x, 'was', v.quote.currency)), h('span', { class: 'to' }, iconNode('arrowRight', { size: 16 }), h('span', { class: 'sr' }, S.chgNow), h('b', {}, changeWords(x, 'now', q.currency)))),
    );
  }
  const items = h('ul', { class: 'items' });
  for (const it of q.items || []) items.append(h('li', {}, h('div', { class: 'what' }, h('b', {}, it.label), it.detail ? h('span', {}, it.detail) : null), h('div', { class: 'amt' }, it.amount == null ? S.included : money(it.amount, q.currency))));
  const whole = h(
    'details',
    {},
    h('summary', {}, S.chgWhole),
    items,
    h('div', { class: 'totals' }, h('div', { class: 'grand' }, h('span', {}, S.total), h('span', {}, money(q.total, q.currency)))),
    q.notes ? h('p', { class: 'pre' }, q.notes) : null,
    ...(q.conditions ?? []).map((x) => h('p', { class: 'small' }, h('b', {}, x.label), ` ${x.value}`)),
    q.terms ? h('p', { class: 'pre mute small' }, q.terms) : null,
  );
  const err = (field: 'name' | 'check') => (fieldError?.field === field ? h('p', { class: 'err', id: `${field}-err`, role: 'alert' }, fieldError.text) : null);
  const name = h('input', { id: 'acc-name', type: 'text', autocomplete: 'name', maxlength: '120', 'aria-invalid': fieldError?.field === 'name' ? 'true' : 'false', ...(fieldError?.field === 'name' ? { 'aria-describedby': 'name-err' } : {}) });
  name.value = draft.name;
  const box = h('input', { id: 'acc-check', type: 'checkbox', ...(fieldError?.field === 'check' ? { 'aria-describedby': 'check-err' } : {}) });
  box.checked = draft.checked;
  const reason = h('textarea', { id: 'reason', maxlength: '1000' });
  reason.value = draft.reason;
  const disabled = busy || preview;
  const came = cameIn(v);
  const m = paidAndLeft(v, { change: true });
  const paid =
    m === 'unsaid' ? ((came && came.amount !== 0) || v.gig_paid ? S.chgPaidStays : null)
    : m.paid > 0 ? fill(m.left > 0 ? S.chgMoney : S.chgMoneyAll, { paid: money(m.paid, m.currency), left: money(m.left, m.currency) }) : null;
  // The day the email of the change says too. The balance keeps today's until they answer.
  const now = paidAndLeft(v);
  const was = now === 'unsaid' ? null : now.dueDate;
  const due = m !== 'unsaid' && m.left > 0 && m.dueDate && was && m.dueDate !== was ? fill(S.chgDue, { date: shortDate(m.dueDate), was: shortDate(was) }) : null;
  return h(
    'section',
    { class: 'card', 'data-testid': 'change-asked' },
    h('h2', { 'data-focus': true, tabindex: '-1' }, fill(S.chgTitle, vars(v))),
    h('p', {}, fill(S.chgIntro, { date: v.accepted_at ? stampDate(v.accepted_at) : '' })),
    rows,
    whole,
    paid ? h('p', { 'data-testid': 'change-money' }, paid) : null,
    due ? h('p', { 'data-testid': 'change-due' }, due) : null,
    h('div', { class: 'field' }, h('label', { class: 'kicker', for: 'acc-name' }, S.nameLabel), name),
    err('name'),
    h('div', { class: 'check' }, box, h('label', { for: 'acc-check' }, fill(S.chgCheck, { ...vars(v), n: c.version }))),
    err('check'),
    h('div', { class: 'stack' }, h('button', { class: 'btn lime acc', type: 'button', disabled, onclick: () => answerChange('accept') }, ico('check'), S.chgAccept)),
    h('p', { class: 'mute small' }, S.chgKeep),
    h(
      'details',
      {},
      h('summary', {}, S.chgDeclineOpen),
      h('div', { class: 'field' }, h('label', { class: 'kicker', for: 'reason' }, S.reasonLabel), reason),
      h('div', { class: 'stack' }, h('button', { class: 'btn light', type: 'button', disabled, onclick: () => answerChange('decline') }, ico('x'), S.chgDecline)),
    ),
  );
}

/** The client can still answer (accept or decline) on this page. */
const answerable = (v: QuoteLinkView) => !(v.status === 'accepted' || v.expired || v.unavailable);

/** 245: the options as cards; the one picked is what "I accept" accepts. */
function optionCards(v: QuoteLinkView) {
  const q = v.quote;
  if (!choosable(q)) return null;
  const picked = pickedOption(q);
  const invalid = fieldError?.field === 'option';
  const cards = q.options!.map((o, i) => {
    const input = h('input', {
      type: 'radio',
      name: 'quote-option',
      value: o.id!,
      id: `quote-option-${i}`,
      ...(invalid ? { 'aria-describedby': 'option-err' } : {}),
      onchange: () => {
        draft.option = o.id!;
        if (fieldError?.field === 'option') fieldError = null;
        readFields();
        render();
        document.getElementById(`quote-option-${i}`)?.focus();
      },
    }) as HTMLInputElement;
    input.checked = picked?.id === o.id;
    const dep = o.choice?.deposit && o.choice.deposit.amount > 0 ? fill(S.deposit, { percent: o.choice.deposit.percent }) + ` · ${money(o.choice.deposit.amount)}` : null;
    return h(
      'label',
      { class: `opt${input.checked ? ' on' : ''}`, for: `quote-option-${i}`, 'data-testid': 'quote-option' },
      input,
      h('span', { class: 'what' }, h('b', {}, o.label), o.detail ? h('span', {}, o.detail) : null, dep ? h('span', {}, dep) : null),
      h('span', { class: 'amt' }, money(o.choice?.total ?? o.total), input.checked ? h('span', { class: 'kicker' }, S.chosen) : null),
    );
  });
  return h(
    'fieldset',
    { class: 'opts', id: 'quote-options', tabindex: '-1', ...(invalid ? { 'aria-invalid': 'true' } : {}) },
    h('legend', { class: 'kicker' }, S.chooseTitle),
    h('p', { class: 'mute small', style: 'margin:4px 0 0' }, S.chooseNote),
    ...cards,
    invalid ? h('p', { class: 'err', id: 'option-err', role: 'alert' }, fieldError!.text) : null,
  );
}

function answerCard(v: QuoteLinkView) {
  if (!answerable(v)) return null;
  const err = (field: 'name' | 'check') => (fieldError?.field === field ? h('p', { class: 'err', id: `${field}-err`, role: 'alert' }, fieldError.text) : null);
  const name = h('input', {
    id: 'acc-name',
    type: 'text',
    autocomplete: 'name',
    maxlength: '120',
    'aria-invalid': fieldError?.field === 'name' ? 'true' : 'false',
    ...(fieldError?.field === 'name' ? { 'aria-describedby': 'name-err' } : {}),
  });
  name.value = draft.name;
  const box = h('input', { id: 'acc-check', type: 'checkbox', ...(fieldError?.field === 'check' ? { 'aria-describedby': 'check-err' } : {}) });
  box.checked = draft.checked;
  const reason = h('textarea', { id: 'reason', maxlength: '1000', placeholder: S.reasonPlaceholder });
  reason.value = draft.reason;
  const disabled = busy || preview;
  return h(
    'section',
    { class: 'card' },
    h('h2', v.status === 'declined' || stale ? {} : { 'data-focus': true, tabindex: '-1' }, S.question),
    optionCards(v),
    h('div', { class: 'field' }, h('label', { class: 'kicker', for: 'acc-name' }, S.nameLabel), name),
    err('name'),
    h('div', { class: 'check' }, box, h('label', { for: 'acc-check' }, fill(S.checkLabel, vars(v)))),
    err('check'),
    h('div', { class: 'stack' }, h('button', { class: 'btn lime acc', type: 'button', disabled, onclick: accept }, ico('check'), S.accept)),
    // 168: the deposit asked to confirm the date, named before the client accepts.
    shown(v).deposit && shown(v).deposit!.amount > 0
      ? h('p', { class: 'small', 'data-testid': 'accept-deposit' }, fill(
          // 12-20 #154/#307: "this page shows how to pay it" only when it will.
          // Older summaries (no payOnPage) keep the old words.
          shown(v).payOnPage === false ? S.acceptDepositNoPay : S.acceptDeposit,
          { ...vars(v), amount: money(shown(v).deposit!.amount) },
        ))
      : null,
    h('p', { class: 'mute small' }, fill(S.acceptNote, vars(v))),
    v.status !== 'declined'
      ? h(
          'details',
          {},
          h('summary', {}, S.declineOpen),
          h('div', { class: 'field' }, h('label', { class: 'kicker', for: 'reason' }, S.reasonLabel), reason),
          h('div', { class: 'stack' }, h('button', { class: 'btn light', type: 'button', disabled, onclick: decline }, ico('x'), S.decline)),
        )
      : null,
  );
}

/** `main`: there is nothing to answer or to pay, so writing to the band is what the page is for. */
function chatCard(v: QuoteLinkView, main: boolean) {
  const thread = h('div', { class: 'thread', role: 'log', 'aria-live': 'polite' });
  for (const m of v.messages || []) {
    thread.append(h('div', { class: `msg ${m.from}` }, m.body, h('small', {}, `${m.from === 'client' ? S.you : v.band_name} · ${stamp(m.at)}`)));
  }
  const box = h('textarea', { id: 'message', maxlength: '2000', placeholder: S.messagePlaceholder });
  box.value = draft.message;
  return h(
    'section',
    { class: 'card' },
    h('h2', {}, S.chatTitle),
    h('p', { class: 'mute' }, fill(S.chatBody, vars(v))),
    v.messages?.length ? thread : null,
    h('div', { class: 'field' }, h('label', { class: 'kicker', for: 'message' }, S.messageLabel), box),
    h('div', { class: 'stack' }, h('button', { class: `btn ${main ? 'lime acc' : 'light'}`, type: 'button', disabled: busy || preview, onclick: send }, ico('send'), S.send)),
  );
}

/** Desktop (and a dual screen side by side): the form or how to pay in a column of its own. */
const wideQuery = typeof window.matchMedia === 'function' ? window.matchMedia('(min-width: 960px)') : null;
wideQuery?.addEventListener?.('change', () => {
  readFields();
  render();
});

function render() {
  app.replaceChildren();
  document.body.classList.remove('has-bar');
  barWatch?.disconnect();
  if (offline) {
    const card = simpleCard('BandWith', S.offlineTitle, S.offlineBody);
    card.append(h('div', { class: 'stack' }, h('button', { class: 'btn lime', type: 'button', onclick: () => void load() }, ico('rotateCw'), S.retry)));
    app.append(card);
    return;
  }
  if (!view?.quote) {
    app.append(simpleCard('BandWith', S.invalidTitle, S.invalidBody));
    return;
  }
  const v = view;
  applyTheme(v);
  const wide = !!wideQuery?.matches;
  app.classList.toggle('wide', wide);
  const col: Node[] = [];
  let side: HTMLElement | null = null;
  const b = balanceOf(v);
  const name = vars(v).name;
  const top: Node[] = [topBar(v, b ? S.invoiceKicker : S.kicker)];
  if (preview) top.push(h('p', { class: 'note', role: 'note' }, S.preview));
  let fold: HTMLElement | null = null;
  let bar: HTMLElement | null = null;
  let barTarget: HTMLElement | null = null;
  // 352: a change to answer comes before everything else on the page.
  const change = changeCard(v);
  if (change) {
    if (stale && v.change?.status === 'asked') col.push(h('section', { class: 'card ink', role: 'status' }, h('h2', {}, S.staleTitle), h('p', {}, S.staleBody)));
    col.push(change);
  }
  if (b) {
    // 168: the balance first, then how to pay, then the same quote.
    if (!v.balance_paid) {
      // The greeting on its own line, as in the emails ("Ciao Giulia," then the sentence).
      col.push(h('p', { class: 'lede' }, ...(name ? [fill(S.hello, { name }), h('br')] : []), fill(S.balanceIntro, vars(v))));
    }
    fold = invoiceTicket(v, b);
    col.push(fold);
    if (!v.balance_paid) {
      side = payCard(v, b);
      barTarget = side;
      bar = actionBar(b.dueDate ? fill(S.balanceDueBy, { date: shortDate(b.dueDate) }) : S.balanceRow, money(b.amount), S.payNow, 'arrowDown', '#pay-title');
    }
    const steps = stepsCard(v, v.quote);
    if (steps) col.push(steps);
    col.push(quoteTicket(v, v.quote, 'h2'), quoteCard(v, v.quote));
  } else {
    const status = statusCard(v);
    if (status) col.push(status);
    const deposit = depositCard(v, v.quote);
    if (deposit) {
      // As the balance: the card above reaches past a fold, so Copy and Pay sit below it.
      if (status) fold = status;
      side = deposit;
    }
    if (answerable(v)) col.push(h('p', { class: 'lede' }, `${name ? `${fill(S.hello, { name })} ` : ''}${fill(S.intro, vars(v))}`));
    // 245: with an option picked, the quote reads as that option.
    const q = shown(v);
    col.push(quoteTicket(v, q, 'h1'));
    const steps = stepsCard(v, q);
    if (steps) col.push(steps);
    col.push(quoteCard(v, q));
    const answer = answerCard(v);
    if (answer) {
      side = answer;
      barTarget = answer;
      if (v.status !== 'declined') bar = actionBar(S.total, money(q.total), S.acceptShort, 'check', choosable(v.quote) && !pickedOption(v.quote) ? '#quote-options' : '#acc-name');
    }
  }
  const after: Node[] = [];
  if (failure) after.push(h('p', { class: 'note err', role: 'alert' }, failure));
  after.push(chatCard(v, !barTarget && side?.dataset.testid !== 'deposit-pay' && change?.dataset.testid !== 'change-asked'));
  // 163: on a plan without branding, the mark links to BandWith (paid plans §4.3).
  after.push(
    v.made_with
      ? h('p', { class: 'note', 'data-testid': 'made-with' }, h('a', { href: 'https://bandwith.fun', target: '_blank', rel: 'noopener' }, S.madeWith))
      : h('p', { class: 'note' }, 'BandWith'),
  );
  app.append(...top);
  if (wide) {
    // Two columns: the quote on the left, the answer (or how to pay) next to it.
    app.append(h('div', { class: 'col' }, ...col, ...after), side ? h('aside', { class: 'side' }, side) : h('div'));
  } else {
    // One column, the order a client reads in: how to pay (balance, deposit)
    // right under the card that announces it; the answer after the quote.
    if (side && (b || side.dataset.testid === 'deposit-pay' || side.dataset.testid === 'deposit-paid')) {
      col.splice(col.indexOf(fold ?? change ?? side) + 1, 0, side);
    } else if (side) {
      col.push(side);
    }
    app.append(...col, ...after);
  }
  if (fold) {
    fold.setAttribute('data-balance-hero', '');
    clearFold(fold);
  }
  if (bar) {
    app.append(bar);
    document.body.classList.add('has-bar');
    keepClearOf(bar);
    watchBar(bar, barTarget);
  }
}

// New band replies while the page stays open.
let polling = false;
/** The PDF keys of what the page shows now (none for the demo, or offline). */
let pdfGateMissing = false;
let keyRetry = 0;
let keyRetryPending = false;
let keyWatch = false;
const keysMoved = (next: QuotePdfKeys) =>
  JSON.stringify([next.doc ?? null, next.balance ?? null]) !== JSON.stringify([pdfKeys.doc ?? null, pdfKeys.balance ?? null]);
/** The keys of the document the link shows now; null when there are none to use. */
async function fetchPdfKeys(): Promise<QuotePdfKeys | null> {
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  startKeyWatch();
  try {
    const next = (await rpc<QuotePdfKeys | null>('bw_quote_link_pdf_keys', { p_token: token })) ?? {};
    keyRetry = 0;
    return next;
  } catch (e) {
    // Before 176 is applied there is no gate: the stored (public) PDF link,
    // as before. Any other failure: keep the last keys and try again soon.
    if (e instanceof RpcError && e.code === 'PGRST202') {
      pdfGateMissing = true;
      return null;
    }
    if (keyRetry < 4 && !keyRetryPending) {
      keyRetryPending = true;
      const wait = 2_000 * 3 ** keyRetry++;
      window.setTimeout(() => {
        keyRetryPending = false;
        void followPdfKeys();
      }, wait);
    }
    return null;
  }
}
/** With a view just fetched (loading, an answer sent): the keys that go with it. */
async function refreshPdfKeys(): Promise<void> {
  const next = await fetchPdfKeys();
  if (next) pdfKeys = next;
}
/**
 * Keys change when the band republishes: a new document, so maybe a new
 * version and price. Round 4: the page then reloads the whole view and shows
 * it with the new keys in one render, never a new PDF next to an old price;
 * when the view can't be had, the old keys stay too.
 */
async function followPdfKeys(): Promise<void> {
  if (busy || !view) return;
  const next = await fetchPdfKeys();
  if (!next || !keysMoved(next)) return;
  let fresh: QuoteLinkView | null;
  try {
    fresh = await api.view();
  } catch {
    return;
  }
  if (busy) return;
  readFields();
  if (fresh) {
    pdfKeys = next;
    applyView(fresh, true);
  } else {
    // Turned off or replaced meanwhile.
    view = null;
  }
  render();
}
/**
 * An open page asks again on every poll and whenever it comes back to the
 * screen: its PDF button never keeps a key the gate no longer opens (round 3).
 */
function startKeyWatch() {
  if (keyWatch || (import.meta.env.DEV && token === 'demo')) return;
  keyWatch = true;
  const check = async () => {
    if (document.hidden || busy || !view) return;
    await followPdfKeys();
  };
  window.setInterval(() => void check(), 30_000);
  document.addEventListener('visibilitychange', () => void check());
}

/**
 * What an open page shows from the server. 12-20 #143: the answer too (the
 * band recorded "accepted" or "declined" from the app, a date given up): a
 * page open since keeps neither Accept nor a stale status. A new version
 * counts, with or without a message (183).
 */
const viewKey = (a: QuoteLinkView) =>
  JSON.stringify([
    a.version,
    a.status,
    a.accepted_by_band ?? null,
    a.change?.status ?? null,
    a.change?.version ?? null,
    a.accepted_at ?? null,
    a.accepted_name ?? null,
    a.declined_at ?? null,
    a.decline_reason ?? null,
    !!a.expired,
    !!a.unavailable,
    !!a.called_off,
    a.messages,
    a.balance,
    a.balance_paid,
    a.deposit_paid,
    a.deposit_paid_amount,
    a.deposit_paid_currency,
    a.gig_paid,
    a.other_paid,
  ]);

/** 12-20 #143: how often an open page asks (and at once when it comes back to the screen). */
const POLL_MS = 15_000;

async function refreshView() {
  if (document.hidden || busy || !view) return;
  try {
    const next = await api.view();
    if (busy || !view) return;
    if (next && viewKey(moneyNow(next)) !== viewKey(view)) {
      readFields();
      // Round 4: the field the client is typing in stays focused, caret and all.
      const mark = rememberFocus();
      applyView(next, true);
      render();
      restoreFocus(mark);
    }
  } catch {
    /* try again next time */
  }
}

function poll() {
  window.setInterval(() => void refreshView(), POLL_MS);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void refreshView();
  });
}

async function load() {
  if (import.meta.env.DEV && token === 'demo') {
    api = (await import('./quote/demo')).demoQuoteApi(params.get('state') ?? '', params.get('brand') ?? '');
  } else if (!/^[0-9a-f]{64}$/.test(token) || !SUPABASE_URL || !PUBLISHABLE_KEY) {
    render();
    return;
  }
  app.replaceChildren(simpleCard('BandWith', '', S.loading));
  offline = false;
  let next: QuoteLinkView | null = null;
  try {
    next = await (preview ? api.view() : api.seen());
  } catch {
    offline = true;
  }
  // NULL: an unknown, replaced or turned-off link.
  if (next) await refreshPdfKeys();
  if (next) applyView(next);
  else view = null;
  const kicker = view && balanceOf(view) ? S.invoiceKicker : S.kicker;
  document.title = view?.quote ? `${kicker} ${view.quote.ref} · ${view.band_name}` : `${S.kicker} · BandWith`;
  render();
  if (view && !polling) {
    polling = true;
    poll();
  }
}

pageLargeText();
void load();
