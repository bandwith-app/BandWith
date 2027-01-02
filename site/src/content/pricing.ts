/**
 * /pricing/: Free, Pro and Bandleader (docs/plans/paid-plans.md §0, the owner's
 * decision of 2026-12-05). Rendered at build time (<!--@pricing-page-->,
 * content/pricingRender.ts); Italian and Spanish come from the dictionaries
 * like every other page.
 *
 * Every amount and every limit value the page shows is in FIGURES and nowhere
 * else, so where they come from can change in one place. The limit values come
 * from ./limits.ts (no amounts there), which the app's demo reads too. The server's
 * plan_limits rows and Paddle's prices are what the app enforces and charges;
 * this page only describes them.
 *
 * Rules: the principle first (free to play; you pay when you work with clients, or want the click apart); members and
 * deputies never pay; Bandleader only for a person who runs two or more bands;
 * nothing is ever deleted going back to Free; no device brand names (phone,
 * tablet, computer).
 */
import type { QA } from './answers';
import { LIMITS } from './limits';

/** What the page shows. Amounts in US dollars (the translator writes them each language's way). */
export const FIGURES = {
  pro: { month: '$14.99', year: '$149' },
  bandleader: { month: '$24.99', year: '$249', bands: LIMITS.bandleaderBands },
  founding: { pro: { month: '$8.99', year: '$89' }, bandleader: { month: '$14.99', year: '$149' }, months: LIMITS.foundingMonths },
  trialDays: LIMITS.trialDays,
  free: { price: '$0', ...LIMITS.free },
  pro_: LIMITS.pro,
} as const;

export type Plan = {
  id: 'free' | 'pro' | 'bandleader';
  name: string;
  /** Who it is for, in one line. */
  who: string;
  /** Free: one amount and its period. A paid plan: its monthly and yearly amounts (the switch shows one). */
  cost: { amount: string; per: string } | { month: string; year: string };
  /** Under the price. */
  unit: string;
  /** What it gives, in order. */
  facts: string[];
  /** Small print under the facts. */
  note?: string;
};

const amount = (s: string) => Number(s.replace(/[$,]/g, ''));

/** A yearly amount as a month of it, in dollars with cents (149 a year → 12.42 a month). */
export const perMonth = (year: string) => '$' + (amount(year) / 12).toFixed(2);

/**
 * What paying yearly saves on the paid plans, in whole percent: the smaller of
 * Pro's and Bandleader's, so the switch never promises more than a plan gives.
 */
export function yearlySaving(): number {
  return Math.min(
    ...[FIGURES.pro, FIGURES.bandleader].map((p) => Math.round((1 - amount(p.year) / (amount(p.month) * 12)) * 100)),
  );
}

/** The paid plans' buttons, on sale since January 1, 2027. A plan is the band's: it is chosen in the app, on the band's Plan page, so both buttons lead there. */
export const PAID_START = {
  pro: { button: `Try Pro free for ${FIGURES.trialDays} days`, help: 'Sign up, create your band and open Plan in the app. No card for the trial.' },
  bandleader: { button: 'Start free', help: 'Once you’re an admin of two bands, choose Bandleader in the app, on the Plan page.' },
} as const;

const F = FIGURES;

export const PLANS: Plan[] = [
  {
    id: 'free',
    name: 'Free',
    who: 'For every band that rehearses, plays its dates and keeps its books.',
    cost: { amount: F.free.price, per: 'forever' },
    unit: 'Everything you need to play',
    facts: [
      'Songs, lyrics, chords, setlists and rehearsals, no limit',
      'Live, Playback and offline packs, with your backing tracks as they are',
      'Members and subs, no limit',
      'Fees, money overview, exports and the year-end pack, complete',
      `${F.free.clientEvents} new client event a month, from quote to receipt`,
      `${F.free.admins} admin and ${F.free.storage} of storage per band`,
      `Money charts for the last ${F.free.chartDays} days`,
      '“Made with BandWith” on what clients and venues see',
    ],
  },
  {
    id: 'pro',
    name: 'Pro',
    who: 'For the band that works with clients every month.',
    cost: { month: F.pro.month, year: F.pro.year },
    unit: 'Per band. Paid by one person, used by the whole band',
    facts: [
      'Everything in Free',
      'Unlimited client events: quotes, contracts, balances, invoices and receipts',
      'Backing track on the left, click on the right',
      'No “Made with BandWith” on what clients and venues see',
      `Up to ${F.pro_.admins} admins`,
      `${F.pro_.storage} of storage`,
      'The full history of your money charts',
      'Priority email support',
    ],
    note: `Try it ${F.trialDays} days, no card. Yearly is about two months free.`,
  },
  {
    id: 'bandleader',
    name: 'Bandleader',
    who: 'For the person who runs two or more bands.',
    cost: { month: F.bandleader.month, year: F.bandleader.year },
    unit: `Pro on up to ${F.bandleader.bands} bands, one payment`,
    facts: [
      'Pro on every band you run as an admin',
      'Each band keeps its own brand, songs, documents, admins and storage',
      'Costs less than separate Pro plans from the second band',
      'The other admins of your bands never pay',
      'Stop anytime: you choose which band keeps Pro',
    ],
    note: 'Offered once you’re an admin of at least two bands. With one band, Pro is the plan.',
  },
];

