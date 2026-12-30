/**
 * Contracts & docs, block 6 of the 12-20 feedback (#162 #165 #168 #169 #170):
 * the pure rules of the document form and of a document's state, kept out of
 * the screen so they are tested on their own.
 */
import type { QuoteDifference } from '@/lib/services/quoteVersion';
import { t, dateName, intlLocale, LANGUAGES } from '@/lib/i18n';
import { dayIn } from '@/lib/dayName';
import { clockRange } from '@/lib/clock';
import { parseLocalDate, todayLocal } from '@/lib/dates';
import { nextNight, type NightRow } from '@/lib/nextNight';
import { occursOn } from '@/lib/recurrenceSkips';
import { currencySymbol } from '@/lib/currency';
import { calculateDepositAmount, formatQuoteMoney, quoteDepositPercent, roundCents, totalsForQuote } from '@/lib/services/quoteMath';
import type { Quote } from '@/app/data/quotes';
import { effectiveStatus, isRider, type Contract } from '@/lib/services/contracts';

// ───────────────────────────── #162 the gig's fields ─────────────────────────────

/** What a linked gig writes into the form. */
export interface GigFill {
  eventName: string;
  eventDate: string;
  clientName: string;
  clientEmail: string;
  title: string;
}

export const GIG_FIELDS: (keyof GigFill)[] = ['eventName', 'eventDate', 'clientName', 'clientEmail', 'title'];

export interface GigLike {
  title: string;
  event_date: string | null;
  client_name: string | null;
  /** The client's company, when it has one. */
  client_company?: string | null;
  client_email: string | null;
  venue_name: string | null;
  /** It repeats: which nights it is on. */
  series?: NightRow;
}

/** A gig's day, or its row: its hours too, and the nights of one that repeats. */
export type GigDate = string | null | NightRow;
const onNight = (gig: NightRow, day: string | null | undefined): boolean => !!day && occursOn({ date: gig.event_date, is_recurring: true, recurrence_rule: gig.recurrence_rule }, day);

/** A gig that repeats, beside a document for one of its nights: on that night. */
export const gigOnNight = <G extends GigLike>(gig: G, day: string | null | undefined): G => (gig.series && onNight(gig.series, day) ? { ...gig, event_date: day!.slice(0, 10) } : gig);

/** Who a contract is with: the client's company, else the person. The one rule of every way into a contract. */
export const contractClient = (who: Pick<GigLike, 'client_name' | 'client_company'>): string => (who.client_company ?? '').trim() || (who.client_name ?? '').trim();

/**
 * The gig with its client in full. A gig held from a quote keeps only the person, and the company stays on
 * the quote: taken from there while it is still the same person. A gig made from a quote has a copy of it, which
 * stays behind when another person is typed on the gig: not theirs. Any other company of the gig wins.
 */
export const gigWithClient = <G extends Pick<GigLike, 'client_name' | 'client_company'> & { client_email?: string | null }>(gig: G, terms?: Pick<QuoteTerms, 'client'> | null): G => {
  const quoted = terms?.client;
  const own = (gig.client_name ?? '').trim();
  // Ninth walk F3: a gig born without the email (confirmed from a sent quote) finds it on the quote, for the same person.
  if (quoted?.client_email && !(gig.client_email ?? '').trim() && (!own || same(own, quoted.client_name ?? ''))) gig = { ...gig, client_email: quoted.client_email };
  const company = (gig.client_company ?? '').trim();
  if (!quoted?.client_company) return gig;
  if (own && !same(own, quoted.client_name ?? '')) return company && same(company, quoted.client_company) ? { ...gig, client_company: null } : gig;
  if (company) return gig;
  return { ...gig, client_company: quoted.client_company, client_name: own || quoted.client_name };
};

/**
 * The form fields a gig fills: its name, date, client (or venue), email and
 * the title "Performance agreement · {gig}". No gig ("None"): nothing but the
 * bare title.
 */
export const gigFill = (ev: GigLike | null, kindLabel: string): GigFill =>
  ev
    ? {
        eventName: ev.title,
        eventDate: ev.event_date ? ev.event_date.slice(0, 10) : '',
        clientName: contractClient(ev) || ev.venue_name || '',
        clientEmail: ev.client_email || '',
        title: `${kindLabel} · ${ev.title}`,
      }
    : { eventName: '', eventDate: '', clientName: '', clientEmail: '', title: kindLabel };

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * #162: another gig (or None) picked. Each field the previous gig filled, and
 * that still reads as it filled it, or is empty, takes the new gig's value,
 * empty when the new gig has none: the previous client's email or the
 * previous gig's title never stay. A field the band typed itself stays.
 */
