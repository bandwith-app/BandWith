import { quoteConditionRows } from '@/lib/quoteConditions';
import { readable } from '@/lib/fileName';
import { Quote, QuotePackageOption } from '@/app/data/quotes';
import { builtinText } from '@/lib/i18n/builtins';
import { isTbdVenue } from '@/lib/venueTbd';
import { BandPricingSettings, DEFAULT_BAND_PRICING, DEFAULT_QUOTE_DISCLAIMER, bankAccountLine, bankDetailRows, hasBankAccount } from '@/lib/services/pricing';
import { supabase } from '@/lib/supabase';
import { formatDistance } from '@/lib/units';
import {
  formatQuoteMoney,
  totalsForQuote,
  calculateDepositAmount,
  normalizedQuoteOption,
  quoteDepositPercent,
  roundPercent,
  DEFAULT_DEPOSIT_RATE,
  DEFAULT_VAT_RATE,
} from '@/lib/services/quoteMath';
import { ONLINE_DEPOSITS_ENABLED } from './pricing';
import { safePaymentUrl } from '@/lib/quoteBalance';
import { quoteMoneyIn } from '@/lib/quoteMoneyIn';
import type { QuoteMoneyRows } from './quoteMoneyRows';
import { dateName, intlLocale, loadLocale, translate, type Locale, type TranslateVars } from '@/lib/i18n';
import { buildTaggedPdf, recordCanvasText, type PdfDocInfo, type PdfTextRun } from './pdfDocument';
import { BW_INK, BW_LIME, brandTheme, withAlpha } from '@/lib/quoteBrand';
import { quoteTaxLabel } from '@/lib/quoteTax';
import { formatClock } from '@/lib/clockFormat';
import { currencySymbol } from '@/lib/currency';
import { chosenOption, hasProductionLine, offersOptions, quoteBandSize, quoteOccasion, quoteLineupText, quoteSets } from '@/lib/quoteFacts';
import { clientInstrument, clientInstruments, lineupName } from '@/lib/clientText';
import { encodeQr } from '@/lib/qr';
import { optionExtrasFloor } from '@/lib/quoteOptionFloor';

export interface QuotePdfGenerationResult {
  pdfBlob: Blob;
  pdfFile: File;
  pageDataUrls: string[];
  fileName: string;
  /** An accepted quote: what its money was read as, for the message that goes with the PDF. */
  moneyRows?: QuoteMoneyRows | null;
}

const CANVAS_W = 1654; // 200 DPI A4 width
const CANVAS_H = 2339; // 200 DPI A4 height

// Same formatting as the wizard (whole amounts without decimals, otherwise cents).
// The document is written in the client's language (`lang`); English output is unchanged.
const moneyIn = (lang: Locale) => (amount: number, sym = '€'): string =>
  formatQuoteMoney(amount || 0, sym, intlLocale(lang));

const trIn = (lang: Locale) => (source: string, vars?: TranslateVars) => translate(lang, source, vars);

/** The PDF's travel line in "Included Services & Terms" (a save must not change it on its own). */
export const pdfTravelTerms = (
  quote: Partial<Pick<Quote, 'travelMode' | 'travelFee' | 'accommodationNeeded'>>,
  lang: Locale,
  sym: string,
): string => {
  const tr = trIn(lang);
  const formatMoney = moneyIn(lang);
  return quote.travelMode === 'separate' && (quote.travelFee || 0) > 0
    ? quote.accommodationNeeded
      ? tr('Travel expenses: {amount} + Accommodation', { amount: formatMoney(quote.travelFee || 0, sym) })
      : tr('Travel expenses: {amount}', { amount: formatMoney(quote.travelFee || 0, sym) })
    : tr('Complete travel expenses included');
};

const loadImageSafe = (url?: string): Promise<HTMLImageElement | null> => {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    if (!url.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
};

const wrapTextLines = (
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] => {
  if (!text) return [];
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
};

// ---------------------------------------------------------------- the look ("Stage ticket", 11-30)
// The quote reads like the client's page: the event and the total on one
// ticket in the band's colour (BandWith ink + lime by default), the items,
// the payment plan, how to pay (with a QR code to the band's card payment
// link), the signer, and a footer with the page numbers on every page.

const SANS = '"Helvetica Neue", Helvetica, Arial, sans-serif';
const MONO = '"SF Mono", Menlo, Consolas, "Courier New", monospace';
const fnt = (weight: number, size: number, family = SANS) => `${weight} ${size}px ${family}`;
const MUTE = '#5C5B5A';
const FAINT = '#8A8A8A';
const LINE = '#E4E2DF';
const SOFT = '#F2F1EF';
/** QR modules: pure black on white, the best contrast for a phone camera. */
const QR_DARK = '#000000';
const M = 130;
const RIGHT = CANVAS_W - M;
const WIDTH = RIGHT - M;
const FOOT_Y = CANVAS_H - 150;
const BOTTOM = FOOT_Y - 40;

/** One A4 page being drawn, and its text for screen readers. */
interface Sheet {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  text: PdfTextRun[];
}

const newSheet = (): Sheet => {
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const ctx = canvas.getContext('2d')!;
  const text = recordCanvasText(ctx);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  return { canvas, ctx, text };
};

const roundRect = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
};

const put = (
  ctx: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  font: string,
  color: string,
  align: CanvasTextAlign = 'left',
  maxW?: number,
) => {
  if (!s) return;
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  // Never past the page margins (partner feedback 12-02): a text with no
  // width of its own (a long word, a URL, a translation longer than the
  // English) is narrowed to the room left on its side of the page.
  const room = align === 'right' || align === 'end' ? x - M : align === 'center' ? 2 * Math.min(x - M, RIGHT - x) : RIGHT - x;
  ctx.fillText(s, x, y, Math.max(1, maxW !== undefined ? Math.min(maxW, room) : room));
  ctx.textAlign = 'left';
};

/** The largest size (down to `min`) at which `s` fits in `maxW`. */
const fitSize = (ctx: CanvasRenderingContext2D, s: string, weight: number, size: number, min: number, maxW: number, family = SANS) => {
  let z = size;
  ctx.font = fnt(weight, z, family);
  while (z > min && ctx.measureText(s).width > maxW) {
    z -= 2;
    ctx.font = fnt(weight, z, family);
  }
  return z;
};