/** What no plan ever limits. */
export const NEVER_PAID: { name: string; line: string }[] = [
  { name: 'Music', line: 'Songs, lyrics, chords, imports, setlists and rehearsals.' },
  { name: 'The stage', line: 'Live, Playback, the beat light, offline packs. Playing a backing track as it is stays free. No plan message ever shows on stage or in a rehearsal.' },
  { name: 'People', line: 'Members and subs. The fourth sub is there the day someone is sick.' },
  { name: 'Money', line: 'Fees, who owes what, exports, the year-end pack and the W-9s. Nobody pays to see their own money.' },
  { name: 'The calendar', line: 'Gigs, availability, conflicts, polls, chat, riders and stage plots.' },
];

/** The comparison table: [row, free, pro, bandleader]. */
export const COMPARE: [string, string, string, string][] = [
  ['Songs, setlists, rehearsals, Live', 'No limit', 'No limit', 'No limit'],
  ['Backing track on the left, click on the right', 'No', 'Yes', 'Yes'],
  ['Members and subs', 'No limit', 'No limit', 'No limit'],
  ['Money data, exports, year-end pack', 'Complete', 'Complete', 'Complete'],
  ['Client events (quote to receipt)', `${F.free.clientEvents} new a month`, 'Unlimited', 'Unlimited, on every band'],
  ['Drafts and previews', 'No limit', 'No limit', 'No limit'],
  ['Your logo, signature and colors', 'Included', 'Included', 'Included'],
  ['“Made with BandWith” on documents', 'Yes', 'No', 'No'],
  ['Admins per band', `${F.free.admins}`, `Up to ${F.pro_.admins}`, `Up to ${F.pro_.admins}`],
  ['Storage per band', F.free.storage, F.pro_.storage, F.pro_.storage],
  ['Money charts', `Last ${F.free.chartDays} days`, 'Full history', 'Full history'],
  ['Bands', `${F.free.bandsAsAdmin} Free bands as admin`, '1', `Up to ${F.bandleader.bands}`],
  ['Support', 'Email', 'Priority email', 'Priority email'],
  ['Free trial', '—', `${F.trialDays} days, no card`, '—'],
];

/** Founding bands (§0.4): right after the cards, on the same Monthly / Yearly switch. */
export const FOUNDING = {
  who: 'A band that created at least one rehearsal or gig before January 1, 2027 is a founding band. No minimum number of members.',
  /** The three steps, [when, what]. */
  steps: [
    ['From January 1, 2027', `${F.founding.months} months of Pro, free, until March 31, 2027.`],
    [`Within ${F.founding.months} months`, `Choose Pro or Bandleader within those ${F.founding.months} months. The first payment is the day you subscribe.`],
    ['While you’re subscribed', 'The founding price stays as long as the subscription is active.'],
  ] as [string, string][],
  keep: 'Switching between monthly and yearly keeps it. Going back to Free ends it.',
};

/** How paying works (Terms §6: no prices there, they live here and at checkout). */
export const BILLING: string[] = [
  'Payments on the web are handled by Paddle, our reseller and Merchant of Record. In the phone and tablet apps, by the App Store or Google Play.',
  'Prices are in US dollars. Taxes, where they apply, are shown before you pay.',
  'Cancel anytime, in one step. The plan runs to the end of the period you paid for. The day it renews is always in the app, on your plan’s page.',
  'Going back to Free deletes nothing: everything stays readable and editable; only adding past a limit stops.',
];

/** The plans' questions (also on /faq/, which carries their FAQPage markup). No prices, like every answer. */
export const PLAN_ANSWERS: QA[] = [
  {
    q: 'What counts as a client event in BandWith?',
    a: 'A client event is one gig you work on with a client. It counts once, in the month its first quote or contract reaches the client. Revisions, reminders, the contract after the quote, the balance request, the invoice and the receipt of the same gig never count again. Drafts, previews, riders and venue pages never count.',
  },
  {
    q: 'Who pays for BandWith: the band or each musician?',
    a: 'The band. One person pays for a band’s plan, usually the bandleader, and the whole band uses it. Members and subs never pay and never see prices: when something needs Pro, they see “Ask your band admin”.',
  },
  {
    q: 'What happens to our data if we go back to the Free plan?',
    a: 'Nothing is deleted. Songs, setlists, files, documents and money data stay readable and editable, offline packs stay, and documents already sent keep the look they were sent with. Only adding past a Free limit stops, such as a second new client event in the month.',
  },
  {
    q: 'What is the Bandleader plan?',
    a: 'Bandleader is one subscription that gives Pro to several bands the same person runs as an admin. It is offered only to people who are admins of at least two bands, and it always costs less than separate Pro plans. Each band keeps its own brand, songs, documents and storage.',
  },
  {
    q: 'Can I cancel a BandWith plan anytime?',
    a: 'Yes, in one step, from the web or from the store you bought it in. The plan runs to the end of the period you paid for, then the band goes back to Free with nothing deleted. The day it renews is always in the app, on your plan’s page.',
  },
];