export const relinkGig = (form: GigFill, prev: GigFill | null, next: GigFill): GigFill => {
  const out = { ...form };
  for (const k of GIG_FIELDS) {
    const current = form[k];
    if (!current.trim() || (prev && same(current, prev[k]))) out[k] = next[k];
  }
  return out;
};

// ───────────────────────────── #165 from the quote ─────────────────────────────

/** The quote's terms, shown on the new contract and written into its "Notes & terms". */
export interface QuoteTerms {
  fee: string;
  deposit: string;
  whenWhere: string;
  cancellation: string;
  /** The clause the text gets for it. Left out by a draft kept from before it was here. */
  cancelClause?: string;
  /** Who the quote is for. */
  client?: Pick<GigLike, 'client_name' | 'client_company'> & { client_email?: string | null };
  /** The quote's price or deposit is not the one the client accepted (2.0): said before the contract leaves, never put back by itself. */
  apart?: { quoteId: string; lines: QuoteDifference[] };
  /** All of it came in: the sentences that would still ask for it (a text written earlier may have one). */
  settled?: string[];
  /** The contract's "Notes & terms": the quote's money and cancellation, then the standard clauses that don't touch them. */
  notes: string;
}

/** Standard clauses kept under the quote's own terms (fee, deposit and cancellation come from the quote). */
const CLAUSES_BESIDE_QUOTE = [
  'Performance: the band performs live at the event on the date and times agreed.',
  'Venue: the client provides safe access for load-in, a stage area, power near the stage and a secure place for equipment.',
  'Hospitality: meals and soft drinks for the band and crew, plus parking for the band vehicles.',
  'Breaks & overtime: sets include short breaks; extra time on the day is charged at the agreed rate.',
  'Recordings: no professional audio or video recording without the band’s written consent.',
  'Force majeure: neither party is liable for cancellations caused by events beyond their control.',
];

/** Dec 22: a contract says its dates in full, with the year. New texts only: a saved one is never rewritten for it. */
export const fullDate = (value?: string | null): string => {
  if (!value) return '';
  const d = parseLocalDate(value.slice(0, 10));
  return isNaN(d.getTime()) ? '' : dateName(d, { year: 'numeric', month: 'short', day: 'numeric' });
};

const cancellationClause = (q: Pick<Quote, 'cancellationPolicy' | 'cancellationTerms'>): { label: string; clause: string } => {
  switch (q.cancellationPolicy) {
    case 'flexible':
      return {
        label: t('Flexible, as in the quote'),
        clause: t('Cancellation (flexible, as in the quote): if the client cancels, payments made are refunded in full up to 30 days before the event, 50% from 30 to 15 days, 25% in the last 15 days.'),
      };
    case 'strict':
      return {
        label: t('Strict, as in the quote'),
        clause: t('Cancellation (strict, as in the quote): if the client cancels more than 60 days before the event, 50% of payments made is refunded; after that, nothing is refunded.'),
      };
    case 'custom': {
      const own = (q.cancellationTerms || '').trim();
      return {
        label: t('As in the quote'),
        clause: own ? t('Cancellation (as in the quote): {terms}', { terms: own }) : t('Cancellation: as agreed in the quote.'),
      };
    }
    default:
      return {
        label: t('Moderate, as in the quote'),
        clause: t('Cancellation (moderate, as in the quote): if the client cancels, payments made are refunded in full more than 60 days before the event, 50% from 60 to 30 days, nothing in the last 30 days.'),
      };
  }
};

/**
 * #165: "Prepare contract" on an accepted quote. Its fee, deposit, date,
 * times and place, and its cancellation policy, in the app's language and
 * the quote's currency, so the contract never says something else than the
 * quote the client accepted. `received`: what already came in; a line of its own, true on
 * the day the text is written. Up to the deposit it changes no term; past it, the balance is what is left.
 */