/** A date ("2027-06-12" or an ISO time) as a local date. */
const docDay = (v?: string | null): Date | null => {
  if (!v) return null;
  const d = new Date(v.includes('T') ? v : `${v}T00:00:00`);
  return isNaN(d.getTime()) ? null : d;
};
/** "Nov 30, 2026" in English (US), "30 nov 2026" in Italian… */
const docDate = (d: Date, lang: Locale, o: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' }) =>
  dateName(d, o, lang);

/** "(Includes 3 sets…)" → "Includes 3 sets…"; "( Pro Production )" → "Pro Production"; "• PA" → "PA". */
/**
 * The venue on the PDF's ticket: its name (and city), the city alone, or,
 * with neither, "Venue: TBD" in the client's language (never the word saved).
 */
export const pdfVenueFact = (quote: Partial<Quote>, lang: Locale): [string, string, string?] => {
  const tr = trIn(lang);
  const city = (quote.venueCity || '').trim();
  if (!isTbdVenue(quote.venueName)) return [tr('Venue'), String(quote.venueName), quote.venueCity];
  if (city) return [tr('City'), city];
  return [tr('Venue'), tr('TBD', { context: 'doc' })];
};
const unwrap = (s: string) => s.replace(/^\(\s*/, '').replace(/\s*\)$/, '').replace(/^•\s*/, '');

interface SingleQuotePageParams {
  quote: Partial<Quote>;
  bandName: string;
  settings: BandPricingSettings;
  logoImg: HTMLImageElement | null;
  signatureImg: HTMLImageElement | null;
  optionOverride?: QuotePackageOption;
  /** 245: the option the client chose: its lineup and instruments (the quote's totals are already its). */
  chosen?: QuotePackageOption;
  /** Who in the band recorded the client's yes: said as theirs, never as the client's (F9). */
  markedBy?: string | null;
  /** What the client's money is on record as (accepted quotes). */
  moneyRows?: QuoteMoneyRows | null;
  asking?: boolean;
  layout?: 'normal' | 'tight' | 'together';
  lang: Locale;
}

/** A drawn page: the picture, and its text for screen readers. */
interface RenderedPage {
  dataUrl: string;
  text: PdfTextRun[];
}

/**
 * One fact under an item: an optional label ("LINEUP") and its value
 * ("Duo"), each on its own line. Partner feedback 12-02: the details used to
 * run on as one "a · b · c · d" chain that mixed the template's words with
 * the band's data.
 */
interface DetailLine {
  label?: string;
  text: string;
}

interface Item {
  title: string;
  detail: DetailLine[];
  amount: string;
}

/** Lines with text only; a label is kept on the first line of each group. */
const lines = (...rows: (DetailLine | null | false | undefined)[]): DetailLine[] =>
  rows.filter((r): r is DetailLine => !!r && !!r.text && !!r.text.trim());

const drawQuoteSheets = (params: SingleQuotePageParams): { sheets: Sheet[]; end: number } => {
  const { quote, bandName, settings, logoImg, signatureImg, optionOverride, lang, chosen, markedBy, moneyRows, asking, layout = 'normal' } = params;
  const tight = layout === 'tight';
  /** A gap, smaller when the page is a few lines too long. */
  const gapOf = (n: number) => (tight ? Math.round(n * 0.6) : n);
  const lineOf = (n: number) => (tight ? n - 3 : n);
  const tr = trIn(lang);
  const formatMoney = moneyIn(lang);
  const sym = currencySymbol(quote.currency || settings.currency);
  const money = (n: number) => formatMoney(n, sym);
  const named = optionOverride ?? chosen;
  const theme = brandTheme(settings.brand_color);
  const docTitle = tr('Quote').toUpperCase();

  // ---- the numbers: always the shared quote math (quoteMath.ts), as the app shows them
  const musiciansList = quote.musicians || [];
  const musiciansCount = quoteBandSize(quote, settings.core_members_count, named);
  // An option's fee is all in: the extras listed under the band (production,
  // added items, travel) are part of it, so the band's line is the rest (245
  // does the same to the lineup fee when the client accepts it).
  const mainBandFee = optionOverride
    ? Math.max(0, (Number(optionOverride.grossFee) || 0) - optionExtrasFloor({ subtotal: Number(quote.subtotal) || 0, lineupBase: Number(quote.baseFee) || 0 }))
    : quote.baseFee && quote.baseFee > 0 ? quote.baseFee : quote.subtotal || 0;
  const vatRate = roundPercent(optionOverride ? optionOverride.vatRate : quote.vatRate ?? settings.default_vat_rate ?? DEFAULT_VAT_RATE, 3);
  const quoteTotals = totalsForQuote(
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
    { subtotal: mainBandFee },
  );
  const grossSubtotal = optionOverride ? optionOverride.grossFee : quoteTotals.subtotal;
  const discountAmount = optionOverride ? optionOverride.discountAmount : quoteTotals.discount;
  const discountPct = optionOverride
    ? optionOverride.discountPercent
    : quote.discountType === 'percentage'
      ? Math.min(100, Math.max(0, roundPercent(quote.discountValue || 0, 2)))
      : 0;
  const hasDiscount = discountAmount > 0;
  const netTotal = optionOverride ? optionOverride.netSubtotal : quoteTotals.net;
  const vatAmount = optionOverride ? optionOverride.vatAmount : quoteTotals.vat;
  const total = optionOverride ? optionOverride.totalWithVat : quoteTotals.total;
  const depositPct = optionOverride ? optionOverride.depositPercentage : quoteDepositPercent(quote, settings.default_deposit_rate);
  const depositAmount = calculateDepositAmount(total, depositPct);
  const hasDeposit = quote.depositRequired !== false && depositPct > 0 && depositAmount > 0;
  // F1: what came in, and what is still to pay. Null: nobody has accepted it yet.
  const paid = moneyRows ? quoteMoneyIn(total, quote.currency || settings.currency, depositAmount, moneyRows.gig, moneyRows.link, !!asking) : null;
  const accepted = !asking && (!!paid || !!markedBy);
  const cameIn = paid && (paid.state === 'part' || paid.state === 'paid') ? paid : null;
  const asksDeposit = hasDeposit && (!paid || paid.state === 'open');
  // A US band says "Sales tax"; everyone else keeps VAT / IVA (quoteTax.ts).
  const taxLabel = quoteTaxLabel(lang, { vatExempt: quote.vatExempt, reverseCharge: quote.reverseCharge, vatRate, currency: quote.currency }, settings.country);

  const issued = docDay(quote.createdAt) ?? new Date();
  const validityDays = quote.validityDays || settings.default_validity_days || 30;
  const validUntil = docDay(quote.validUntil) ?? new Date(issued.getFullYear(), issued.getMonth(), issued.getDate() + validityDays);

  // ---- the items: only what the band set (no example instruments, no default role)
  const items: Item[] = [];
  // Never a band role ('admin', 'member'): clientText.ts.
  const instruments = clientInstruments(musiciansList);
  const { count: numSets, minutes: setDur } = quoteSets(quote, named);
  const setsText = unwrap(
    numSets === 1
      ? tr('(Includes 1 set of {minutes} minutes or equivalent)', { minutes: setDur })
      : tr('(Includes {count} sets of {minutes} minutes or equivalent)', { count: numSets, minutes: setDur }),
  );
  const setsValue =
    numSets === 1
      ? tr('1 set of {minutes} minutes, or equivalent', { minutes: setDur })
      : tr('{count} sets of {minutes} minutes, or equivalent', { count: numSets, minutes: setDur });
  const lineup = quoteLineupText(quote, lang, settings.core_members_count, named);
  items.push({
    title: tr('MAIN BAND'),
    detail: lines(
      { label: tr('Lineup'), text: lineup },
      { label: tr('Sets'), text: setsValue },
      {
        label: tr('Instruments'),
        text: clientInstrument(builtinText(named?.instrumentsDetail, lang)) || instruments.join(', '),
      },
    ),
    amount: money(mainBandFee),
  });
  const prodTier = quote.productionTier || 'standard';
  if (hasProductionLine(quote)) {
    const tierName = unwrap(prodTier === 'pro' ? tr('( Pro Production )') : prodTier === 'custom' ? tr('( Custom )') : tr('( Standard )'));
    const included = quote.soundIncluded !== false && (!quote.soundFee || quote.soundFee === 0);
    const guests = quote.guestCount || 150;
    const bullets =
      quote.productionBullets && quote.productionBullets.length > 0
        ? quote.productionBullets
        : prodTier === 'pro'
          ? [tr('• High-output PA system for {guests}+ guests', { guests }), tr('• Full stage lighting show & sound engineer')]
          : [tr('• Sound equipment up to {guests} guests', { guests }), tr('• Standard lighting')];
    items.push({
      title: tr('MUSICAL PRODUCTION'),
      detail: lines(
        { label: tr('Level'), text: tierName },
        ...bullets.map((b, i) => ({ label: i === 0 ? tr('Includes') : undefined, text: unwrap(b) })),
      ),
      amount: included ? tr('included') : money((quote.soundFee || 0) + (quote.lightsFee || 0)),
    });
  }
  for (const mom of quote.selectedMoments || []) {
    items.push({
      title: builtinText(mom.name, lang).toUpperCase(),
      detail: lines(
        mom.musicians ? { label: tr('Lineup'), text: lineupName(mom.musicians, lang) } : null,
        mom.duration ? { label: tr('Length'), text: tr('{minutes} min', { minutes: mom.duration }) } : null,
        { label: tr('Instruments'), text: clientInstruments((mom.instruments || []).map((instrument) => ({ instrument }))).join(', ') },
        mom.description ? { text: builtinText(mom.description, lang) } : null,
      ),
      amount: mom.included || mom.price === 0 ? tr('included') : money(mom.price),
    });
  }
  for (const item of quote.customItems || []) {
    const price = (item.price ?? item.amount ?? 0) * (item.quantity || 1);
    items.push({
      title: (builtinText(item.name || item.description, lang) || tr('EXTRA SERVICE')).toUpperCase(),
      detail: lines(
        item.quantity && item.quantity > 1 ? { label: tr('Quantity'), text: `× ${item.quantity}` } : null,
        item.description && item.name && item.description !== item.name ? { text: builtinText(item.description, lang) } : null,
      ),
      amount: price > 0 ? money(price) : tr('included'),
    });
  }
  if (!quote.travelIncluded && (quote.travelFee || 0) > 0) {
    items.push({
      title: tr('TRAVEL & LOGISTICS'),
      detail: lines({
        text: quote.travelDistanceKm
          ? tr('{distance} round trip', { distance: formatDistance(quote.travelDistanceKm * 2) })
          : tr('Transport & mileage'),
      }),
      amount: money(quote.travelFee || 0),
    });
  }
  if (quote.accommodationNeeded && (quote.accommodationFee || 0) > 0) {
    items.push({
      title: tr('ACCOMMODATION'),
      detail: lines({ text: quote.accommodationRooms ? tr('{count} rooms', { count: quote.accommodationRooms }) : tr('Hotel & lodging') }),
      amount: money(quote.accommodationFee || 0),
    });
  }
  if (quote.mealsIncluded === false && (quote.mealsFee || 0) > 0) {
    items.push({ title: tr('CATERING / MEALS'), detail: lines({ text: musiciansCount ? tr('{count} persons', { count: musiciansCount }) : '' }), amount: money(quote.mealsFee || 0) });
  }

  // ---- pages
  const sheets: Sheet[] = [];
  let ctx: CanvasRenderingContext2D;
  let y = 0;
  const startSheet = () => {
    const s = newSheet();
    sheets.push(s);
    ctx = s.ctx;
  };
  /** A page after the first: the band and the document, small. */
  const continuedHeader = () => {
    put(ctx, bandName, M, 110, fnt(800, 30), BW_INK, 'left', WIDTH / 2);
    put(ctx, `${docTitle}${quote.quoteNumber ? ` ${quote.quoteNumber}` : ''}`, RIGHT, 116, fnt(500, 20, MONO), MUTE, 'right');
    y = 200;
  };
  const tableHeader = () => {
    put(ctx, '#', M, y, fnt(500, 19, MONO), MUTE);
    put(ctx, tr('Item').toUpperCase(), M + 64, y, fnt(500, 19, MONO), MUTE);
    put(ctx, tr('Amount').toUpperCase(), RIGHT, y, fnt(500, 19, MONO), MUTE, 'right');
    y += 34;
    ctx.fillStyle = BW_INK;
    ctx.fillRect(M, y, WIDTH, 3);
    y += 22;
  };
  /** Room for `h` on this page, or a new page (the table header again when inside it). */
  const ensure = (h: number, inTable = false) => {
    if (y + h <= BOTTOM) return;
    startSheet();
    continuedHeader();
    if (inTable) tableHeader();
  };

  startSheet();

  // ---- header: the band (logo or name) and its contacts; QUOTE, number and dates
  const top = tight ? 76 : 104;
  if (logoImg && logoImg.width > 0 && logoImg.height > 0) {
    const r = Math.min(380 / logoImg.width, 120 / logoImg.height);
    ctx!.drawImage(logoImg, M, top, logoImg.width * r, logoImg.height * r);
    y = top + logoImg.height * r + 22;
  } else {
    const z = fitSize(ctx!, bandName || 'Band', 800, 54, 30, 820);
    put(ctx!, bandName || 'Band', M, top, fnt(800, z), BW_INK, 'left', 820);
    y = top + z + 20;
  }
  ctx!.font = fnt(400, 22);
  const contact = [settings.contact_email, settings.contact_phone, settings.website].filter(Boolean).join('  ·  ');
  for (const line of wrapTextLines(ctx!, contact, 820).slice(0, 2)) {
    put(ctx!, line, M, y, fnt(400, 22), MUTE);
    y += 30;
  }
  const titleSize = fitSize(ctx!, docTitle, 800, 96, 56, 560);
  put(ctx!, docTitle, RIGHT, top - 8, fnt(800, titleSize), BW_INK, 'right');
  let metaY = top + titleSize + 12;
  const meta: [string, string][] = [
    [tr('No.'), quote.quoteNumber || ''],
    [tr('Issued'), docDate(issued, lang)],
    [tr('Valid until'), docDate(validUntil, lang)],
  ];
  for (const [label, value] of meta) {
    if (!value) continue;
    put(ctx!, label.toUpperCase(), RIGHT - 296, metaY + 5, fnt(500, 18, MONO), MUTE, 'right');
    put(ctx!, value, RIGHT - 276, metaY, fnt(600, 25), BW_INK, 'left', 276);
    metaY += 34;
  }
  y = Math.max(y, metaY) + 34;

  // ---- the ticket: the event, a perforation, the total on the stub
  const tk = theme.quote;
  const tH = 300;
  const stubW = 480;
  const stubX = RIGHT - stubW;
  const ty = y;
  ctx!.fillStyle = tk.bg;
  roundRect(ctx!, M, ty, WIDTH, tH, 44);
  ctx!.fill();
  const lx = M + 48;
  const lw = stubX - lx - 40;
  const client = (quote.clientName || '').trim();
  put(ctx!, (client ? tr('For {name}', { name: client }) : docTitle).toUpperCase(), lx, ty + 44, fnt(600, 21, MONO), tk.accent, 'left', lw);
  const eventTitle = quoteOccasion(quote, lang).text.toUpperCase();
  const evSize = fitSize(ctx!, eventTitle, 800, 66, 34, lw);
  put(ctx!, eventTitle, lx, ty + 82, fnt(800, evSize), tk.fg, 'left', lw);
  const facts: [string, string, string?][] = [];
  const eventDay = docDay(quote.eventDate);
  if (eventDay) facts.push([tr('Date'), docDate(eventDay, lang, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })]);
  const t1 = formatClock(quote.eventTimeStart, lang === 'en');
  const t2 = formatClock(quote.eventTimeEnd, lang === 'en');
  if (t1) facts.push([tr('Time'), t2 ? `${t1}–${t2}` : t1]);
  facts.push(pdfVenueFact(quote, lang));
  if (quote.guestCount) facts.push([tr('Guests'), String(quote.guestCount)]);
  let fx = lx;
  const fy = ty + 82 + evSize + 32;
  for (const [label, value, sub] of facts) {
    ctx!.font = fnt(600, 26);
    let w = ctx!.measureText(value).width;
    if (sub) {
      ctx!.font = fnt(500, 22);
      w = Math.max(w, ctx!.measureText(sub).width);
    }
    w = Math.min(Math.max(w, 90), 400);
    if (fx + w > stubX - 30) break;
    put(ctx!, label.toUpperCase(), fx, fy, fnt(500, 18, MONO), withAlpha(tk.fg, 0.62));
    put(ctx!, value, fx, fy + 30, fnt(600, 26), tk.fg, 'left', 400);
    if (sub) put(ctx!, sub, fx, fy + 64, fnt(500, 22), withAlpha(tk.fg, 0.75), 'left', 400);
    fx += w + 48;
  }
  ctx!.save();
  ctx!.strokeStyle = withAlpha(tk.fg, 0.35);
  ctx!.lineWidth = 3;
  ctx!.setLineDash?.([14, 12]);
  ctx!.beginPath();
  ctx!.moveTo(stubX, ty + 34);
  ctx!.lineTo(stubX, ty + tH - 34);
  ctx!.stroke();
  ctx!.restore();
  ctx!.fillStyle = '#ffffff';
  for (const cy of [ty, ty + tH]) {
    ctx!.beginPath();
    ctx!.arc(stubX, cy, 22, 0, Math.PI * 2);
    ctx!.fill();
  }
  const sx = stubX + 44;
  const sw = stubW - 88;
  put(ctx!, tr('Total').toUpperCase(), sx, ty + 46, fnt(500, 19, MONO), withAlpha(tk.fg, 0.65));
  const totalText = money(total);
  const amountSize = fitSize(ctx!, totalText, 800, 92, 44, sw);
  put(ctx!, totalText, sx, ty + 84, fnt(800, amountSize), tk.accent, 'left', sw);
  put(ctx!, taxLabel, sx, ty + 84 + amountSize + 18, fnt(400, 22), withAlpha(tk.fg, 0.75), 'left', sw);
  const stubLine = cameIn ? (cameIn.left > 0 ? tr('Balance {amount}', { amount: money(cameIn.left) }) : tr('Paid in full')) : '';
  if (stubLine) put(ctx!, stubLine, sx, ty + tH - 66, fnt(600, 22), tk.fg, 'left', sw);
  if (asksDeposit) {
    put(ctx!, `${tr('Deposit {amount}', { amount: money(depositAmount) })} · ${depositPct}%`, sx, ty + tH - 66, fnt(600, 22), tk.fg, 'left', sw);
  }
  y = ty + tH + gapOf(40);

  // ---- who it's for, and the show
  const colW = (WIDTH - 60) / 2;
  const column = (x: number, label: string, lines: string[]) => {
    put(ctx!, label.toUpperCase(), x, y, fnt(500, 19, MONO), MUTE);
    let yy = y + 30;
    lines.forEach((l, i) => {
      put(ctx!, l, x, yy, i === 0 ? fnt(700, 25) : fnt(400, 22), i === 0 ? BW_INK : MUTE, 'left', colW);
      yy += i === 0 ? 34 : 29;
    });
    return yy;
  };
  const forEnd = column(M, tr('Prepared for'), [quote.clientName || tr('Client TBD'), quote.clientCompany, quote.clientEmail, quote.clientPhone].filter(Boolean) as string[]);
  const showEnd = column(
    M + colW + 60,
    tr('The show'),
    [lineup, setsText, quote.venueAddress].filter(Boolean) as string[],
  );
  y = Math.max(forEnd, showEnd) + gapOf(30);

  // ---- the items
  ensure(140, false);
  tableHeader();
  const detailW = WIDTH - 64 - 320;
  // Labels in a narrow mono column, values beside them (wrapped inside the column).
  const labelW = 190;
  items.forEach((it, i) => {
    ctx!.font = fnt(400, 21);
    const rows: { label?: string; text: string }[] = [];
    for (const d of it.detail) {
      const x0 = d.label !== undefined || it.detail.some((o) => o.label) ? labelW : 0;
      wrapTextLines(ctx!, d.text, detailW - x0).forEach((t, k) => rows.push({ label: k === 0 ? d.label : undefined, text: t }));
    }
    const shown = rows.slice(0, 6);
    const h = 32 + shown.length * 28 + gapOf(20);
    ensure(h, true);
    put(ctx!, String(i + 1).padStart(2, '0'), M, y + 5, fnt(500, 19, MONO), FAINT);
    put(ctx!, it.title, M + 64, y, fnt(700, 25), BW_INK, 'left', detailW);
    put(ctx!, it.amount, RIGHT, y, fnt(600, 25), BW_INK, 'right', 300);
    const labelled = it.detail.some((o) => o.label);
    shown.forEach((r, k) => {
      const ly = y + 34 + k * 28;
      if (r.label) put(ctx!, r.label.toUpperCase(), M + 64, ly + 3, fnt(500, 16, MONO), FAINT, 'left', labelW - 16);
      put(ctx!, r.text, M + 64 + (labelled ? labelW : 0), ly, fnt(400, 21), MUTE, 'left', detailW - (labelled ? labelW : 0));
    });
    y += h;
    ctx!.fillStyle = LINE;
    ctx!.fillRect(M, y - gapOf(12), WIDTH, 2);
  });

  // ---- the totals, the total highlighted (lime, or a tint of the band's colour)
  // What came in is taken off line by line, down to what is left.
  const after: [string, string][] = cameIn
    ? [
        ...(cameIn.deposit > 0 ? ([[tr('Deposit received'), `−${money(cameIn.deposit)}`]] as [string, string][]) : []),
        ...(cameIn.other > 0 ? ([[tr('Already paid'), `−${money(cameIn.other)}`]] as [string, string][]) : []),
        [tr('Balance'), money(cameIn.left)],
      ]
    : asksDeposit
      ? [[tr('Deposit {percent}%', { percent: depositPct }), money(depositAmount)]]
      : [];
  const rows = 3 + (hasDiscount ? 2 : 0) + after.length;
  ensure(rows * 36 + 100);
  y += 10;
  const tx = M + WIDTH * 0.48;
  const tw = RIGHT - tx;
  const totalRow = (label: string, value: string) => {
    put(ctx!, label, tx, y, fnt(400, 24), MUTE, 'left', tw - 260);
    put(ctx!, value, RIGHT, y, fnt(500, 24), BW_INK, 'right', 260);
    y += lineOf(36);
  };
  totalRow(tr('Subtotal'), money(grossSubtotal));
  if (hasDiscount) {
    totalRow(discountPct > 0 ? tr('Discount {percent}%', { percent: discountPct }) : tr('Discount'), `−${money(discountAmount)}`);
    totalRow(tr('After discount'), money(netTotal));
  }
  if (taxLabel) totalRow(taxLabel, money(vatAmount));
  y += 6;
  ctx!.fillStyle = theme.highlight;
  roundRect(ctx!, tx - 22, y, tw + 44, 62, 18);
  ctx!.fill();
  put(ctx!, tr('Total'), tx, y + 15, fnt(800, 30), BW_INK);
  put(ctx!, totalText, RIGHT, y + 15, fnt(800, 30), BW_INK, 'right');
  y += 62 + 12;
  for (const [label, value] of after) totalRow(label, value);

  // ---- the payment plan: accept → deposit → balance, or what came in and what is left
  const yesOn = docDay(moneyRows?.link?.responded_at);
  const plan: [string, string][] = [
    accepted
      ? [tr('Accepted'), markedBy ? tr('Marked as accepted by {name}', { name: markedBy }) : yesOn ? docDate(yesOn, lang) : '']
      : [tr('Accept'), tr('By {date}', { date: docDate(validUntil, lang) })],
  ];
  if (cameIn) {
    if (cameIn.deposit > 0 && (cameIn.left > 0 || cameIn.other > 0)) plan.push([tr('Deposit received'), money(cameIn.deposit)]);
    if (cameIn.other > 0 && cameIn.left > 0) plan.push([tr('Already paid'), money(cameIn.other)]);
    plan.push(
      cameIn.left > 0
        ? [tr('Balance {amount}', { amount: money(cameIn.left) }), cameIn.dueDate ? tr('By {date}', { date: docDate(docDay(cameIn.dueDate) ?? validUntil, lang) }) : tr('Closer to the date')]
        : [tr('Paid in full'), money(cameIn.deposit + cameIn.other)],
    );
  } else if (paid?.state === 'closed') {
    // Called off, or how much came in is still to say: nothing is asked.
  } else if (hasDeposit) {
    plan.push([tr('Deposit {amount}', { amount: money(depositAmount) }), tr('{percent}% · to confirm the date', { percent: depositPct })]);
    plan.push([tr('Balance {amount}', { amount: money(Math.max(0, total - depositAmount)) }), tr('Closer to the date')]);
  } else {
    plan.push([tr('Payment {amount}', { amount: totalText }), tr('Closer to the date')]);
  }
  ensure(210);
  y += gapOf(24);
  put(ctx!, tr('Payment plan'), M, y, fnt(800, 28), BW_INK);
  y += lineOf(46);
  const gap = 20;
  const boxW = (WIDTH - gap * (plan.length - 1)) / plan.length;
  const boxH = 112;
  // The outlined one is where it stands now.
  const at = !accepted ? 0 : cameIn ? plan.length - 1 : Math.min(1, plan.length - 1);
  plan.forEach(([head, note], i) => {
    const x = M + i * (boxW + gap);
    ctx!.strokeStyle = i === at ? BW_INK : '#D9D6D2';
    ctx!.lineWidth = 3;
    roundRect(ctx!, x, y, boxW, boxH, 20);
    ctx!.stroke();
    put(ctx!, String(i + 1).padStart(2, '0'), x + 24, y + 18, fnt(500, 18, MONO), MUTE);
    put(ctx!, head, x + 24, y + 44, fnt(700, 25), BW_INK, 'left', boxW - 48);
    put(ctx!, note, x + 24, y + 78, fnt(400, 20), MUTE, 'left', boxW - 48);
  });
  y += boxH + gapOf(26);

  // ---- how to pay: the band's bank details, its card payment link, a QR code to it
  // Nothing left to pay: none of it. A balance already asked: the ways it was asked with.
  const asks = !paid || paid.state === 'open' || paid.state === 'part';
  const bank = asks && paid?.bank !== false && quote.showBankDetailsOnPdf !== false ? bankDetailRows(settings, lang) : [];
  const cardLink = asks && paid?.card !== false ? safePaymentUrl(settings.stripe_payment_link) : null;
  const paypal = asks && ONLINE_DEPOSITS_ENABLED && settings.paypal_link ? settings.paypal_link : null;
  const payRows: [string, string][] = bank.map((r) => [r.label, r.value]);
  if (cardLink) payRows.push([tr('Card'), cardLink.replace(/^https:\/\//, '')]);
  if (paypal) payRows.push(['PayPal', paypal]);
  if (payRows.length && quote.quoteNumber) payRows.push([tr('Reference'), cameIn ? tr('{ref} · Balance', { ref: quote.quoteNumber }) : hasDeposit ? `${quote.quoteNumber} · ${tr('Deposit')}` : quote.quoteNumber]);
  const qr = cardLink ? encodeQr(cardLink) : null;
  if (payRows.length) {
    const qrBox = qr ? 250 : 0;
    const payH = Math.max(80 + payRows.length * lineOf(38) + 18, qr ? qrBox + 70 : 0);
    ensure(payH + 60);
    ctx!.strokeStyle = BW_INK;
    ctx!.lineWidth = 3;
    roundRect(ctx!, M, y, WIDTH, payH, 24);
    ctx!.stroke();
    put(ctx!, cameIn ? tr('How to pay the balance') : hasDeposit ? tr('How to pay the deposit') : tr('How to pay'), M + 36, y + 28, fnt(800, 27), BW_INK);
    let ry = y + 78;
    const vx = M + 36 + 290;
    const vw = WIDTH - 36 - 290 - (qr ? qrBox + 60 : 36);
    for (const [label, value] of payRows) {
      put(ctx!, label.toUpperCase(), M + 36, ry + 5, fnt(500, 18, MONO), MUTE, 'left', 270);
      put(ctx!, value, vx, ry, fnt(600, 24), BW_INK, 'left', vw);
      ry += lineOf(38);
    }
    if (qr) {
      // Whole pixels per module (crisp edges), four modules of quiet zone.
      const cell = Math.floor(qrBox / (qr.size + 8));
      const side = cell * (qr.size + 8);
      const qx = RIGHT - 36 - side;
      const qy = y + 16;
      ctx!.fillStyle = QR_DARK;
      qr.modules.forEach((row, my) =>
        row.forEach((dark, mx) => {
          if (dark) ctx!.fillRect(qx + (mx + 4) * cell, qy + (my + 4) * cell, cell, cell);
        }),
      );
      put(ctx!, tr('Scan to pay by card'), qx + side / 2, qy + side + 8, fnt(600, 19), BW_INK, 'center', side + 40);
    }
    y += payH + gapOf(18);
  }
  // Said yes already: nothing to accept.
  if (!accepted) ensure(40);
  ctx!.font = fnt(400, 22);
  for (const line of accepted ? [] : wrapTextLines(ctx!, tr('To accept, open the quote link {band} sent you, or reply to them.', { band: bandName }), WIDTH)) {
    put(ctx!, line, M, y, fnt(400, 21), MUTE);
    y += 28;
  }

  // ---- 12-20 #127: the conditions the band chose (cancellation, how to pay,
  // the hotel), the same rows as the client's page
  const conditionRows = quoteConditionRows(quote, lang, money);
  // F7: what is left would stand alone on the next page: the conditions, the terms and the signature go there together.
  if (layout === 'together') {
    startSheet();
    continuedHeader();
  }
  if (conditionRows.length) {
    // The title with at least the first row's first lines (never alone at the bottom).
    ensure(18 + 32 + 2 * 28 + 12);
    y += gapOf(18);
    put(ctx!, tr('Booking conditions').toUpperCase(), M, y, fnt(500, 18, MONO), MUTE);
    y += lineOf(32);
    const condLabelW = 290;
    const condValueW = WIDTH - condLabelW;
    for (const row of conditionRows) {
      ctx!.font = fnt(400, 21);
      // Review M4: the whole text (the band's own cancellation: up to 600
      // characters), carried over to the next page line by line.
      const valueLines = wrapTextLines(ctx!, row.value, condValueW);
      ensure(Math.min(valueLines.length, 2) * 28 + 12);
      put(ctx!, row.label.toUpperCase(), M, y + 4, fnt(500, 17, MONO), MUTE, 'left', condLabelW - 20);
      valueLines.forEach((line, k) => {
        if (k > 0) ensure(28 + 12);
        put(ctx!, line, M + condLabelW, y, fnt(400, 21), BW_INK, 'left', condValueW);
        y += lineOf(28);
      });
      y += gapOf(12);
    }
  }

  // ---- notes and the band's own text, written as the band wrote them
  const bandDisclaimer = quote.customDisclaimer?.trim() || settings.default_quote_disclaimer;
  const disclaimer = (!bandDisclaimer || bandDisclaimer === DEFAULT_QUOTE_DISCLAIMER ? tr(DEFAULT_QUOTE_DISCLAIMER) : bandDisclaimer).replace(
    /\{days\}/g,
    String(validityDays),
  );
  const textBlock = (label: string, body: string, max: number) => {
    if (!body.trim()) return;
    ensure(76);
    y += gapOf(18);
    put(ctx!, label.toUpperCase(), M, y, fnt(500, 18, MONO), MUTE);
    y += lineOf(28);
    ctx!.font = fnt(400, 20);
    for (const line of wrapTextLines(ctx!, body.trim(), WIDTH).slice(0, max)) {
      ensure(28);
      put(ctx!, line, M, y, fnt(400, 20), BW_INK);
      y += lineOf(27);
    }
  };
  textBlock(tr('Notes'), quote.clientNotes || '', 8);
  textBlock(tr('Terms'), disclaimer, 6);

  // ---- the signer: their signature image when they added one, never an imitation
  const signerName = settings.signer_name || bandName;
  const sigH = signatureImg && signatureImg.width > 0 && signatureImg.height > 0 ? 120 : 0;
  ensure(sigH + (tight ? 78 : 90));
  y += gapOf(26);
  const sigX = RIGHT - 480;
  if (sigH && signatureImg) {
    const r = Math.min(360 / signatureImg.width, 110 / signatureImg.height);
    ctx!.drawImage(signatureImg, sigX, y, signatureImg.width * r, signatureImg.height * r);
    y += sigH;
  }
  ctx!.fillStyle = BW_INK;
  ctx!.fillRect(sigX, y, 480, 2);
  put(ctx!, signerName, sigX, y + 14, fnt(700, 26), BW_INK, 'left', 480);
  if (settings.signer_role) put(ctx!, settings.signer_role, sigX, y + 50, fnt(400, 22), MUTE, 'left', 480);

  return { sheets, end: y };
};

/** Less than this on the last page is a leftover (the signature, a line or two of terms), not a page. */
const LEFTOVER = 200 + 420;

/** The quote's pages. A leftover comes back on the page before it, a little tighter; it doesn't fit: it takes the conditions and the terms with it. */
const renderQuoteSheets = (params: SingleQuotePageParams): Sheet[] => {
  const as = drawQuoteSheets(params);
  if (as.sheets.length < 2 || as.end > LEFTOVER) return as.sheets;
  const tight = drawQuoteSheets({ ...params, layout: 'tight' });
  if (tight.sheets.length < as.sheets.length) return tight.sheets;
  const together = drawQuoteSheets({ ...params, layout: 'together' });
  return together.sheets.length === as.sheets.length ? together.sheets : as.sheets;
};

/** Every page: a rule, the band and its tax ID, the page number, the BandWith mark (plans without branding). */
const drawFooters = (sheets: Sheet[], bandName: string, settings: BandPricingSettings, lang: Locale, mark: string | null) => {
  const tr = trIn(lang);
  const taxId = settings.tax_vat_id
    ? settings.country === 'US'
      ? tr('Tax ID: {id}', { id: settings.tax_vat_id })
      : tr('VAT / Tax ID: {id}', { id: settings.tax_vat_id })
    : '';
  const legal = [settings.bank_account_holder || bandName, taxId].filter(Boolean).join('  ·  ');
  sheets.forEach(({ ctx }, i) => {
    ctx.fillStyle = LINE;
    ctx.fillRect(M, FOOT_Y, WIDTH, 2);
    put(ctx, legal, M, FOOT_Y + 24, fnt(400, 19), FAINT, 'left', WIDTH / 2 - 40);
    put(ctx, tr('Page {n} of {total}', { n: i + 1, total: sheets.length }), RIGHT, FOOT_Y + 24, fnt(400, 19), FAINT, 'right');
    if (mark) {
      ctx.font = fnt(600, 18, MONO);
      const w = ctx.measureText(mark.toUpperCase()).width;
      const x = CANVAS_W / 2 - (w + 26) / 2;
      ctx.fillStyle = BW_LIME;
      ctx.fillRect(x, FOOT_Y + 27, 16, 16);
      put(ctx, mark.toUpperCase(), x + 26, FOOT_Y + 25, fnt(600, 18, MONO), MUTE);
    }
  });
};

interface ProposalSummaryPageParams {
  quote: Partial<Quote>;
  bandName: string;
  settings: BandPricingSettings;
  logoImg: HTMLImageElement | null;
  options: QuotePackageOption[];
  lang: Locale;
}

const renderProposalSummaryPage = (params: ProposalSummaryPageParams): Sheet[] => {
  const { quote, bandName, settings, logoImg, options, lang } = params;
  const theme = brandTheme(settings.brand_color);
  const tr = trIn(lang);
  const formatMoney = moneyIn(lang);
  const sheet = newSheet();
  const { ctx } = sheet;

  const sym = currencySymbol(quote.currency || settings.currency);
  const leftMargin = 140;
  const rightMargin = CANVAS_W - 140;
  const tableWidth = rightMargin - leftMargin;

  // 1. The band: its logo, or its name
  if (logoImg && logoImg.width > 0 && logoImg.height > 0) {
    const r = Math.min(380 / logoImg.width, 120 / logoImg.height);
    ctx.drawImage(logoImg, leftMargin, 120, logoImg.width * r, logoImg.height * r);
  } else {
    put(ctx, bandName || 'Band', leftMargin, 120, fnt(800, fitSize(ctx, bandName || 'Band', 800, 54, 30, 820)), BW_INK, 'left', 820);
  }

  // 2. Title: "Event Proposal Summary"
  ctx.fillStyle = '#111111';
  ctx.font = '700 46px \"Helvetica Neue\", Helvetica, Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(tr('Event Proposal Summary'), leftMargin, 340, tableWidth);
  // 245 (point 8): a PDF can't take an answer; the client chooses on the quote page.
  // No link here (176: a PDF never carries the client's token).
  ctx.font = fnt(400, 22);
  const chooseLines = wrapTextLines(ctx, tr('To choose, open the quote page {band} sent you: pick one option and accept it there.', { band: bandName || 'Band' }), tableWidth);
  chooseLines.slice(0, 2).forEach((l, i) => put(ctx, l, leftMargin, 408 + i * 30, fnt(400, 22), '#555555', 'left', tableWidth));

  // 3. Client & Event Date
  let y = 495;
  ctx.font = '700 22px "Helvetica Neue", Helvetica, Arial, sans-serif';
  ctx.fillStyle = '#555555';
  ctx.fillText(tr('Client:'), leftMargin, y, 310);
  ctx.font = '400 22px \"Helvetica Neue\", Helvetica, Arial, sans-serif';
  ctx.fillStyle = '#111111';
  ctx.fillText(quote.clientName || tr('Client TBD'), leftMargin + 330, y, tableWidth - 330);

  y += 38;
  ctx.font = '700 22px "Helvetica Neue", Helvetica, Arial, sans-serif';
  ctx.fillStyle = '#555555';
  ctx.fillText(tr('Event Date:'), leftMargin, y, 310);
  ctx.font = '400 22px \"Helvetica Neue\", Helvetica, Arial, sans-serif';
  ctx.fillStyle = '#111111';
  ctx.fillText((docDay(quote.eventDate) ? docDate(docDay(quote.eventDate)!, lang, { month: 'long', day: 'numeric', year: 'numeric' }) : tr('Date TBD')), leftMargin + 330, y, tableWidth - 330);

  // 4. Multi-Option Comparison Table
  y += 58;
  const labelColW = 325;
  const optCount = Math.max(1, options.length);
  const optColW = (tableWidth - labelColW) / optCount;

  // Header Row (Navy Blue #2b547e)
  const headerH = 56;
  ctx.fillStyle = theme.quote.bg;
  ctx.fillRect(leftMargin, y, tableWidth, headerH);

  ctx.fillStyle = theme.quote.fg;
  ctx.font = '700 22px "Helvetica Neue", Helvetica, Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(tr('Package Overview'), leftMargin + 14, y + 17, labelColW - 28);

  options.forEach((opt, idx) => {
    const colCenterX = leftMargin + labelColW + idx * optColW + optColW / 2;
    ctx.textAlign = 'center';
    ctx.fillText(builtinText(opt.label, lang), colCenterX, y + 17, optColW - 24);
  });
  ctx.textAlign = 'left';
  y += headerH;

  const drawCompRow = (
    label: string,
    values: string[],
    opts: {
      rowH?: number;
      bgColor?: string;
      labelBold?: boolean;
      valueFont?: string;
      valueColor?: string;
      topBorderColor?: string;
      bottomBorderColor?: string;
      borderWidth?: number;
    } = {}
  ) => {
    const rowH = opts.rowH || 48;
    if (opts.bgColor) {
      ctx.fillStyle = opts.bgColor;
      ctx.fillRect(leftMargin, y, tableWidth, rowH);
    }

    // Cell borders
    ctx.strokeStyle = '#d6d6d6';
    ctx.lineWidth = 1;
    ctx.strokeRect(leftMargin, y, labelColW, rowH);
    options.forEach((_, idx) => {
      ctx.strokeRect(leftMargin + labelColW + idx * optColW, y, optColW, rowH);
    });

    if (opts.topBorderColor) {
      ctx.strokeStyle = opts.topBorderColor;
      ctx.lineWidth = opts.borderWidth || 2.5;
      ctx.beginPath();
      ctx.moveTo(leftMargin, y);
      ctx.lineTo(rightMargin, y);
      ctx.stroke();
    }

    // Label
    ctx.fillStyle = '#111111';
    ctx.font = opts.labelBold
      ? '700 20px "Helvetica Neue", Helvetica, Arial, sans-serif'
      : '400 20px "Helvetica Neue", Helvetica, Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(label, leftMargin + 14, y + rowH / 2 - 10, labelColW - 28);

    // Option values
    ctx.fillStyle = opts.valueColor || '#111111';
    ctx.font = opts.valueFont || '400 20px \"Helvetica Neue\", Helvetica, Arial, sans-serif';
    ctx.textAlign = 'center';
    values.forEach((val, idx) => {
      const colCenterX = leftMargin + labelColW + idx * optColW + optColW / 2;
      const lines = wrapTextLines(ctx, val, optColW - 24);
      if (lines.length <= 1) {
        ctx.fillText(val, colCenterX, y + rowH / 2 - 10, optColW - 24);
      } else {
        ctx.fillText(lines[0], colCenterX, y + rowH / 2 - 22, optColW - 24);
        ctx.fillText(lines.slice(1).join(' '), colCenterX, y + rowH / 2 + 4, optColW - 24);
      }
    });
    ctx.textAlign = 'left';

    if (opts.bottomBorderColor) {
      ctx.strokeStyle = opts.bottomBorderColor;
      ctx.lineWidth = opts.borderWidth || 2.5;
      ctx.beginPath();
      ctx.moveTo(leftMargin, y + rowH);
      ctx.lineTo(rightMargin, y + rowH);
      ctx.stroke();
    }

    y += rowH;
  };

  drawCompRow(
    tr('Band Lineup'),
    options.map((o) => quoteLineupText(quote, lang, settings.core_members_count, o)),
    { rowH: 52, labelBold: true }
  );
  drawCompRow(
    tr('Instrumentation'),
    options.map((o) => clientInstrument(o.instrumentsSummary)),
    { rowH: 66, labelBold: true }
  );

  // Spacer gap between lineup & financials
  y += 22;

  // Run-4 #5: the rates as the quote keeps them (as on each option's page).
  const vatRate = roundPercent(quote.vatRate ?? settings.default_vat_rate ?? DEFAULT_VAT_RATE, 3);
  // Codex r7 #8: the deposit the quote really asks (none when it asks none), as on each option's page.
  const depositPct = quoteDepositPercent(quote, settings.default_deposit_rate ?? DEFAULT_DEPOSIT_RATE);

  drawCompRow(
    tr('Gross Fee'),
    options.map((o) => formatMoney(o.grossFee, sym)),
    { rowH: 46, labelBold: true }
  );
  drawCompRow(
    tr('Package Discount'),
    options.map((o) => (o.discountAmount > 0 ? `(${formatMoney(o.discountAmount, sym)})` : '—')),
    {
      rowH: 46,
      labelBold: true,
      valueColor: '#1e7e34',
      valueFont: '400 20px \"Helvetica Neue\", Helvetica, Arial, sans-serif',
    }
  );
  drawCompRow(
    tr('Net Subtotal'),
    options.map((o) => formatMoney(o.netSubtotal, sym)),
    { rowH: 46, labelBold: true }
  );
  const compTaxLabel = quoteTaxLabel(lang, { vatExempt: quote.vatExempt, reverseCharge: quote.reverseCharge, vatRate, currency: quote.currency }, settings.country);
  if (compTaxLabel) {
    drawCompRow(
      compTaxLabel,
      options.map((o) => formatMoney(o.vatAmount, sym)),
      { rowH: 46, labelBold: true }
    );
  }
  drawCompRow(
    tr('Total'),
    options.map((o) => formatMoney(o.totalWithVat, sym)),
    {
      rowH: 56,
      bgColor: theme.highlight,
      labelBold: true,
      valueFont: '700 23px "Helvetica Neue", Helvetica, Arial, sans-serif',
      topBorderColor: BW_INK,
      bottomBorderColor: BW_INK,
      borderWidth: 3,
    }
  );
  if (depositPct > 0) drawCompRow(
    tr('Advance Deposit ({percent}%)', { percent: depositPct }),
    options.map((o) => formatMoney(o.depositAmount, sym)),
    {
      rowH: 50,
      labelBold: false,
      bottomBorderColor: BW_INK,
      borderWidth: 2.5,
    }
  );

  // 5. Included Services & Terms of Agreement Table
  y += 28;
  const termsHeaderH = 48;
  ctx.fillStyle = SOFT;
  ctx.fillRect(leftMargin, y, tableWidth, termsHeaderH);
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 1;
  ctx.strokeRect(leftMargin, y, tableWidth, termsHeaderH);

  ctx.fillStyle = BW_INK;
  ctx.font = '700 20px "Helvetica Neue", Helvetica, Arial, sans-serif';
  ctx.fillText(tr('Included Services & Terms of Agreement'), leftMargin + 14, y + 14, tableWidth - 28);
  y += termsHeaderH;

  // Every option's sets, once when they are all the same.
  const setsLabel = [
    ...new Set(
      options.map((o) => {
        const { count, minutes } = quoteSets(quote, o);
        return tr('{count} dynamic sets of {minutes} minutes (or custom equivalent schedule)', { count, minutes });
      }),
    ),
  ].join(' / ');
  const guestsLabel = quote.guestCount || 150;
  const validityDays = quote.validityDays || settings.default_validity_days || 30;
  const bandTerms = quote.paymentTermsText || settings.default_payment_terms;
  // The built-in default follows the document language; terms the band wrote are used as written.
  // Codex r7 #8: the built-in text (30% / 70%) only when the quote asks 30%; otherwise
  // the terms follow its real deposit (or none). Terms the band wrote stay as written.
  // Codex r8 #9: with the built-in's own deadline (the balance on the event date) at any deposit.
  const builtIn = !bandTerms || bandTerms === DEFAULT_BAND_PRICING.default_payment_terms;
  const paymentTerms = !builtIn
    ? bandTerms
    : depositPct <= 0
      ? tr('No deposit; full payment due on the event date.')
      : depositPct === 30 && bandTerms
        ? tr(bandTerms)
        : tr('{deposit}% deposit upon booking; {balance}% balance due on event date.', { deposit: depositPct, balance: Math.round((100 - depositPct) * 100) / 100 });

  const travelSummary = pdfTravelTerms(quote, lang, sym);

  const contactLine = [
    settings.contact_email || quote.clientEmail || '',
    settings.website ? tr('Website: {url}', { url: settings.website }) : '',
    hasBankAccount(settings) && quote.showBankDetailsOnPdf !== false
      ? bankAccountLine(settings, lang)
      : '',
  ]
    .filter(Boolean)
    .join('          ');

  const termsRows = [
    {
      label: tr('Live Performance:'),
      value: setsLabel,
    },
    // Only when the quote has it: never promised on a quote without production.
    ...(hasProductionLine(quote)
      ? [{ label: tr('Audio & Production:'), value: tr('High-end sound system for up to {guests} guests and stage lighting', { guests: guestsLabel }) }]
      : []),
    { label: tr('Logistics & Travel:'), value: travelSummary },
    { label: tr('Payment Terms:'), value: paymentTerms },
    // 12-20 #127: cancellation, how to pay and the hotel the band chose.
    ...quoteConditionRows(quote, lang, (n) => formatMoney(n, sym)).map((r) => ({ label: tr('{label}:', { label: r.label }), value: r.value })),
    { label: tr('Date:'), value: docDate(docDay(quote.createdAt) ?? new Date(), lang) },
    { label: tr('Validity:'), value: tr('Quote valid for {days} days', { days: validityDays }) },
    { label: tr('Client:'), value: quote.clientName || tr('Client TBD') },
    { label: tr('Contact:'), value: contactLine || bandName },
  ];

  // Long values (the band's payment terms, its own cancellation text) wrap
  // inside the row, whole (review M4): what does not fit goes on to the next
  // page, under the table's header again. Never past the footer.
  const valueW = tableWidth - 335 - 14;
  const sheets = [sheet];
  let c = ctx;
  const nextPage = () => {
    const more = newSheet();
    sheets.push(more);
    c = more.ctx;
    y = 140;
    c.fillStyle = SOFT;
    c.fillRect(leftMargin, y, tableWidth, termsHeaderH);
    c.strokeStyle = LINE;
    c.lineWidth = 1;
    c.strokeRect(leftMargin, y, tableWidth, termsHeaderH);
    c.fillStyle = BW_INK;
    c.font = '700 20px "Helvetica Neue", Helvetica, Arial, sans-serif';
    c.fillText(tr('Included Services & Terms of Agreement'), leftMargin + 14, y + 14, tableWidth - 28);
    y += termsHeaderH;
  };
  for (const row of termsRows) {
    c.font = '400 18px "Helvetica Neue", Helvetica, Arial, sans-serif';
    const valueLines = wrapTextLines(c, row.value, valueW);
    for (const chunk of summaryRowChunks(valueLines.length, y, BOTTOM, 140 + termsHeaderH)) {
      if (chunk.newPage) nextPage();
      const lines = valueLines.slice(chunk.from, chunk.to);
      const rowH = 44 + Math.max(0, lines.length - 1) * 24;
      c.strokeStyle = '#d6d6d6';
      c.lineWidth = 1;
      c.strokeRect(leftMargin, y, tableWidth, rowH);

      if (chunk.from === 0) {
        c.fillStyle = '#444444';
        c.font = '700 18px "Helvetica Neue", Helvetica, Arial, sans-serif';
        c.fillText(row.label, leftMargin + 14, y + 13, 310);
      }

      c.fillStyle = '#222222';
      c.font = '400 18px "Helvetica Neue", Helvetica, Arial, sans-serif';
      lines.forEach((line, k) => c.fillText(line, leftMargin + 335, y + 13 + k * 24, valueW));
      y += rowH;
    }
  }

  return sheets;
};

/**
 * Review M4: how a row of `lines` lines of the summary's terms table is laid
 * out from `y`: the pieces that fit before `bottom`, each starting a new page
 * (at `top`) when the one before filled its page. A row of up to 3 lines is
 * not split (it moves whole); a longer one keeps at least 2 lines together.
 * Rows are 44 px high plus 24 px per extra line.
 */
export function summaryRowChunks(lines: number, y: number, bottom: number, top: number): { from: number; to: number; newPage: boolean }[] {
  const n = Math.max(1, lines);
  const fits = (at: number) => Math.floor((bottom - at - 44) / 24) + 1;
  const out: { from: number; to: number; newPage: boolean }[] = [];
  let at = y;
  let from = 0;
  while (from < n) {
    const left = n - from;
    const breaks = fits(at) < (left <= 3 ? left : 2);
    if (breaks) at = top;
    const take = Math.max(1, Math.min(left, fits(at)));
    out.push({ from, to: from + take, newPage: breaks });
    from += take;
    at += 44 + (take - 1) * 24;
  }
  return out;
}

/**
 * Packs JPEG pages into a multi-page PDF Blob; with `info`, a tagged one
 * (title, language, the text of each page) that screen readers can read.
 */
export const buildPdfBlobFromJpegDataUrls = (jpegDataUrls: string[], info: PdfDocInfo = {}): Blob =>
  buildTaggedPdf(jpegDataUrls, info);

/**
 * Generates the complete Event Quote PDF (1 page for single-option quotes, or N+1 pages for multi-option quotes with Proposal Summary).
 */
export async function generateQuotePdf(
  quote: Partial<Quote>,
  bandName: string,
  settings: BandPricingSettings,
  /** Language the client reads (default English, as before). */
  lang: Locale = 'en',
  /** Paid plans §4.3: the "Made with BandWith" mark (madeWithMark(plan)). */
  opts: {
    madeWith?: boolean;
    markedBy?: string | null;
    /** The client is asked about a change of what they accepted: there is a yes to give, whatever came in. */
    asking?: boolean;
  } = {},
): Promise<QuotePdfGenerationResult> {
  // Only the app language is loaded at startup; the client's may not be.
  await loadLocale(lang);
  // F1: an accepted quote says what came in, whoever makes the paper. Read here, so that none can forget it.
  const moneyRows = quote.id && String(quote.status || '').toUpperCase() === 'ACCEPTED' ? await (await import('./quoteMoneyRows')).readQuoteMoneyRows({ id: quote.id, convertedToEventId: quote.convertedToEventId }) : null;
  const mark = opts.madeWith ? translate(lang, 'Made with BandWith') : null;
  const [logoImg, signatureImg] = await Promise.all([
    loadImageSafe(settings.band_logo_url),
    loadImageSafe(settings.signature_url),
  ]);

  const sheets: Sheet[] = [];
  // Codex loop r3 #2: the rates as kept and the amounts from them (as the client's page).
  // An option with no deposit of its own asks the quote's, as on that page.
  const quoteDeposit = quoteDepositPercent(quote, settings.default_deposit_rate);
  const options = (quote.quoteOptions ?? []).map((o) =>
    normalizedQuoteOption({ ...o, depositPercentage: Number.isFinite(o.depositPercentage) ? o.depositPercentage : quoteDeposit }),
  );

  if (offersOptions(quote)) {
    // One quote per package option, then the summary that compares them.
    for (const opt of options) {
      sheets.push(...renderQuoteSheets({ quote, bandName, settings, logoImg, signatureImg, optionOverride: opt, lang }));
    }
    sheets.push(...renderProposalSummaryPage({ quote, bandName, settings, logoImg, options, lang }));
  } else {
    // 245: the option the client chose names the lineup (the quote's money is already that option's).
    const chosen = chosenOption(quote);
    sheets.push(...renderQuoteSheets({ quote, bandName, settings, logoImg, signatureImg, lang, chosen, markedBy: opts.markedBy, moneyRows, asking: opts.asking }));
  }
  drawFooters(sheets, bandName, settings, lang, mark);
  const pages: RenderedPage[] = sheets.map((s) => ({ dataUrl: s.canvas.toDataURL('image/jpeg', 0.94), text: s.text }));

  const pageDataUrls = pages.map((p) => p.dataUrl);
  const title = [translate(lang, 'Event Quote'), quote.quoteNumber, bandName, quote.clientName].filter(Boolean).join(' · ');
  const pdfBlob = buildPdfBlobFromJpegDataUrls(pageDataUrls, { title, lang, text: pages.map((p) => p.text) });
  const safeBand = readable(bandName || 'Band').replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeClient = readable(quote.clientName || 'Client').replace(/[^a-zA-Z0-9_-]/g, '_');
  const docWord = readable(translate(lang, 'Quote')).replace(/[^a-zA-Z0-9_-]/g, '');
  const fileName = `${docWord || 'Quote'}_${safeBand}_${safeClient}.pdf`;
  const pdfFile = new File([pdfBlob], fileName, { type: 'application/pdf' });

  return {
    pdfBlob,
    pdfFile,
    pageDataUrls,
    fileName,
    moneyRows,
  };
}

/** 16 random bytes as hex (32 chars) so shared PDF URLs cannot be guessed. */
const randomHexToken = (bytes = 16): string => {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
};

/**
 * Uploads the generated PDF to the Supabase Storage `quotes` bucket and returns a public share URL.
 * The path is `quotes/<bandId>/<quoteNumber>_<randomToken>_<fileName>`: the folder layout is what the
 * storage RLS checks (folder[1] = 'quotes', folder[2] = bandId, uploader must be an active band admin),
 * and the random token makes the public URL unguessable. There is deliberately no fallback bucket.
 */
export async function uploadQuotePdfForSharing(
  bandId: string,
  quoteNumber: string,
  pdfBlob: Blob,
  fileName: string
): Promise<string | null> {
  if (!bandId || bandId === 'default') return null;
  const safeNum = (quoteNumber || `Q-${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '_');
  const storagePath = `quotes/${bandId}/${safeNum}_${randomHexToken()}_${fileName}`;

  try {
    const { error: qErr } = await supabase.storage
      .from('quotes')
      .upload(storagePath, pdfBlob, { contentType: 'application/pdf', upsert: false });

    if (!qErr) {
      const { data } = supabase.storage.from('quotes').getPublicUrl(storagePath);
      if (data?.publicUrl) return data.publicUrl;
    } else {
      console.warn('[QuotePDF] Could not upload PDF to the quotes bucket:', qErr);
    }
  } catch (err) {
    console.warn('[QuotePDF] Could not upload PDF to storage bucket:', err);
  }
  return null;
}
