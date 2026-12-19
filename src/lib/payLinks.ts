/**
 * "Pay" (M1): what the app does for each payout method. BandWith never moves
 * money: it opens the member's own payment link with the amount and the
 * note already in it, or copies their details, and the admin pays in their
 * own app. Pure.
 *
 *   open    PayPal (paypal.me/<user>/<amount>), Venmo, Cash App, UPI: a link
 *           with the amount (and the note where the service takes one);
 *           Revolut and Wise: the member's link, the amount copied next to
 *           it (their personal links take no documented amount).
 *   copy    Zelle, IBAN / instant transfer, Bizum, Satispay, Interac, PayID,
 *           Other: the recipient is copied, the amount one tap away.
 *   manual  cash and check: marked by hand.
 */
import type { PayoutMethod } from '@/lib/payouts';

export type PayWay = 'open' | 'copy' | 'manual';

const OPEN: readonly PayoutMethod[] = ['paypal', 'venmo', 'cashapp', 'revolut', 'wise', 'upi'];
const MANUAL: readonly PayoutMethod[] = ['cash', 'check'];

export const payWay = (method: PayoutMethod): PayWay => (MANUAL.includes(method) ? 'manual' : OPEN.includes(method) ? 'open' : 'copy');

/** Methods that need a handle to be a preference (cash and check need none). */
export const needsHandle = (method: PayoutMethod): boolean => !MANUAL.includes(method);
export const PAYOUT_HANDLE_MAX = 140;

/** "<event> · <date>" */
export const payNote = (eventTitle: string | null | undefined, dateLabel: string | null | undefined): string =>
  [(eventTitle || '').trim(), (dateLabel || '').trim()].filter(Boolean).join(' · ');

/** The amount as payment links take it: no symbol, a point, cents only when there are some. */
export const payAmount = (amount: number): string => {
  const cents = Math.round((Number(amount) || 0) * 100);
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
};

const stripUrl = (v: string, hosts: RegExp): string => v.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(hosts, '');
/** The first run of characters a user name may have: nothing after it reaches the link. */
const userName = (v: string): string => (v.match(/^[A-Za-z0-9._-]+/) || [''])[0];

/** The handle as the member meant it: without the link, "@" or "$" people paste around it. */
export function cleanHandle(method: PayoutMethod, raw: string | null | undefined): string {
  const v = (raw || '').trim();
  if (!v) return '';
  switch (method) {
    case 'paypal':
      // An email is a PayPal recipient too: kept as it is (no paypal.me link for it).
      if (/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(v)) return v;
      return userName(stripUrl(v, /^paypal\.me\//i).replace(/^@/, ''));
    case 'venmo':
      return userName(stripUrl(v, /^(account\.)?venmo\.com\/(u\/)?/i).replace(/^@/, ''));
    case 'cashapp':
      return userName(stripUrl(v, /^cash\.app\//i).replace(/^\$/, ''));
    case 'revolut':
      return userName(stripUrl(v, /^revolut\.me\//i).replace(/^@/, ''));
    case 'wise':
      return userName(stripUrl(v, /^wise\.com\/pay\/me\//i).replace(/^@/, ''));
    default:
      return v.slice(0, PAYOUT_HANDLE_MAX);
  }
}

export interface PayRequest {
  method: PayoutMethod;
  handle: string | null | undefined;
  amount: number;
  /** ISO code of the gig's currency, when known. */
  currency?: string | null;
  note: string;
}

export interface PayAction {
  way: PayWay;
  /** open: the link. */
  url?: string;
  /** open and copy: who is paid, cleaned; what "Copy and pay" copies. */
  recipient?: string;
  /** open: the link carries no amount; copy it for the admin. */
  copyAmount?: true;
  /**
   * copy: the service pays only in this currency and the payout is in another
   * (Venmo and Cash App: USD; UPI: INR). No link with an amount is offered.
   */
  onlyIn?: 'USD' | 'INR';
}

/** The one currency a service's links pay in (simulator gate 12-18 #1). */
const ONLY_IN: Partial<Record<PayoutMethod, 'USD' | 'INR'>> = { venmo: 'USD', cashapp: 'USD', upi: 'INR' };

/** What "Pay" does for this member. No usable handle: marked by hand. */
export function payAction(req: PayRequest): PayAction {
  const way = payWay(req.method);
  const recipient = way === 'manual' ? '' : cleanHandle(req.method, req.handle);
  if (!recipient) return { way: 'manual' };
  if (way === 'copy') return { way: 'copy', recipient };
  const amount = payAmount(req.amount);
  const user = encodeURIComponent(recipient);
  const cur = /^[A-Za-z]{3}$/.test(req.currency || '') ? (req.currency as string).toUpperCase() : '';
  // A £325 payout must never open as a $325 Venmo request: the handle is copied instead.
  const onlyIn = ONLY_IN[req.method];
  if (onlyIn && cur && cur !== onlyIn) return { way: 'copy', recipient, onlyIn };
  switch (req.method) {
    case 'paypal':
      if (recipient.includes('@')) return { way: 'copy', recipient };
      return { way: 'open', url: `https://paypal.me/${user}/${amount}${cur}`, recipient };
    case 'venmo': {
      const q = new URLSearchParams({ txn: 'pay', audience: 'private', recipients: recipient, amount, note: req.note });
      return { way: 'open', url: `https://venmo.com/?${q.toString()}`, recipient };
    }
    case 'cashapp':
      return { way: 'open', url: `https://cash.app/$${user}/${amount}`, recipient };
    case 'upi': {
      const q = new URLSearchParams({ pa: recipient, am: amount, tn: req.note });
      if (cur === 'INR') q.set('cu', 'INR');
      return { way: 'open', url: `upi://pay?${q.toString()}`, recipient };
    }
    case 'revolut':
      return { way: 'open', url: `https://revolut.me/${user}`, recipient, copyAmount: true };
    case 'wise':
      return { way: 'open', url: `https://wise.com/pay/me/${user}`, recipient, copyAmount: true };
    default:
      return { way: 'copy', recipient };
  }
}