export const quoteContractTerms = (q: Partial<Quote>, received?: number | null): QuoteTerms => {
  const sym = currencySymbol(q.currency || 'USD');
  const money = (n: number) => formatQuoteMoney(n, sym, intlLocale());
  const hasMath = (q.subtotal || 0) > 0 || (q.lineItems?.length || 0) > 0;
  const total = hasMath ? totalsForQuote(q).total : q.total || 0;
  // The deposit as agreed: the quote's stored one, else worked out from its percentage.
  const asked = quoteDepositPercent(q);
  const stored = q.depositRequired !== false && asked > 0 && q.depositAmount != null && Number(q.depositAmount) > 0 ? Number(q.depositAmount) : null;
  const depositAmount = stored ?? calculateDepositAmount(total, asked);
  const dp = stored != null
    ? (total > 0 ? Math.round((depositAmount / total) * 1000) / 10 : asked)
    : asked;
  const fee = money(total);
  const deposit = dp > 0 ? `${dp}% · ${money(depositAmount)}` : t('No deposit');
  const venue = q.venueName || q.venueCity || '';
  const date = fullDate(q.eventDate);
  const time = clockRange(q.eventTimeStart, q.eventTimeEnd);
  const whenWhere = [date, time, venue].filter(Boolean).join(' · ');
  const cancel = cancellationClause({ cancellationPolicy: q.cancellationPolicy ?? 'moderate', cancellationTerms: q.cancellationTerms });
  const balanceDue = fullDate(q.balanceDueDate);
  // More than the deposit came in: only the rest is still due, and nothing once all of it is there.
  const balance = Math.max(0, roundCents(total - Math.max(depositAmount, received ?? 0)));
  const paid = { fee, percent: dp, deposit: money(depositAmount), balance: money(balance), date: balanceDue };
  // All of it came in: nothing is said to be due.
  const settled = total > 0 && roundCents(total - (received ?? 0)) <= 0;
  // The sentences that ask for it, with the sums as agreed.
  const asks = (left: number): string[] => {
    const agreed = { ...paid, balance: money(left) };
    return dp > 0
      ? [
        t('Fee & payment: the fee is {fee}. A deposit of {percent}% ({deposit}) confirms the booking; the balance of {balance} is due by {date}.', agreed),
        t('Fee & payment: the fee is {fee}. A deposit of {percent}% ({deposit}) confirms the booking; the balance of {balance} is due on the event date.', agreed),
      ]
      : [t('Fee & payment: the fee is {fee}, due on the event date.', { fee })];
  };
  const payment =
    dp > 0
      ? balance <= 0
        ? t('Fee & payment: the fee is {fee}. A deposit of {percent}% ({deposit}) confirms the booking.', paid)
        : asks(balance)[balanceDue ? 0 : 1]
      : settled
        ? t('Fee & payment: the fee is {fee}, paid in full.', { fee })
        : asks(total)[0];
  const lines = [
    whenWhere ? t('When and where: {details}.', { details: whenWhere }) : '',
    payment,
    received && received > 0 ? t('Received as of {date}: {amount}.', { date: fullDate(todayLocal()), amount: money(received) }) : '',
    cancel.clause,
    ...CLAUSES_BESIDE_QUOTE.map((line) => t(line)),
  ].filter(Boolean);
  return { fee, deposit, whenWhere, cancellation: cancel.label, cancelClause: cancel.clause, client: { client_name: q.clientName ?? null, client_company: q.clientCompany ?? null, client_email: q.clientEmail?.trim() || null }, notes: lines.join('\n\n'),
    ...(settled ? { settled: asks(roundCents(total - depositAmount)) } : {}) };
};

// ───────────────────────────── #168 changed after sending ─────────────────────────────

/**
 * #168: a contract edited after it went to the client goes back to Draft and
 * keeps its first send date (the server keeps it, 242): "Changed after
 * sending", to send again. Riders have their own versions.
 */
export const changedAfterSending = (c: Pick<Contract, 'status' | 'sent_at' | 'type'>): boolean =>
  !isRider(c) && c.status === 'draft' && !!c.sent_at;

// ───────────────────────────── #169 the gig's own contract ─────────────────────────────

/** #169: the gig's contract to open: a signed one first, else the newest. Riders are not its contract. */
export const contractOfGig = <C extends Pick<Contract, 'id' | 'event_id' | 'type' | 'status' | 'created_at'>>(list: C[], eventId: string): C | null => {
  const own = list.filter((c) => c.event_id === eventId && !isRider(c));
  if (!own.length) return null;
  return own.find((c) => c.status === 'signed') ?? [...own].sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))[0];
};

/** Where the gig's contract stands. `unsigned`: it went out and ran out with no signature. */
export type GigContractState = 'draft' | 'sent' | 'unsigned' | 'signed';
export const contractStateOf = (list: Pick<Contract, 'id' | 'event_id' | 'type' | 'status' | 'created_at' | 'expires_at' | 'event_date'>[]): GigContractState | null => {
  const c = list.length ? contractOfGig(list, String(list[0].event_id)) : null;
  if (!c) return null;
  if (c.status === 'signed' || c.status === 'draft') return c.status;
  return effectiveStatus(c) === 'expired' ? 'unsigned' : 'sent';
};
/** The same words on the quote, on the gig and on Home; the button that opens it says them too. */
export const contractStateText = (state: GigContractState | null, t: (s: string) => string): string =>
  state === 'signed' ? t('Contract signed') : state === 'sent' ? t('Contract sent, waiting') : state === 'draft' ? t('Finish the contract') : state === 'unsigned' ? t('Contract not signed yet') : t('No contract yet');

