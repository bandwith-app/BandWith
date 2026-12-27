/**
 * Money news an admin should not miss (partner feedback 12-02, #1): a client
 * accepted a quote. On the next open of the app it gets a card of its own, once:
 * what happened, how much, and the next step. News with nothing to do (the client
 * opened the quote, a message, 2.0: a payment another admin recorded) is in the
 * inbox only.
 *
 * "Once" is per person and device: the ids shown are kept in localStorage,
 * so the card never comes back, read or not. Opening it in the inbox first
 * also counts; seeing it go by in the list does not.
 */
import type { Notification } from '@/lib/services/notifications';
import { notificationBandId } from '@/lib/notificationRouting';
import { t } from '@/lib/i18n';

export const FINANCE_ATTENTION_TYPES = ['quote_accepted'] as const;

/** Older news is left to the inbox: the card is about what just happened. */
export const FINANCE_ATTENTION_MAX_AGE_DAYS = 30;

/** Rows the summary card lists before "+N more in your inbox". */
export const FINANCE_ATTENTION_MAX_ROWS = 4;

const SEEN_CAP = 200;
const seenKey = (userId: string) => `bw.financeSeen.${userId}`;

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;
const store = (): Storage | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
};

export function readFinanceSeen(userId: string, s: Storage | null = store()): Set<string> {
  try {
    const raw = s?.getItem(seenKey(userId));
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return new Set(Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

export function markFinanceSeen(userId: string, ids: string[], s: Storage | null = store()): void {
  if (!ids.length) return;
  const seen = [...readFinanceSeen(userId, s)].filter((id) => !ids.includes(id));
  try {
    s?.setItem(seenKey(userId), JSON.stringify([...seen, ...ids].slice(-SEEN_CAP)));
  } catch {
    /* storage full or off: worst case the card shows once more */
  }
}

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

/** Is this one of the money events that get the card (for this admin)? */
export function isFinanceAttention(
  n: Notification,
  isAdminOfBand: (bandId?: string | null) => boolean,
  now = Date.now(),
): boolean {
  if (n.read || !(FINANCE_ATTENTION_TYPES as readonly string[]).includes(n.type)) return false;
  if (!isAdminOfBand(notificationBandId(n))) return false;
  const at = Date.parse(n.created_at);
  if (Number.isFinite(at) && now - at > FINANCE_ATTENTION_MAX_AGE_DAYS * 86_400_000) return false;
  return true;
}

/** The cards still to show, newest first. */
export function pendingFinanceAttention(
  list: Notification[] | null | undefined,
  opts: { userId?: string | null; isAdminOfBand: (bandId?: string | null) => boolean; seen?: Set<string>; now?: number },
): Notification[] {
  if (!list?.length || !opts.userId) return [];
  const seen = opts.seen ?? readFinanceSeen(opts.userId);
  return list
    .filter((n) => !seen.has(n.id) && isFinanceAttention(n, opts.isAdminOfBand, opts.now))
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}

export interface FinanceAttentionView {
  /** Small label above: QUOTE ACCEPTED. */
  eyebrow: string;
  /** What happened, in words: "Pinuccio accepted the quote". */
  headline: string;
  /** The money, as the client saw it ("€302.50"), when known. */
  amount?: string;
  /** Which gig / quote: "Wedding Rossi · Q-2026-0014". */
  context?: string;
  /** The next step's button. */
  cta: string;
}

/** What the card says for one notification (in the app's language). */
export function financeAttentionView(n: Notification): FinanceAttentionView {
  const data = (n.data || {}) as Record<string, unknown>;
  const name = str(data.accepted_name);
  // Server body: "Wedding Rossi · €302.50"; data.total is the same label.
  const bodyParts = (n.body || '').split(' · ');
  const amount = str(data.total) ?? (bodyParts.length > 1 ? str(bodyParts[bodyParts.length - 1]) : undefined);
  const title = str(data.eventTitle) ?? (bodyParts.length > 1 ? str(bodyParts.slice(0, -1).join(' · ')) : str(n.body));
  const ref = str(data.ref);
  return {
    eyebrow: t('QUOTE ACCEPTED'),
    headline: name ? t('{name} accepted the quote', { name }) : t('The client accepted the quote'),
    amount,
    context: [title, ref].filter(Boolean).join(' · ') || undefined,
    cta: t('Open the quote'),
  };
}
