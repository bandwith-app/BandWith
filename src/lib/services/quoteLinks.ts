/**
 * The client's quote link (migration 099): the admin sends a personal link
 * to /quote.html where the client accepts, declines or discusses the quote
 * without an account.
 *
 * The page shows a client summary the app publishes here
 * (bw_quote_link_publish), built from the same numbers and labels as the
 * PDF and already in the client's language. Editing a sent quote publishes
 * a new version: the same link then shows the latest one.
 */
import { isCancelledStatus } from '@/lib/eventStatus';
import { conditionsKey, quoteConditionRows } from '@/lib/quoteConditions';
import { isTbdVenue } from '@/lib/venueTbd';
import { supabase } from '@/lib/supabase';
import { APP_URL } from '@/lib/appUrl';
import { parseLocalDate } from '@/lib/dates';
import { builtinText } from '@/lib/i18n/builtins';
import { planRefusal } from '@/lib/userError';
import { intlLocale, translate, LANGUAGES, loadLocale, type Locale, type TranslateVars } from '@/lib/i18n';
import { formatDistance } from '@/lib/units';
import {
  calculateDepositAmount,
  calculateTotalsFromSubtotal,
  normalizedQuoteOption,
  roundPercent,
  DEFAULT_VAT_RATE,
  formatQuoteMoney,
  quoteDepositPercent,
  totalsForQuote,
} from '@/lib/services/quoteMath';
import { currencySymbol } from '@/lib/currency';
import { getEventTypeLabel, type Quote, type QuotePackageOption } from '@/app/data/quotes';
import type { ClientBalance, ClientQuoteChoice, ClientQuoteItem, ClientQuoteOption, ClientQuotePay, ClientQuoteSnapshot, QuoteLinkStatus, ClientInvoice } from '@/quote/types';
import type { AssignedInvoice } from '@/lib/invoice';
import { bankDetailRows, hasBankAccount, type BandPricingSettings } from '@/lib/services/pricing';
import { safePaymentUrl } from '@/lib/quoteBalance';
import { readAmount } from '@/lib/paidAmount';
import { fetchBandPlan } from '@/lib/usePlan';
import { madeWithMark } from '@/lib/planText';
import { quoteBrandOf } from '@/lib/quoteBrand';
import { quoteTaxLabel } from '@/lib/quoteTax';
import { lineupName } from '@/lib/clientText';
import { chosenOption, hasProductionLine, quoteBandSize, quoteOccasion, quoteSets } from '@/lib/quoteFacts';
import { quoteChanged } from '@/lib/quoteChanged';
import { rememberEarlierClient } from '@/lib/earlierClient';
import { unpricedProposalOption } from '@/lib/quoteOptionFloor';
import { QUOTE_EMAIL_INTERVAL_MS, quoteEmailWaitMs } from '../../../supabase/functions/_shared/quote-email-claim';

export type { ClientQuoteSnapshot, QuoteLinkStatus } from '@/quote/types';

/** What the page of an accepted quote says now, in words of their language: sums and days ready to read. */
export interface AcceptedNow {
  paid: string | null;
  full: boolean;
  left: string | null;
  leftBy: string | null;
  /** Asked while nothing came in. */
  deposit: string | null;
  depositBy: string | null;
}

export type QuoteMessageKind = 'sent' | 'reminder' | 'updated';
/** 352: a change of what they accepted: its total and, once something came in, what they paid and what is left of it. */
export interface ChangeMessage { samePrice: boolean; paid: string | null; left: string | null; day: string | null }
export type QuoteChannel = 'whatsapp' | 'sms' | 'email' | 'copy' | 'share';

export interface QuoteLinkRow {
  /** 183: a new recipient gets a new link (another id and token). */
  id?: string;
  quote_id: string;
  token: string;
  lang: Locale;
  status: QuoteLinkStatus;
  version: number;
  version_at: string | null;
  pdf_url: string | null;
  pdf_version: number | null;
  sent_at: string | null;
  first_viewed_at: string | null;
  responded_at: string | null;
  accepted_name: string | null;
  accepted_version: number | null;
  decline_reason: string | null;
  revoked_at: string | null;
  /** 168: the balance request on the client's page (null before 168 or before any). */
  balance?: ClientBalance | null;
  balance_version?: number | null;
  balance_at?: string | null;
  balance_sent_at?: string | null;
  balance_paid_at?: string | null;
  /** 183 round 5: who the link was published for (null before 183, or before the first publish). */
  recipient_name?: string | null;
  recipient_email?: string | null;
  /** 183: the deposit recorded as received on the quote. */
  deposit_received_amount?: number | string | null;
  /** 185: the balance the client was sent (what their page shows). */
  balance_sent?: ClientBalance | null;
  /** The version their page shows, and (187) the one they accepted. */
  snapshot?: ClientQuoteSnapshot | null;
  accepted_snapshot?: ClientQuoteSnapshot | null;
  /** 352: a change of the accepted quote, waiting for their yes or answered (absent before 352). */
  change?: QuoteLinkChange | null;
}

export type QuoteActivityKind =
  | 'sent'
  | 'resent'
  | 'reminded'
  | 'viewed'
  | 'updated'
  | 'client_message'
  | 'band_reply'
  | 'accepted'
  | 'declined'
  | 'link_rotated'
  | 'link_revoked'
  | 'balance_requested'
  | 'balance_updated'
  | 'balance_reminded'
  | 'balance_paid'
  | 'balance_reopened'
  | 'deposit_received'
  | 'deposit_reopened'
  | 'change_declined'
  | 'change_withdrawn';

/** 352: the change of an accepted quote the client was asked about: the last one, whatever came of it. */
export interface QuoteLinkChange {
  status: 'asked' | 'accepted' | 'declined' | 'withdrawn';
  version: number;
  snapshot: ClientQuoteSnapshot;
  at: string;
  answered_at?: string | null;
  /** 'client', or who in the band recorded the answer. */
  by?: string | null;
  reason?: string | null;
}

export interface QuoteActivity {
  id: string;
  kind: QuoteActivityKind;
  body: string | null;
  channel: QuoteChannel | null;
  version: number | null;
  created_at: string;
  /** 183: the link the row belongs to (a conversation line stays on its client's link). */
  link_id?: string | null;
  /** Who wrote it: null for the client's own, on their page. */
  actor_id?: string | null;
}

type Result<T> = { data: T | null; error: Error | null };

const asError = (e: unknown): Error => planRefusal(e) ?? (e instanceof Error ? e : new Error(String((e as { message?: string })?.message ?? e)));

const isLocale = (v: unknown): v is Locale => LANGUAGES.some((l) => l.id === v);

/**
 * The client's page. `preview` opens it without counting as "viewed";
 * `previewKey` (185) shows the admin's draft balance on it.
 */
export const quoteLinkUrl = (token: string, opts: { preview?: boolean; previewKey?: string | null } = {}) =>
  `${APP_URL}/quote.html?t=${token}${opts.preview ? '&preview=1' : ''}${opts.preview && opts.previewKey ? `&k=${opts.previewKey}` : ''}`;

// ------------------------------------------------------------------ summary

type SnapshotDefaults = {
  default_vat_rate?: number | null;
  default_deposit_rate?: number | null;
  core_members_count?: number | null;
} & Partial<Omit<BandPricingSettings, 'default_vat_rate' | 'default_deposit_rate' | 'core_members_count'>>;

/**
 * 168: how to pay the deposit, for the page once the client accepted: the
 * bank details the PDF prints (unless the quote hides them) and the band's
 * own payment link. Null when there is nothing to show.
 */
export function clientDepositPay(
  quote: Partial<Quote>,
  lang: Locale,
  settings: Partial<Omit<BandPricingSettings, 'default_vat_rate' | 'default_deposit_rate' | 'core_members_count'>>,
): ClientQuotePay | null {
  const bank = quote.showBankDetailsOnPdf !== false && hasBankAccount(settings) ? bankDetailRows(settings, lang) : null;
  const stripeUrl = safePaymentUrl(settings.stripe_payment_link);
  if (!bank?.length && !stripeUrl) return null;
  const ref = quote.quoteNumber || '';
  return {
    bank: bank?.length ? bank : null,
    stripeUrl,
    reference: ref ? translate(lang, '{ref} · Deposit', { ref }) : translate(lang, 'Deposit'),
  };
}

/** "( Pro Production )" → "Pro Production" (the PDF's column style). */
const unwrap = (s: string) => s.replace(/^\(\s*|\s*\)$/g, '');
const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0);
const clean = (v: unknown, max = 400) => {
  const s = typeof v === 'string' ? v.trim() : '';
  return s ? s.slice(0, max) : null;
};

/**
 * The rows of the quote as the PDF lists them (band fee, production,
 * moments, extras, travel, accommodation, meals), in `lang`. `amount: null`
 * is "Included".
 */