/** The gig's newest rider: a second one is a new version of it, not another document. */
export const riderOfGig = <C extends Pick<Contract, 'event_id' | 'type' | 'created_at'>>(list: C[], eventId: string): C | null =>
  list.filter((c) => c.event_id === eventId && isRider(c)).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))[0] ?? null;

// ───────────────────────────── #170 the gig moved ─────────────────────────────

/**
 * #170: the date the linked gig moved to, when it is not the document's any
 * more; null otherwise. Computed in the app: the document keeps its own
 * date and the gig's is read with the list, no server change needed.
 */
export const gigMovedTo = (
  c: Pick<Contract, 'event_id' | 'event_date'> & Partial<Pick<Contract, 'gig_date_kept'>>,
  gigDates: Record<string, GigDate | undefined>,
): string | null => {
  if (!c.event_id || !c.event_date) return null;
  const at = gigDates[c.event_id];
  // One of the nights it repeats on is its own.
  if (at && typeof at === 'object' && at.is_recurring && onNight(at, c.event_date)) return null;
  const gig = at && typeof at === 'object' ? (at.is_recurring ? nextNight(at) : at.event_date) : at;
  if (!gig) return null;
  const a = c.event_date.slice(0, 10);
  const b = gig.slice(0, 10);
  // Review M3: "Keep this date" for this move; the gig moving again asks again.
  if (c.gig_date_kept && c.gig_date_kept.slice(0, 10) === b) return null;
  return a === b ? null : b;
};

/** The document with the hours of its gig (gigPlayed), when the gig is on the document's own night. */
export const withGigHours = <C extends Pick<Contract, 'event_id' | 'event_date'>>(c: C, gigDates: Record<string, GigDate | undefined>): C & Pick<Contract, 'gig_start' | 'gig_end'> => {
  const at = c.event_id ? gigDates[c.event_id] : null;
  if (!at || typeof at !== 'object') return c;
  const its = at.is_recurring ? onNight(at, c.event_date) : (at.event_date ?? '').slice(0, 10) === (c.event_date ?? '').slice(0, 10);
  return its ? { ...c, gig_start: at.start_time, gig_end: at.end_time } : c;
};

/**
 * #170: the old date in the document's text becomes the new one, in
 * whichever of the app's languages it was written (review M2: the text may
 * be in another language than the app's now): "Nov 21, 2026", "21 nov 2026",
 * "21. Nov. 2026", long month names, and the day and month alone. Says
 * whether it found the date, so the screen can ask to check the text.
 */
export const moveDateInTextChecked = (
  text: string | null | undefined,
  from: string,
  to: string,
): { text: string | null; found: boolean } => {
  if (!text) return { text: text ?? null, found: false };
  const a = parseLocalDate(from.slice(0, 10));
  const b = parseLocalDate(to.slice(0, 10));
  if (isNaN(a.getTime()) || isNaN(b.getTime())) return { text, found: false };
  const forms: Intl.DateTimeFormatOptions[] = [
    // The long forms first: they contain the short ones.
    { day: 'numeric', month: 'long', year: 'numeric' },
    { day: 'numeric', month: 'short', year: 'numeric' },
    { month: 'long', day: 'numeric' },
    { month: 'short', day: 'numeric' },
  ];
  // A space typed by hand matches Intl's no-break ones; "Nov" matches "nov".
  const spaces = (k: string) => k.replace(/[\s\u00a0\u202f]+/g, ' ').toLowerCase();
  const pairs = new Map<string, string>();
  for (const opts of forms) {
    for (const { id } of LANGUAGES) {
      const tag = intlLocale(id);
      // As Intl has it ("1 sept."), and as the app writes it ("1 sept").
      for (const write of [(d: Date) => d.toLocaleDateString(tag, opts), (d: Date) => dayIn(tag, d, opts)]) {
        const before = spaces(write(a));
        if (!pairs.has(before)) pairs.set(before, write(b));
      }
    }
  }
  // One pass, longest first, never inside a number: "Nov 2" is not the
  // start of "Nov 21", and a date just written is not read again.
  const keys = [...pairs.keys()].sort((x, y) => y.length - x.length);
  const escape = (k: string) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '[\\s\\u00a0\\u202f]+');
  const re = new RegExp(`(^|\\D)(${keys.map(escape).join('|')})(?!\\d)`, 'gi');
  let found = false;
  // The character before is captured: iOS before 16.4 has no lookbehind.
  const out = text.replace(re, (_m, before: string, m: string) => {
    found = true;
    return before + (pairs.get(spaces(m)) ?? m);
  });
  return { text: out, found };
};

export const moveDateInText = (text: string | null | undefined, from: string, to: string): string | null =>
  moveDateInTextChecked(text, from, to).text;