export function clientQuoteItems(
  quote: Partial<Quote>,
  lang: Locale,
  defaults: SnapshotDefaults = {},
  /** The option the rows are for: its size is on the band's row and the meals'. */
  option: QuotePackageOption | undefined = chosenOption(quote),
): ClientQuoteItem[] {
  const tr = (s: string, vars?: TranslateVars) => translate(lang, s, vars);
  const count = quoteBandSize(quote, defaults.core_members_count, option);
  const mainFee = quote.baseFee && quote.baseFee > 0 ? quote.baseFee : quote.subtotal || 0;

  const items: ClientQuoteItem[] = [];
  items.push({
    label: tr('MAIN BAND'),
    detail: count ? lineupName(count, lang) : null,
    amount: mainFee,
  });

  const prodTier = (quote as { productionTier?: string }).productionTier || 'standard';
  if (hasProductionLine(quote)) {
    const included = quote.soundIncluded !== false && !quote.soundFee;
    items.push({
      label: tr('MUSICAL PRODUCTION'),
      detail: unwrap(prodTier === 'pro' ? tr('( Pro Production )') : prodTier === 'custom' ? tr('( Custom )') : tr('( Standard )')),
      amount: included ? null : (quote.soundFee || 0) + (quote.lightsFee || 0),
    });
  }
  for (const m of quote.selectedMoments || []) {
    items.push({
      label: builtinText(m.name, lang).toUpperCase(),
      detail: [m.musicians ? lineupName(m.musicians, lang) : '', m.duration ? tr('{minutes} min', { minutes: m.duration }) : ''].filter(Boolean).join(' · ') || null,
      amount: m.included || m.price === 0 ? null : n(m.price),
    });
  }
  for (const c of quote.customItems || []) {
    const ci = c as { name?: string; description?: string; price?: number; amount?: number; quantity?: number };
    const price = n(ci.price ?? ci.amount) * (ci.quantity || 1);
    // 12-20 #123: the name as the line, its own description under it (as the PDF).
    const about = ci.description && ci.name && ci.description !== ci.name ? builtinText(ci.description, lang) : '';
    items.push({
      label: (builtinText(ci.name || ci.description, lang) || tr('EXTRA SERVICE')).toUpperCase(),
      detail: [ci.quantity && ci.quantity > 1 ? `× ${ci.quantity}` : '', about].filter(Boolean).join(' · ') || null,
      amount: price > 0 ? price : null,
    });
  }
  if (!quote.travelIncluded && (quote.travelFee || 0) > 0) {
    items.push({
      label: tr('TRAVEL & LOGISTICS'),
      detail: quote.travelDistanceKm
        ? tr('{distance} round trip', { distance: formatDistance(quote.travelDistanceKm * 2) })
        : tr('Transport & mileage'),
      amount: quote.travelFee || 0,
    });
  }
  if (quote.accommodationNeeded && (quote.accommodationFee || 0) > 0) {
    items.push({ label: tr('ACCOMMODATION'), detail: tr('Hotel & lodging'), amount: quote.accommodationFee || 0 });
  }
  if (quote.mealsIncluded === false && (quote.mealsFee || 0) > 0) {
    items.push({ label: tr('CATERING / MEALS'), detail: count ? tr('{count} persons', { count }) : null, amount: quote.mealsFee || 0 });
  }

  return items;
}

/**
 * What the client sees: the rows, totals and deposit of the PDF
 * (src/lib/services/quotePdf.ts), in `lang`. Nothing internal: no
 * musician names or fees, no internal notes.
 */
/** FNV-1a, 32 bits: a short key, not a secret. */
const contentHash = (text: string) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${h.toString(16).padStart(8, '0')}${text.length.toString(16)}`;
};

/**
 * What the client sees, in their language. `contentKey` (round 4): the same
 * quote in any language has the same key, so the server keeps the version
 * (and the client's "I accept") when only the language changed.
 */
const withoutConditionsKey = (keyed: ClientQuoteSnapshot): ClientQuoteSnapshot => {
  const rest = { ...keyed };
  delete rest.conditionsKey;
  return rest;
};

export function buildClientQuoteSnapshot(quote: Partial<Quote>, lang: Locale, defaults: SnapshotDefaults = {}): ClientQuoteSnapshot {
  const brand = quoteBrandOf(defaults);
  // The chosen option's size and sets are no new version either: the client chose them.
  // Nor is a package larger than the names: the key counts the names, as before that rule.
  const keyed = snapshotIn({ ...quote, acceptedOptionId: undefined, musicianCount: quote.musicians?.length ? undefined : quote.musicianCount }, 'en', { ...defaults, country: undefined }, true);
  return {
    ...snapshotIn(quote, lang, defaults),
    // The country only changes the tax wording ("Sales tax" in the US): kept
    // out of the key, so the new wording is not a new version for the client.
    // The dollar fallback for the tax wording (12-14) stays out of it too: the key reads the
    // tax terms as before, so a published dollar quote keeps its version (Codex on #582).
    contentKey: contentHash(JSON.stringify(keyed)),
    // 12-20 #127 (review L7): the conditions as the key reads them (outside
    // the key): the next publish tells whether they changed since this one.
    conditionsSig: typeof keyed.conditionsKey === 'string' ? keyed.conditionsKey : '',
    // and the key without them, as every summary before #127 had it.
    keyBase: contentHash(JSON.stringify(withoutConditionsKey(keyed))),
    // Round 6: the client it was built for, outside contentKey (a name fixed
    // is not a new version). Checked by the server, never stored.
    client: { name: String(quote.clientName || '').trim(), email: String(quote.clientEmail || '').trim() },
    // The band's logo and colour (quote + invoice redesign), outside contentKey
    // too: a new logo is not a new version of the quote.
    ...(brand ? { brand } : {}),
  };
}

function snapshotIn(quote: Partial<Quote>, lang: Locale, defaults: SnapshotDefaults, forKey = false): ClientQuoteSnapshot {
  const tr = (s: string, vars?: TranslateVars) => translate(lang, s, vars);
  const currency = (quote.currency || 'EUR').toUpperCase();
  const sym = currencySymbol(currency);
  const money = (v: number) => formatQuoteMoney(v, sym, intlLocale(lang));

  const count = quoteBandSize(quote, defaults.core_members_count);
  const { count: numSets, minutes: setDur } = quoteSets(quote);
  const mainFee = quote.baseFee && quote.baseFee > 0 ? quote.baseFee : quote.subtotal || 0;
  const items = clientQuoteItems(quote, lang, defaults);

  // Codex r7 #9: the rates as the quote keeps them (as the PDF prints them).
  const vatRate = roundPercent(quote.vatRate ?? defaults.default_vat_rate ?? DEFAULT_VAT_RATE, 3);
  const totals = totalsForQuote(
    {
      subtotal: quote.subtotal,
      lineItems: quote.lineItems,
      discountType: quote.discountType,
      discountValue: quote.discountValue,
      discountAmount: quote.discountAmount,
      vatRate,
      vatExempt: quote.vatExempt,
      reverseCharge: quote.reverseCharge,
    },
    { subtotal: mainFee },
  );
  const discountPct =
    quote.discountType === 'percentage'
      ? Math.min(100, Math.max(0, roundPercent(quote.discountValue || 0, 2)))
      : totals.subtotal > 0 && totals.discount > 0
        ? Math.round((totals.discount / totals.subtotal) * 100)
        : 0;
  const depositPct = quoteDepositPercent(quote, defaults.default_deposit_rate);
  const pay = depositPct > 0 ? clientDepositPay(quote, lang, defaults) : null;

  const conditions = forKey ? [] : quoteConditionRows(quote, lang, money);
  const condKey = forKey ? conditionsKey(quote) : null;
  const customCancel = quote.cancellationPolicy === 'custom' ? (quote.cancellationTerms || '').trim().slice(0, 600) : null;
  const depositDue = /^\d{4}-\d{2}-\d{2}$/.test(quote.depositDueDate || '') ? { dueDate: quote.depositDueDate } : {};
  const setsText = (sets: number, minutes: number) =>
    sets > 0 && minutes > 0
      ? unwrap(
          sets === 1
            ? tr('(Includes 1 set of {minutes} minutes or equivalent)', { minutes })
            : tr('(Includes {count} sets of {minutes} minutes or equivalent)', { count: sets, minutes }),
        )
      : null;
  /**
   * 245 (point 8, "choice = acceptance"): an option as the quote it becomes
   * once the client accepts it. The server makes the quote's subtotal the
   * option's all-in fee by moving the lineup fee by the difference (the
   * extras stay), so the rows here do the same: the main band row moves,
   * the other rows stay. Totals with the app's math from that subtotal.
   */
  const choiceOf = (o: NonNullable<Partial<Quote>['quoteOptions']>[number]): ClientQuoteChoice => {
    const gross = Math.round(n(o.grossFee) * 100) / 100;
    // Codex r4 #4: the rates as the quote will keep them (2 decimals, tax 3).
    const pct = Math.min(100, Math.max(0, roundPercent(n(o.discountPercent), 2)));
    const optVat = roundPercent(n(o.vatRate), 3);
    const t = calculateTotalsFromSubtotal(gross, { discountType: pct > 0 ? 'percentage' : 'none', discountValue: pct, vatRate: optVat });
    const optLineup = lineupName(quoteBandSize(quote, defaults.core_members_count, o), lang);
    const optSets = quoteSets(quote, o);
    const mainShift = Math.round((mainFee + gross - totals.subtotal) * 100) / 100;
    const rows: ClientQuoteItem[] =
      mainShift >= 0 && items.length > 0
        ? clientQuoteItems(quote, lang, defaults, o).map((it, i) => (i === 0 ? { ...it, amount: mainShift } : it))
        : [{ label: tr('MAIN BAND'), detail: optLineup, amount: gross }];
    const optDepositPct = roundPercent(typeof o.depositPercentage === 'number' && Number.isFinite(o.depositPercentage) ? o.depositPercentage : depositPct, 2);
    return {
      items: rows,
      subtotal: t.subtotal,
      discount: t.discount,
      discountNote: t.discount > 0 ? tr('Package Discount Applied ({amount})', { amount: `${pct}%` }) : null,
      net: t.net,
      vatLabel: quoteTaxLabel(lang, { vatExempt: quote.vatExempt, reverseCharge: quote.reverseCharge, vatRate: optVat, currency: forKey ? null : quote.currency }, defaults.country),
      vat: t.vat,
      total: t.total,
      totalLabel: money(t.total),
      deposit: optDepositPct > 0 ? { percent: optDepositPct, amount: calculateDepositAmount(t.total, optDepositPct), ...depositDue } : null,
      lineup: optLineup,
      sets: setsText(optSets.count, optSets.minutes),
    };
  };
  // Codex loop r3 #2: each option with its rates as kept and its amounts from them (as the PDF and the stored quote).
  const offered = (quote.includeProposalSummary ? (quote.quoteOptions || []).map(normalizedQuoteOption) : [])
    // Every option of the package, as on the PDF (Codex rev 2 #7): one with no
    // price is not dropped here (the rest would read as the base quote); a
    // proposal with one is not sent at all (unpricedProposalOption), and the
    // server refuses accepting it (264).
    .filter((o) => o && Number.isFinite(Number(o.totalWithVat)))
    .slice(0, 6);
  // Choosable only when every option has its own id (two with one id would be one choice).
  const ids = offered.map((o) => String(o.id || '').trim());
  const choosable = ids.every((x) => x.length > 0 && x.length <= 80) && new Set(ids).size === ids.length;
  const options: ClientQuoteOption[] = offered.map((o, i) => ({
    label: builtinText(o.name || o.label, lang) || o.lineupLabel || '',
    detail: o.lineupLabel || null,
    total: n(o.totalWithVat),
    // Codex loop r3 #1: the option's money terms are in the content key, so a
    // changed deposit, tax or discount is a new version even at the same total
    // (the client's open page is then behind). The same with or without the
    // choices below.
    ...(forKey
      ? {
          terms: (({ subtotal, discount, net, vat, total, deposit }) => [subtotal, discount, net, vat, total, deposit?.percent ?? 0, deposit?.amount ?? 0])(
            choiceOf(o),
          ).concat(roundPercent(n(o.vatRate), 3), roundPercent(n(o.discountPercent), 2)),
        }
      : {}),
    // Outside the content key: the choices follow from the options above,
    // so a quote published before 245 keeps its version.
    ...(choosable && !forKey
      ? {
          id: ids[i],
          choice: choiceOf(o),
          // 261 (audit 12-17 02 #3): the stored numbers this choice was made from.
          src: {
            grossFee: Math.round(n(o.grossFee) * 100) / 100,
            discountPercent: n(o.discountPercent),
            vatRate: n(o.vatRate),
            ...(typeof o.depositPercentage === 'number' && Number.isFinite(o.depositPercentage) ? { depositPercentage: o.depositPercentage } : {}),
          },
        }
      : {}),
  }));

  return {
    v: 1,
    ref: quote.quoteNumber || '',
    // The key reads the title and the kind as before 2.0, so a page already out keeps its version.
    title: (forKey ? quote.eventName || quote.eventTitle || tr(getEventTypeLabel(quote.eventType)) : quoteOccasion(quote, lang).text).slice(0, 160),
    eventType: quote.eventType ? tr(getEventTypeLabel(quote.eventType)) : forKey ? tr('Other') : null,
    date: quote.eventDate || null,
    start: quote.eventTimeStart ? quote.eventTimeStart.slice(0, 5) : null,
    end: quote.eventTimeEnd ? quote.eventTimeEnd.slice(0, 5) : null,
    // No venue yet (empty, or "TBD" as older quotes saved it): "TBD" in the client's language.
    venue: isTbdVenue(quote.venueName) ? (clean(quote.venueCity, 120) ? null : tr('TBD', { context: 'doc' })) : clean(quote.venueName, 160),
    city: clean(quote.venueCity, 120),
    guests: quote.guestCount || null,
    lineup: count ? lineupName(count, lang) : null,
    sets: setsText(numSets, setDur),
    items,
    currency,
    subtotal: totals.subtotal,
    discount: totals.discount,
    discountNote:
      totals.discount > 0
        ? tr('Package Discount Applied ({amount})', { amount: discountPct > 0 ? `${discountPct}%` : money(totals.discount) })
        : null,
    net: totals.net,
    vatLabel: quoteTaxLabel(lang, { vatExempt: quote.vatExempt, reverseCharge: quote.reverseCharge, vatRate, currency: forKey ? null : quote.currency }, defaults.country),
    vat: totals.vat,
    vatRate: quote.vatExempt || quote.reverseCharge ? 0 : vatRate,
    total: totals.total,
    totalLabel: money(totals.total),
    deposit: depositPct > 0 ? { percent: depositPct, amount: calculateDepositAmount(totals.total, depositPct), ...depositDue } : null,
    // 12-20 #154/#307 (review M2): no bank details nor payment link: a `pay`
    // that says the band sends them. Like `pay`, the page gets it only once
    // accepted on a gig still on (a cancelled date says nothing). Outside the key.
    ...(pay ? { pay } : !forKey && depositPct > 0 ? { pay: { bank: null, stripeUrl: null, reference: '', later: true } } : {}),
    validUntil: quote.validUntil || null,
    notes: clean(quote.clientNotes, 1500),
    // 12-20 #127 (review L8): the band's own cancellation text is under the
    // booking conditions: not again under the terms. The key reads them as before.
    terms: clean(quote.specialTerms || (!forKey && conditions.some((r) => r.value === customCancel) ? null : quote.cancellationTerms), 2000),
    ...(options.length > 1 ? { options } : {}),
    // 12-20 #127: cancellation, how to pay and the hotel, as the PDF prints
    // them. In the key only when they differ from what every quote had
    // before (conditionsKey): a quote published before keeps its version.
    ...(forKey ? (condKey ? { conditionsKey: condKey } : {}) : conditions.length ? { conditions } : {}),
    // 12-20 #154/#307: whether this page will show how to pay the deposit
    // once accepted (`pay` itself is sent only then). Outside the key.
    ...(!forKey && depositPct > 0 ? { payOnPage: !!pay } : {}),
  };
}

// ------------------------------------------------------------------ message

/** The text that goes with the link (WhatsApp, SMS, copy), in the client's language. */
export function clientLinkMessage(
  quote: Partial<Quote>,
  opts: { bandName: string; url: string; lang: Locale; kind: QuoteMessageKind; total: string; signer?: string | null; change?: ChangeMessage; now?: AcceptedNow },
): string {
  const tr = (s: string, vars?: TranslateVars) => translate(opts.lang, s, vars);
  const event = quoteOccasion(quote, opts.lang);
  const date = quote.eventDate
    ? parseLocalDate(quote.eventDate).toLocaleDateString(intlLocale(opts.lang), { day: 'numeric', month: 'long', year: 'numeric' })
    : null;
  const what = event.isDate ? event.text : date ? `"${event.text}" · ${date}` : `"${event.text}"`;
  const first = (quote.clientName || '').trim().split(/\s+/)[0];
  const c = opts.change;
  // Accepted already: never offered to be accepted again.
  const now = c ? undefined : opts.now;
  const lead =
    c
      ? [
          c.samePrice
            ? tr('{band} asks to change the quote you accepted for {event}. The total stays {total}.', { band: opts.bandName, event: what, total: opts.total })
            : tr('{band} asks to change the quote you accepted for {event}. With the change the total is {total}.', { band: opts.bandName, event: what, total: opts.total }),
          c.day ? tr('The new date would be {date}.', { date: c.day }) : null,
          c.paid && c.left ? tr('You already paid {paid}. With the change, {left} is left to pay.', { paid: c.paid, left: c.left }) : c.paid ? tr('You already paid {paid}. With the change, nothing is left to pay.', { paid: c.paid }) : null,
        ].filter(Boolean).join(' ')
      : now
      ? [
          tr('Here is the quote you accepted for {event}: {total}.', { event: what, total: opts.total }),
          now.full
            ? tr('It’s paid in full. Thank you!')
            : [
                now.paid ? tr('You already paid {paid}.', { paid: now.paid }) : null,
                now.left ? (now.leftBy ? tr('The balance is {amount}, due by {date}.', { amount: now.left, date: now.leftBy }) : tr('The balance is {amount}.', { amount: now.left })) : null,
                now.deposit ? (now.depositBy ? tr('The deposit that confirms the date is {amount}, due by {date}.', { amount: now.deposit, date: now.depositBy }) : tr('The deposit that confirms the date is {amount}.', { amount: now.deposit })) : null,
              ].filter(Boolean).join(' '),
        ].filter(Boolean).join(' ')
      : opts.kind === 'reminder'
      ? tr('Just a reminder: your quote from {band} for {event} is waiting for your answer.', { band: opts.bandName, event: what })
      : opts.kind === 'updated'
        ? tr('{band} updated your quote for {event}. New total: {total}.', { band: opts.bandName, event: what, total: opts.total })
        : tr('{band} sent you a quote for {event}: {total}.', { band: opts.bandName, event: what, total: opts.total });
  return [
    first ? tr('Hi {name},', { name: first }) : tr('Hi there,'),
    '',
    lead,
    c ? tr('Until you say yes, the quote stays as you accepted it. Say yes or no here:') : now ? tr('You can see it here:') : tr('Open it here to accept it, decline it or ask a question:'),
    opts.url,
    '',
    tr('Best regards,'),
    opts.signer || opts.bandName,
  ].join('\n');
}

/** B10: tells the client there is an answer on their page, in their language. */
export function replyNoticeMessage(quote: Partial<Quote>, opts: { bandName?: string | null; url: string; lang: Locale; to?: string | null }): string {
  const tr = (s: string, vars?: TranslateVars) => translate(opts.lang, s, vars);
  const event = quoteOccasion(quote, opts.lang).text;
  const first = (opts.to || '').trim().split(/\s+/)[0];
  return [
    first ? tr('Hi {name},', { name: first }) : tr('Hi there,'),
    '',
    tr('We answered your message about {event}. You can read it and write back here:', { event }),
    opts.url,
    ...(opts.bandName ? ['', tr('Best regards,'), opts.bandName] : []),
  ].join('\n');
}

// ------------------------------------------------------------------ RPCs

/**
 * 183: the link was replaced (the client changed, or "New link") after the
 * caller read its token, so the publish wrote nothing.
 */
export const isLinkChangedError = (e: unknown): boolean =>
  /BW_LINK_CHANGED/.test(String((e as { message?: string } | null)?.message ?? ''));

/** 183: another version was published after this one went out, so the send was not recorded. */
export const isVersionChangedError = (e: unknown): boolean =>
  /BW_VERSION_CHANGED/.test(String((e as { message?: string } | null)?.message ?? ''));

/**
 * 12-20 #127 (review L7): the booking conditions are in the key only when
 * they changed since the summary the client has. A summary published before
 * #127 (its key had no conditions) keeps its version when nothing else
 * changed and its conditions are the same as when it was last published.
 * A summary that never said them (no signature, published before #127)
 * keeps its key: its stored snapshot has no conditions rows (they are new in
 * #127), so its conditions can't be rebuilt to compare. quotes.updated_at is
 * no help either: a trigger bumps it on every send and outcome (002, 242), so
 * "not edited since" never holds after a send. The accepted window: a
 * condition changed between that old publish and the next one is not a new
 * version for the client until the link's first republish, which stores the
 * signature (from then on the comparison above is exact).
 */
export async function keyAgainstPublished(quoteId: string, snapshot: ClientQuoteSnapshot): Promise<ClientQuoteSnapshot> {
  const legacy = snapshot.keyBase;
  if (!legacy || legacy === snapshot.contentKey) return snapshot;
  const { data, error } = await supabase
    .from('quote_links')
    .select('key:snapshot->>contentKey, sig:snapshot->>conditionsSig')
    .eq('quote_id', quoteId)
    .maybeSingle();
  if (error || !data) return snapshot;
  const prev = data as { key?: string | null; sig?: string | null };
  if (prev.key !== legacy) return snapshot;
  if (prev.sig != null) return prev.sig === (snapshot.conditionsSig ?? '') ? { ...snapshot, contentKey: legacy } : snapshot;
  return { ...snapshot, contentKey: legacy };
}

/** A database before 183 has not the new optional parameter: call again without it. */
const missingParam = (error: unknown) => (error as { code?: string } | null)?.code === 'PGRST202';

/**
 * Publish what the client sees. `token`: the link the caller read; when it
 * has been replaced since, nothing is written and the error says so
 * (isLinkChangedError), so a publish started for the old client never lands
 * on the new client's link. Without a token (no link yet) as before.
 */
export async function publishQuoteLink(
  quoteId: string,
  snapshot: ClientQuoteSnapshot,
  lang: Locale,
  pdfUrl?: string | null,
  token?: string | null,
  /** Round 4: the version the screen shows; another one published since: refused (isVersionChangedError). */
  version?: number | null,
): Promise<Result<{ token: string; status: QuoteLinkStatus; version: number; revoked: boolean }>> {
  const args = { p_quote_id: quoteId, p_snapshot: await keyAgainstPublished(quoteId, snapshot), p_lang: lang, p_pdf_url: pdfUrl || null };
  const extra = { ...(token ? { p_token: token } : {}), ...(typeof version === 'number' ? { p_version: version } : {}) };
  let { data, error } = await supabase.rpc('bw_quote_link_publish', { ...args, ...extra });
  // A database before 183 has no p_token / p_version: publish as before.
  if (error && Object.keys(extra).length && missingParam(error)) {
    ({ data, error } = await supabase.rpc('bw_quote_link_publish', args));
  }
  if (error) return { data: null, error: asError(error) };
  const row = (Array.isArray(data) ? data[0] : data) as { token: string; status: QuoteLinkStatus; version: number; revoked: boolean } | null;
  return row?.token ? quoteChanged({ data: row, error: null }) : { data: null, error: new Error('No link') };
}

/**
 * Record a send. `sent`: the link (token) and the version that went out
 * (183): when the link was replaced since, or another version published,
 * nothing is recorded and the error says so (isLinkChangedError,
 * isVersionChangedError).
 */
export async function markQuoteLinkSent(
  quoteId: string,
  kind: 'sent' | 'reminded',
  channel: QuoteChannel,
  sent?: { token?: string | null; version?: number | null },
): Promise<Result<QuoteLinkStatus>> {
  const args = { p_quote_id: quoteId, p_kind: kind, p_channel: channel };
  const extra = {
    ...(sent?.token ? { p_token: sent.token } : {}),
    ...(typeof sent?.version === 'number' ? { p_version: sent.version } : {}),
  };
  let { data, error } = await supabase.rpc('bw_quote_link_mark_sent', { ...args, ...extra });
  if (error && Object.keys(extra).length && missingParam(error)) ({ data, error } = await supabase.rpc('bw_quote_link_mark_sent', args));
  return error ? { data: null, error: asError(error) } : quoteChanged({ data: data as QuoteLinkStatus, error: null });
}

/**
 * 12-20 #139 (migration 295): the email of a send recorded first did not go
 * out: that send is taken back (its line in the history; a first send also
 * puts the quote and its link back to draft, so it reads Draft again). Only
 * the caller's own email send of `version`, still the link's last event;
 * false otherwise (or on a database before 295: the send stays recorded).
 */
export async function undoQuoteLinkEmailSend(quoteId: string, version: number): Promise<Result<boolean>> {
  const { data, error } = await supabase.rpc('bw_quote_link_send_failed', { p_quote_id: quoteId, p_version: version });
  return error ? { data: null, error: asError(error) } : quoteChanged({ data: data === true, error: null });
}

/**
 * The band's reply, on the link of the conversation it was written in
 * (`token`, 183): when that link was replaced since (the quote went to
 * another client) nothing is written and the error says so (isLinkChangedError).
 */
export async function replyToQuoteClient(quoteId: string, body: string, token?: string | null): Promise<Result<string>> {
  const args = { p_quote_id: quoteId, p_body: body };
  let { data, error } = await supabase.rpc('bw_quote_reply', token ? { ...args, p_token: token } : args);
  if (error && token && missingParam(error)) ({ data, error } = await supabase.rpc('bw_quote_reply', args));
  return error ? { data: null, error: asError(error) } : quoteChanged({ data: String(data), error: null });
}

export async function rotateQuoteLink(quoteId: string): Promise<Result<string>> {
  const { data, error } = await supabase.rpc('bw_quote_link_rotate', { p_quote_id: quoteId });
  return error ? { data: null, error: asError(error) } : quoteChanged({ data: String(data), error: null });
}

export async function revokeQuoteLink(quoteId: string): Promise<Result<boolean>> {
  const { data, error } = await supabase.rpc('bw_quote_link_revoke', { p_quote_id: quoteId });
  return error ? { data: null, error: asError(error) } : quoteChanged({ data: Boolean(data), error: null });
}

const LINK_COLUMNS =
  'id, quote_id, token, lang, status, version, version_at, pdf_url, pdf_version, sent_at, first_viewed_at, responded_at, accepted_name, accepted_version, decline_reason, revoked_at, snapshot, accepted_snapshot';
// 168: read separately, so the quote detail keeps working before 168 is applied.
const BALANCE_COLUMNS = 'balance, balance_version, balance_at, balance_sent_at, balance_paid_at';
// 183: who the link was published for (the conversation's client), and the deposit received.
const RECIPIENT_COLUMNS = 'recipient_name, recipient_email, deposit_received_amount';
// 185: what the client was sent, read with a fallback before 185 is applied.
const SENT_COLUMNS = 'balance_sent';
// 352: the change the client is asked about.
const CHANGE_COLUMNS = 'change';

export interface QuoteContact {
  client_name: string | null;
  client_email: string | null;
  client_phone: string | null;
  /** Round 4: the price saved now (a sheet opened on an older copy publishes nothing). */
  total?: number | string | null;
  currency?: string | null;
}

/** 183: who the quote is for, as saved now (the share sheet never sends from an older copy). */
export async function getQuoteContact(quoteId: string): Promise<Result<QuoteContact | null>> {
  const { data, error } = await supabase
    .from('quotes')
    .select('client_name, client_email, client_phone, total, currency')
    .eq('id', quoteId)
    .maybeSingle();
  return error ? { data: null, error: asError(error) } : { data: (data as QuoteContact | null) ?? null, error: null };
}

const contactKey = (name?: string | null, email?: string | null, phone?: string | null) =>
  [
    (name || '').trim().replace(/\s+/g, ' ').toLowerCase(),
    (email || '').trim().toLowerCase(),
    (phone || '').replace(/[^0-9+]/g, ''),
  ].join('|');

/**
 * 183: the quote a screen holds is for the client saved now. The wizard
 * saves an empty name as "Client": "Client", in any case and on either
 * side, is no name (round 10: as the server's check in 183).
 */
const noPlaceholderName = (name?: string | null) =>
  (name || '').trim().replace(/\s+/g, ' ').toLowerCase() === 'client' ? '' : name;
export const sameQuoteContact = (saved: QuoteContact, quote: Partial<Pick<Quote, 'clientName' | 'clientEmail' | 'clientPhone'>>) =>
  contactKey(noPlaceholderName(saved.client_name), saved.client_email, saved.client_phone) ===
  contactKey(noPlaceholderName(quote.clientName), quote.clientEmail, quote.clientPhone);

/**
 * Round 4: and its price as saved now (total and currency, when both sides
 * have them): another admin's edit since this copy was made is never
 * published from it.
 */
export const sameQuoteTerms = (
  saved: QuoteContact,
  quote: Partial<Pick<Quote, 'clientName' | 'clientEmail' | 'clientPhone' | 'total' | 'currency'>>,
) => {
  if (!sameQuoteContact(saved, quote)) return false;
  const cents = (v: unknown) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Math.round(Number(v) * 100));
  const [a, b] = [cents(saved.total), cents(quote.total)];
  if (a !== null && b !== null && a !== b) return false;
  const [x, y] = [(saved.currency || '').trim().toUpperCase(), (quote.currency || '').trim().toUpperCase()];
  return !x || !y || x === y;
};

/** The link (if any) and the timeline of a quote. Admins only (RLS). */
export async function getQuoteLinkState(quoteId: string): Promise<Result<{ link: QuoteLinkRow | null; activity: QuoteActivity[] }>> {
  const activityOf = (columns: string) =>
    supabase.from('quote_activity').select(columns).eq('quote_id', quoteId).order('created_at', { ascending: true });
  const linkOf = (columns: string) => supabase.from('quote_links').select(columns).eq('quote_id', quoteId).maybeSingle();
  const [first, firstActivity] = await Promise.all([
    linkOf(`${LINK_COLUMNS}, ${BALANCE_COLUMNS}, ${SENT_COLUMNS}, ${RECIPIENT_COLUMNS}, ${CHANGE_COLUMNS}`),
    activityOf('id, kind, body, channel, version, created_at, link_id, actor_id'),
  ]);
  // Before 183 the timeline has no link_id: read it without.
  const activity = firstActivity.error && /link_id/.test(firstActivity.error.message || '')
    ? await activityOf('id, kind, body, channel, version, created_at, actor_id')
    : firstActivity;
  // Before 183 / 185 / 168 the newer columns don't exist: drop the missing ones and read again.
  let link = first;
  let optional = { recipient: true, sent: true, balance: true, change: true };
  for (let i = 0; i < 4 && link.error; i++) {
    const message = link.error.message || '';
    if (optional.change && /\bchange\b/.test(message)) optional = { ...optional, change: false };
    else if (optional.recipient && /recipient_/.test(message)) optional = { ...optional, recipient: false };
    else if (optional.sent && /balance_sent/.test(message)) optional = { ...optional, sent: false };
    else if (optional.balance && /balance/.test(message)) optional = { ...optional, sent: false, balance: false };
    else break;
    link = await linkOf([
      LINK_COLUMNS,
      optional.balance ? BALANCE_COLUMNS : '',
      optional.sent ? SENT_COLUMNS : '',
      optional.recipient ? RECIPIENT_COLUMNS : '',
      optional.change ? CHANGE_COLUMNS : '',
    ].filter(Boolean).join(', '));
  }
  if (link.error) return { data: null, error: asError(link.error) };
  if (activity.error) return { data: null, error: asError(activity.error) };
  const row = link.data as QuoteLinkRow | null;
  return {
    data: {
      link: row ? { ...row, lang: isLocale(row.lang) ? row.lang : 'en' } : null,
      activity: (activity.data || []) as unknown as QuoteActivity[],
    },
    error: null,
  };
}

/**
 * Case 145 (review L7): what the open quote needs to know about the client's
 * answer, and nothing more: the link's answer columns and the latest answer
 * row of the timeline (not the whole timeline, every 30 s). `byBand`: the row
 * was written by someone signed in (the band marked it), not by the client's page.
 */
export interface QuoteAnswerState {
  link: Pick<QuoteLinkRow, 'status' | 'responded_at' | 'accepted_name'> | null;
  latest: { id: string; kind: 'accepted' | 'declined'; created_at: string; byBand: boolean } | null;
}
export async function getQuoteAnswerState(quoteId: string): Promise<Result<QuoteAnswerState>> {
  const [link, latest] = await Promise.all([
    supabase.from('quote_links').select('status, responded_at, accepted_name').eq('quote_id', quoteId).maybeSingle(),
    supabase
      .from('quote_activity')
      .select('id, kind, created_at, actor_id')
      .eq('quote_id', quoteId)
      .in('kind', ['accepted', 'declined'])
      .order('created_at', { ascending: false })
      .limit(1),
  ]);
  if (link.error) return { data: null, error: asError(link.error) };
  if (latest.error) return { data: null, error: asError(latest.error) };
  const row = ((latest.data || []) as unknown as { id: string; kind: 'accepted' | 'declined'; created_at: string; actor_id?: string | null }[])[0];
  return {
    data: {
      link: (link.data as QuoteAnswerState['link']) ?? null,
      latest: row ? { id: row.id, kind: row.kind, created_at: row.created_at, byBand: !!row.actor_id } : null,
    },
    error: null,
  };
}

/**
 * Email the client through send-email (server: recipient, link, language
 * and PDF come from the quote). `code` is 'email_not_configured' when the
 * server can't send mail, 'no_email' when the quote has no address.
 */
export async function sendQuoteEmail(
  quoteId: string,
  kind: QuoteMessageKind | 'reply',
  /** Round 4: the link the email is for; replaced since (another client): nothing is sent (code link_changed). */
  linkId?: string | null,
): Promise<{ ok: boolean; code?: string; error?: Error; retryAfter?: number }> {
  const link = linkId ? { linkId } : {};
  const { data, error } = await supabase.functions.invoke('send-email', {
    body: kind === 'reply' ? { type: 'quote_reply', data: { quoteId, ...link } } : { type: 'quote_link', data: { quoteId, kind, ...link } },
  });
  if (error) {
    let code: string | undefined;
    let retryAfter: number | undefined;
    try {
      const ctx = (error as { context?: Response }).context;
      const body = ctx && typeof ctx.json === 'function' ? await ctx.clone().json() : null;
      code = body?.code;
      // Point 10: how long until the email may go (send-email's too_soon).
      const wait = Number(body?.retry_after);
      if (Number.isFinite(wait) && wait > 0) retryAfter = Math.ceil(wait);
    } catch {
      /* no body */
    }
    return { ok: false, code, error: asError(error), ...(retryAfter ? { retryAfter } : {}) };
  }
  return { ok: (data as { success?: boolean })?.success !== false };
}

/**
 * Point 10: how long (ms) until the client's link may get another email,
 * by send-email's own rule (quoteEmailWaitMs): read right before a send is
 * recorded, so a send that would be refused is not recorded, and the sheet
 * says "in N s" instead. 0 when it can go, or when it can't be read (the
 * server still decides, and says how long).
 */
export async function getQuoteEmailWait(quoteId: string, linkId?: string | null, now = Date.now()): Promise<number> {
  try {
    const q = supabase.from('quote_links').select('last_emailed_at, version_at').eq('quote_id', quoteId);
    const { data, error } = await (linkId ? q.eq('id', linkId) : q).maybeSingle();
    if (error || !data) return 0;
    const row = data as { last_emailed_at?: string | null; version_at?: string | null };
    const wait = quoteEmailWaitMs({ lastEmailedAt: row.last_emailed_at, versionAt: row.version_at }, now);
    // Longer than the rule itself: this phone's clock is behind the server's. The server decides then.
    return wait > QUOTE_EMAIL_INTERVAL_MS ? 0 : wait;
  } catch {
    return 0;
  }
}

/** When the link's last email went, as the server has it (null: none). Throws when it can't be read. */
export async function lastQuoteEmailAt(quoteId: string): Promise<string | null> {
  const { data, error } = await supabase.from('quote_links').select('last_emailed_at').eq('quote_id', quoteId).maybeSingle();
  if (error) throw error;
  return (data as { last_emailed_at?: string | null } | null)?.last_emailed_at ?? null;
}

// ------------------------------------------------------------------ balance (168)

/** Publish (or change) the balance on the client's page. */
/**
 * The admin's preview of a balance (185): kept as a draft, never on the
 * client's page. Returns the key the preview page opens it with; null on a
 * database before 185 (the preview then shows what the client has).
 */
export async function previewQuoteBalance(quoteId: string, balance: ClientBalance): Promise<Result<string | null>> {
  const { data, error } = await supabase.rpc('bw_quote_balance_preview', { p_quote_id: quoteId, p_balance: balance });
  if (error && (error.code === 'PGRST202' || error.code === '42883' || /could not find the function/i.test(error.message || ''))) {
    return { data: null, error: null };
  }
  if (error) return { data: null, error: asError(error) };
  return { data: typeof data === 'string' && /^[0-9a-f]{64}$/.test(data) ? data : null, error: null };
}

/**
 * 211 (plan F5): the number of this quote's balance request in the band's
 * invoice series, given by the server once (the same one on every call).
 * Admins only. `invoice`: the block the balance will carry (who pays); a
 * balance the client already has gets its number in place, without a new
 * balance version. `issuedOn`: the admin's local day. Numbers follow the
 * calendar, so a day before the band's last invoice (another admin in
 * another time zone) is refused: the server then picks the day.
 * Null on a database before 211: the balance goes out without a number, as
 * before.
 */
export async function assignQuoteInvoice(
  quoteId: string,
  issuedOn?: string | null,
  invoice?: ClientInvoice | null,
): Promise<Result<AssignedInvoice | null>> {
  const call = (day: string | null) =>
    supabase.rpc('bw_quote_invoice_assign', { p_quote_id: quoteId, p_issued_on: day, p_invoice: invoice && Object.keys(invoice).length ? invoice : null });
  let { data, error } = await call(issuedOn ?? null);
  if (error && issuedOn && /BW_INVOICE_DATE_ORDER/.test(`${error.message || ''} ${(error as { hint?: string }).hint || ''}`)) {
    ({ data, error } = await call(null));
  }
  if (error && (error.code === 'PGRST202' || error.code === '42883' || /could not find the function/i.test(error.message || ''))) {
    return { data: null, error: null };
  }
  if (error) return { data: null, error: asError(error) };
  const row = data as { year?: unknown; seq?: unknown; issued_on?: unknown } | null;
  const year = Number(row?.year);
  const seq = Number(row?.seq);
  const day = typeof row?.issued_on === 'string' ? row.issued_on.slice(0, 10) : '';
  return Number.isInteger(year) && Number.isInteger(seq) && seq > 0 && /^\d{4}-\d{2}-\d{2}$/.test(day)
    ? { data: { year, seq, issuedOn: day }, error: null }
    : { data: null, error: new Error('No invoice number') };
}

/**
 * Codex r7 #3 #5 (264): what the sheet read of the link. Given, the server
 * publishes only while the link is still that (no acceptance, no other
 * balance, no "paid" since): otherwise BW_QUOTE_CHANGED, nothing written.
 */
export interface BalanceExpect {
  version: number;
  accepted_version: number | null;
  status: string;
  token: string;
  balance_version: number;
  paid: boolean;
  /** Codex r9 #1: the total the sheet asks from: the agreed quote's, or the gig's fee (only when picked). */
  basis?: 'quote' | 'gig';
}

export const balanceExpectOf = (link: QuoteLinkRow): BalanceExpect => ({
  version: link.version,
  accepted_version: link.accepted_version ?? null,
  status: link.status,
  token: link.token,
  balance_version: link.balance_version ?? 0,
  paid: !!link.balance_paid_at,
});

/** Codex r7 #3 #5: the link moved on since the sheet read it (264's BW_QUOTE_CHANGED). */
export const isQuoteChangedError = (e: unknown): boolean =>
  /BW_QUOTE_CHANGED/.test(String((e as { message?: string } | null)?.message ?? e ?? ''));

/** Codex r8 #3: the send the checked publish records in its own transaction (185's mark sent). */
export interface BalanceSend {
  kind: 'sent' | 'reminded';
  channel: QuoteChannel;
  /** true: recorded ahead of a delivery the app confirms after (email, copy); null: recorded as sent. */
  pending?: boolean | null;
}

export async function publishQuoteBalance(
  quoteId: string,
  balance: ClientBalance,
  expect?: BalanceExpect,
  send?: BalanceSend,
): Promise<Result<{ token: string; balance_version: number; changed: boolean; recorded?: boolean; pending?: boolean; kind?: string | null }>> {
  const args = { p_quote_id: quoteId, p_balance: balance };
  let checked = !!expect;
  let { data, error } = expect
    ? await supabase.rpc('bw_quote_balance_publish_checked', {
        ...args,
        p_expect: expect,
        ...(send ? { p_send: { kind: send.kind, channel: send.channel, pending: send.pending ?? null } } : {}),
      })
    : await supabase.rpc('bw_quote_balance_publish', args);
  // A database before 264: 185's publish, as before (the caller records the send).
  if (error && expect && missingParam(error)) {
    checked = false;
    ({ data, error } = await supabase.rpc('bw_quote_balance_publish', args));
  }
  if (error) return { data: null, error: asError(error) };
  const row = data as { token?: string; balance_version?: number; changed?: boolean; kind?: string | null; pending?: boolean } | null;
  if (!row?.token) return { data: null, error: new Error('No link') };
  const recorded = checked && !!send && row.kind != null;
  if (recorded) quoteChanged(null);
  return {
    data: {
      token: row.token,
      balance_version: Number(row.balance_version) || 1,
      changed: !!row.changed,
      ...(recorded ? { recorded: true, pending: row.pending === true, kind: row.kind ?? null } : {}),
    },
    error: null,
  };
}

/**
 * #293 round 3 (185): another admin published a different balance between
 * this send and its record, so the server recorded nothing.
 */
export const isBalanceChangedError = (e: unknown): boolean =>
  /BW_BALANCE_CHANGED/.test(String((e as { message?: string } | null)?.message ?? e ?? ''));

/**
 * Records a balance send. `balanceVersion`: the balance_version the caller
 * published and sent (185): a balance replaced meanwhile is refused
 * (isBalanceChangedError) instead of being recorded as sent. A database
 * before 185 doesn't know the parameter: recorded without it, as before.
 */
export async function markQuoteBalanceSent(
  quoteId: string,
  kind: 'sent' | 'reminded',
  channel: QuoteChannel,
  balanceVersion?: number | null,
  /**
   * #293 round 6 (185): true records an email's send before it goes out (the
   * page shows this balance at once), false confirms it after. A database
   * without it: true records the send as before (still ahead of the email)
   * and `pending` comes back false, so the caller confirms nothing.
   */
  pending?: boolean,
): Promise<Result<string> & { pending?: boolean }> {
  const args = { p_quote_id: quoteId, p_kind: kind, p_channel: channel };
  const missing = (e: { code?: string; message?: string } | null) =>
    !!e && (e.code === 'PGRST202' || /could not find the function/i.test(e.message || ''));
  const withVersion = balanceVersion != null ? { ...args, p_balance_version: balanceVersion } : args;
  let usedPending = pending != null && balanceVersion != null;
  let { data, error } = await supabase.rpc(
    'bw_quote_balance_mark_sent',
    usedPending ? { ...withVersion, p_pending: pending } : withVersion,
  );
  if (error && usedPending && missing(error)) {
    usedPending = false;
    if (pending === false) return { data: null, error: null, pending: false };
    ({ data, error } = await supabase.rpc('bw_quote_balance_mark_sent', withVersion));
  }
  if (error && balanceVersion != null && missing(error)) {
    ({ data, error } = await supabase.rpc('bw_quote_balance_mark_sent', args));
  }
  return error
    ? { data: null, error: asError(error) }
    : quoteChanged({ data: data == null ? null : String(data), error: null, ...(pending != null ? { pending: usedPending && pending === true } : {}) });
}

/**
 * #293 round 6 (185): the email of a send recorded first did not go out
 * (the server said so): the client's page shows again what it showed
 * before. Only that send (its version, still pending); false otherwise.
 */
export async function undoQuoteBalanceSend(quoteId: string, balanceVersion: number): Promise<Result<boolean>> {
  const { data, error } = await supabase.rpc('bw_quote_balance_send_failed', { p_quote_id: quoteId, p_balance_version: balanceVersion });
  return error ? { data: null, error: asError(error) } : quoteChanged({ data: data === true, error: null });
}

/**
 * 12-20 #139: send-email's codes for a quote link that mean the email did
 * not go out (refused before Resend, or Resend's own refusal). Any other
 * failure (no code: a timeout, the connection lost, a 5xx) may have sent it.
 * link_changed and too_soon are handled on their own.
 */
export const QUOTE_EMAIL_NOT_SENT = new Set([
  'email_refused', 'email_not_configured', 'no_client_email', 'not_published', 'pdf_unavailable',
  // Review 2, L-c: refused before the email slot was taken (not an admin, no link, link off, an error before sending).
  'not_admin', 'no_link', 'link_off', 'not_sent',
]);

/** send-email's codes that mean the email did not go out (a refusal before Resend, or Resend's own). */
export const BALANCE_EMAIL_NOT_SENT = new Set([
  'balance_changed', 'email_not_configured', 'too_soon', 'no_client_email', 'no_balance', 'link_changed',
  // Claude r9: Resend refused it (send-email answers email_refused, 502).
  'email_refused',
]);

/** The balance was received (or not after all): the gig made from the quote follows. */
export async function markQuoteBalancePaid(quoteId: string, paid: boolean): Promise<Result<{ paid: boolean; event_id: string | null }>> {
  const { data, error } = await supabase.rpc('bw_quote_balance_mark_paid', { p_quote_id: quoteId, p_paid: paid });
  if (error) return { data: null, error: asError(error) };
  const row = (data || {}) as { paid?: boolean; event_id?: string | null };
  return quoteChanged({ data: { paid: !!row.paid, event_id: row.event_id ?? null }, error: null });
}

/**
 * The gig of an accepted quote, as the balance needs it: status, currency
 * and date (public columns) with the fee, deposit and payment status from
 * bw_event_private (078: admins only).
 */
export interface BalanceGigRow {
  id: string;
  status: string | null;
  currency: string | null;
  event_date: string | null;
  fee: number | null;
  deposit_amount: number | null;
  deposit_paid: boolean;
  payment_status: string | null;
  /** What the client really paid (338); absent: a database before it. */
  paid_amount?: number | null;
  paid_later_amount?: number | null;
  kept_amount?: number | null;
  /** Holds what had come in of the deposit and the price an answer was given at (lib/paidAmount). */
  internal_notes?: string | null;
  venue_name?: string | null;
  venue_city?: string | null;
}

export async function getBalanceGig(quoteId: string, eventId?: string | null): Promise<Result<BalanceGigRow | null>> {
  let id = eventId || null;
  // 182: a read that failed is an error, never "no gig" (the deposit would look not received).
  if (!id) {
    const { data: q, error: qError } = await supabase.from('quotes').select('converted_to_event_id').eq('id', quoteId).maybeSingle();
    if (qError) return { data: null, error: asError(qError) };
    id = (q as { converted_to_event_id?: string | null } | null)?.converted_to_event_id || null;
  }
  if (!id) {
    const { data: rows, error: rowsError } = await supabase.from('events').select('id').eq('quote_id', quoteId).order('created_at', { ascending: true }).limit(1);
    if (rowsError) return { data: null, error: asError(rowsError) };
    id = (Array.isArray(rows) && (rows[0] as { id?: string } | undefined)?.id) || null;
  }
  if (!id) return { data: null, error: null };
  const [{ data: ev, error }, { getEventPrivate }] = await Promise.all([
    supabase.from('events').select('id, status, currency, event_date, venue_name, venue, venue_city').eq('id', id).maybeSingle(),
    import('@/lib/services/eventPrivate'),
  ]);
  if (error) return { data: null, error: asError(error) };
  if (!ev) return { data: null, error: null };
  const money = await getEventPrivate([id]);
  if (money.error) return { data: null, error: asError(money.error) };
  const priv = money.data[0]?.private ?? {};
  const num = (v: unknown) => (v == null || v === '' ? null : Number(v));
  const e = ev as { id: string; status?: string | null; currency?: string | null; event_date?: string | null; venue_name?: string | null; venue?: string | null; venue_city?: string | null };
  return {
    data: {
      id: e.id,
      status: e.status ?? null,
      currency: e.currency ?? null,
      event_date: e.event_date ?? null,
      venue_name: e.venue_name || e.venue || null,
      venue_city: e.venue_city ?? null,
      fee: num(priv.fee ?? priv.price),
      deposit_amount: num(priv.deposit_amount),
      deposit_paid: !!priv.deposit_paid,
      payment_status: (priv.payment_status as string | null) ?? null,
      paid_amount: readAmount(priv.paid_amount),
      paid_later_amount: readAmount(priv.paid_later_amount),
      kept_amount: readAmount(priv.kept_amount),
      internal_notes: (priv.internal_notes as string | null) ?? null,
    },
    error: null,
  };
}

/**
 * Email the balance request through send-email (server: recipient,
 * language, link and amount come from the database). Codes as
 * sendQuoteEmail, plus 'no_balance'.
 */
export async function sendQuoteBalanceEmail(
  quoteId: string,
  kind: 'sent' | 'updated' | 'reminder',
  /** Round 4: the balance version the screen shows; another one on the page now: nothing is sent (code balance_changed). */
  balanceVersion?: number | null,
) {
  const seen = typeof balanceVersion === 'number' ? { balanceVersion } : {};
  const { data, error } = await supabase.functions.invoke('send-email', { body: { type: 'quote_balance', data: { quoteId, kind, ...seen } } });
  if (error) {
    let code: string | undefined;
    try {
      const ctx = (error as { context?: Response }).context;
      const body = ctx && typeof ctx.json === 'function' ? await ctx.clone().json() : null;
      code = body?.code;
    } catch {
      /* no body */
    }
    return { ok: false, code, error: asError(error) };
  }
  return { ok: (data as { success?: boolean })?.success !== false };
}

// ------------------------------------------------------------------ status

/** The quote's place in the confirmation flow, from its link and status. */
export type ClientQuoteStage = 'draft' | 'sent' | 'viewed' | 'discussing' | 'accepted' | 'declined';

export const QUOTE_STAGE_ORDER: ClientQuoteStage[] = ['sent', 'viewed', 'discussing', 'accepted'];

// ------------------------------------------------------------------ after an edit

/**
 * 183: the band changed the client of a sent quote, so the server gave the
 * link a new token (the old client's link stopped working) and put it back
 * to draft. True until the quote is sent to the new client.
 */
/**
 * 183: when the quote was last given to another client (the latest
 * "recipient_changed" new link). The band's conversation labels client
 * messages written before it as the previous client's, not the current one's.
 */
export const recipientChangedAt = (activity: QuoteActivity[]): string | null =>
  activity.reduce<string | null>(
    (at, a) => (a.kind === 'link_rotated' && a.body === 'recipient_changed' && (!at || a.created_at > at) ? a.created_at : at),
    null,
  );

export const awaitingNewRecipient = (link: Pick<QuoteLinkRow, 'status'> | null | undefined, activity: QuoteActivity[]) =>
  !!link && link.status === 'draft' && activity.some((a) => a.kind === 'link_rotated' && a.body === 'recipient_changed');

/** The date and times of a quote's gig (re-audit #1, final audit 12-18). */
export interface QuoteGigSchedule {
  date: string | null;
  start: string | null;
  end: string | null;
  status?: string | null;
  /** The accepted page's place (2.0): absent when the summary didn't say one. */
  place?: { venue: string | null; city: string | null };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The quote's gig, as the database picks it (168's bw_quote_gig_id: the
 * converted event first, else the oldest with this quote), with its date and
 * times (246: event_date or the older date, start_time or time). Null with
 * no gig, or when it can't be read (the quote's own schedule is used; 266
 * still answers "stale" to a page behind the gig).
 */
export async function getQuoteGigSchedule(
  quote: Partial<Pick<Quote, 'id' | 'convertedToEventId'>>,
  bandId: string,
): Promise<QuoteGigSchedule | null> {
  const id = String(quote.id || '');
  const conv = quote.convertedToEventId && UUID_RE.test(quote.convertedToEventId) ? quote.convertedToEventId : null;
  if (!UUID_RE.test(id) || !UUID_RE.test(bandId)) return null;
  try {
    const { data, error } = await supabase
      .from('events')
      .select('id, event_date, date, start_time, time, end_time, created_at, status')
      .eq('band_id', bandId)
      .or(conv ? `quote_id.eq.${id},id.eq.${conv}` : `quote_id.eq.${id}`);
    if (error || !Array.isArray(data) || !data.length) return null;
    type Row = { id: string; event_date?: string | null; date?: string | null; start_time?: string | null; time?: string | null; end_time?: string | null; created_at?: string | null; status?: string | null };
    const rows = [...(data as Row[])].sort((a, b) =>
      Number(b.id === conv) - Number(a.id === conv) || String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')));
    const e = rows[0];
    return { date: e.event_date || e.date || null, start: e.start_time || e.time || null, end: e.end_time || null, status: e.status ?? null };
  } catch {
    return null;
  }
}

/**
 * Re-audit #1, round 3 (final audit 12-18): the quote and its gig disagree on a
 * date or time the quote sets (a gig moved on its own in Event Detail, or a
 * quote moved whose gig failed to follow). Neither wins: 266 answers "stale"
 * and nothing is published until the admin makes them match (saving the
 * quote moves its gig). A gig with no date, start or end says nothing, and a
 * quote with no start time ignores the gig's 8 PM default.
 */
export function gigScheduleConflict(quote: Partial<Quote>, gig: QuoteGigSchedule | null): boolean {
  if (!gig) return false;
  const hm = (t: string | null | undefined) => (t ? t.slice(0, 5) : null);
  return (
    (!!quote.eventDate && !!gig.date && gig.date.slice(0, 10) !== quote.eventDate.slice(0, 10)) ||
    (!!quote.eventTimeStart && !!gig.start && hm(gig.start) !== hm(quote.eventTimeStart)) ||
    (!!quote.eventTimeEnd && !!gig.end && hm(gig.end) !== hm(quote.eventTimeEnd))
  );
}

/**
 * The quote's day and times put to its gig's, only the ones that are not the same: what an admin saves to make them
 * match. Null when they match, or when the gig is canceled (there is nothing to follow).
 */
export function gigSchedulePatch(quote: Partial<Quote>, gig: QuoteGigSchedule | null): Partial<Quote> | null {
  if (!gig || isCancelledStatus(gig.status) || !gigScheduleConflict(quote, gig)) return null;
  const apart = (day: Partial<Quote>) => gigScheduleConflict(day, gig);
  return {
    ...(apart({ eventDate: quote.eventDate }) ? { eventDate: gig.date!.slice(0, 10) } : {}),
    ...(apart({ eventTimeStart: quote.eventTimeStart }) ? { eventTimeStart: gig.start!.slice(0, 5) } : {}),
    ...(apart({ eventTimeEnd: quote.eventTimeEnd }) ? { eventTimeEnd: gig.end!.slice(0, 5) } : {}),
  };
}

/** The error of a publish refused because the quote and its gig disagree (round 3). */
export const GIG_MISMATCH = 'BW_GIG_MISMATCH';
export const isGigMismatchError = (e: unknown): boolean => (e as { code?: string } | null)?.code === GIG_MISMATCH;
const gigMismatchError = () =>
  Object.assign(new Error("The gig's date or time no longer matches this quote."), { code: GIG_MISMATCH });

/**
 * Re-audit #5 (final audit 12-18): the date and times the client accepted (the
 * accepted page, 187's accepted_snapshot), which resharing an accepted quote
 * keeps in its message and PDF, whatever the gig says now. Null when not read.
 */
export async function getAcceptedSchedule(quoteId: string): Promise<QuoteGigSchedule | null> {
  try {
    const { data, error } = await supabase.from('quote_links').select('accepted_snapshot').eq('quote_id', quoteId).maybeSingle();
    const snap = (data as { accepted_snapshot?: Record<string, unknown> | null } | null)?.accepted_snapshot;
    if (error || !snap || typeof snap !== 'object') return null;
    const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
    return {
      date: str(snap.date), start: str(snap.start), end: str(snap.end),
      ...(snap.venue !== undefined ? { place: { venue: isTbdVenue(str(snap.venue)) ? null : str(snap.venue), city: str(snap.city) } } : {}),
    };
  } catch {
    return null;
  }
}

/** The quote with the accepted page's date and times (re-audit #5), and its place (2.0). */
export function withAcceptedSchedule<T extends Partial<Quote>>(quote: T, accepted: QuoteGigSchedule | null): T {
  if (!accepted) return quote;
  const at = accepted.place;
  const moved = !!at && ((at.venue ?? '') !== (isTbdVenue(quote.venueName) ? '' : quote.venueName ?? '') || (at.city ?? '') !== (quote.venueCity ?? ''));
  return { ...quote, ...(at && moved ? { venueName: at.venue ?? '', venueCity: at.city ?? '', venueAddress: undefined } : {}), eventDate: accepted.date ?? '', eventTimeStart: accepted.start ?? '', eventTimeEnd: accepted.end ?? undefined };
}

/**
 * A sent quote was edited: publish the new version on the client's page,
 * then its PDF, in the language the client already got. Returns the new
 * version, or null when the quote has no sent link (nothing to do) or the
 * client already answered. `newRecipient`: the client changed (183), the
 * quote waits to be sent to the new one. `wasFor`: the client's name before this save.
 */
export async function republishClientQuote(
  quote: Quote,
  bandId: string,
  bandName: string,
  wasFor?: string,
): Promise<Result<number> & { newRecipient?: boolean; previous?: number }> {
  const state = await getQuoteLinkState(quote.id);
  if (state.error) return { data: null, error: state.error };
  const link = state.data?.link;
  if (awaitingNewRecipient(link, state.data?.activity ?? [])) return { data: null, error: null, newRecipient: true };
  if (!link || link.status === 'draft' || link.status === 'accepted') return { data: null, error: null };
  if (wasFor != null) rememberEarlierClient(quote.id, link.token, wasFor, quote.clientName || '');
  // Codex rev 2 #7: a package with an option that has no price is not published.
  const unpriced = unpricedProposalOption(quote);
  if (unpriced >= 0) {
    return { data: null, error: new Error(`Option ${String.fromCharCode(65 + unpriced)} has no price`), previous: link.version };
  }
  const pub = await publishClientVersion(quote, bandId, bandName, link.lang, link.token, link.version);
  return { data: pub.data?.version ?? null, error: pub.error, previous: link.version };
}

/**
 * The quote as it is saved, on the client's page: the summary first, then its PDF. `token` and
 * `version`: the link as it was read (null and 0: there was none); replaced meanwhile (new
 * client), or a newer version published since, nothing is published.
 */
export async function publishClientVersion(
  quote: Quote,
  bandId: string,
  bandName: string,
  lang: Locale,
  token: string | null,
  version: number,
): Promise<Result<{ token: string; status: QuoteLinkStatus; version: number; revoked: boolean }>> {
  try {
    const [{ getBandPricing }, { generateQuotePdf, uploadQuotePdfForSharing }] = await Promise.all([
      import('@/lib/services/pricing'),
      import('@/lib/services/quotePdf'),
    ]);
    // Re-audit #1, round 3: a quote whose gig disagrees with it is not published (266 would
    // answer "stale"): the admin makes them match first.
    const [settings, gig] = await Promise.all([getBandPricing(bandId), getQuoteGigSchedule(quote, bandId)]);
    if (gigScheduleConflict(quote, gig)) return { data: null, error: gigMismatchError() };
    // The client's language (the snapshot below), maybe not the app's.
    await loadLocale(lang);
    // 2.0 (the quote journey, Q5): the new version leaves at once, before its PDF. The PDF takes
    // seconds on a phone, and an app closed in between left the client on the old day for good.
    const snapshot = buildClientQuoteSnapshot(quote, lang, settings);
    const pub = await publishQuoteLink(quote.id, snapshot, lang, null, token, version);
    if (!pub.data) return pub;
    try {
      const plan = await fetchBandPlan(bandId).catch(() => null);
      const pdf = await generateQuotePdf(quote, bandName, settings, lang, { madeWith: madeWithMark(plan) });
      const pdfUrl = await uploadQuotePdfForSharing(bandId, quote.quoteNumber || 'DRAFT', pdf.pdfBlob, pdf.fileName);
      // The same summary, with its PDF: the same version. Another one out by now keeps its own.
      if (pdfUrl) await publishQuoteLink(quote.id, snapshot, lang, pdfUrl, pub.data.token, pub.data.version);
    } catch (e) {
      console.warn('[quoteLinks] PDF of the new version not created:', e);
    }
    return pub;
  } catch (e) {
    return { data: null, error: asError(e) };
  }
}

