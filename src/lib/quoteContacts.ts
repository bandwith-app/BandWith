/**
 * Ninth walk F3 and the review of 2.1: how to reach the client, on the gig a
 * quote writes. What came from the quote follows the quote, also to empty;
 * what the band typed or emptied on the gig stays.
 */
import { getEventPrivate } from '@/lib/services/eventPrivate';
import type { Quote as AppQuote } from '@/app/data/quotes';

export type Reach = Partial<Pick<AppQuote, 'clientEmail' | 'clientPhone' | 'clientCompany'>>;
type Col = 'client_email' | 'client_phone' | 'client_company';
type Contacts = Partial<Record<Col, string>>;
const COLS: Col[] = ['client_email', 'client_phone', 'client_company'];

/** What the quote says, only that: a new gig starts with it. */
export const contactOfQuote = (q: Reach): Contacts =>
  Object.fromEntries(
    Object.entries({ client_email: q.clientEmail?.trim(), client_phone: q.clientPhone?.trim(), client_company: q.clientCompany?.trim() }).filter(([, v]) => v),
  );

// What the quote said before each save that has not reached its gig (no signal, a failed write).
const key = (quoteId: string) => `bw:quote-contacts:${quoteId}`;
const read = (quoteId: string): Contacts[] => {
  try {
    const list = JSON.parse(localStorage.getItem(key(quoteId)) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};

/**
 * The columns to write with a change of the quote over its gig, and `done` for
 * once they are written. `before`: the quote as it was. Throws when the gig's
 * own can't be read: nothing is written blind.
 */
export async function contactsOverGig(eventId: string, quoteId: string, q: Reach, before?: Reach | null): Promise<{ patch: Partial<Record<Col, string | null>>; done: () => void }> {
  const done = () => {
    try {
      localStorage.removeItem(key(quoteId));
    } catch {
      /* nothing kept */
    }
  };
  const now = contactOfQuote(q);
  const earlier = [...read(quoteId), ...(before ? [contactOfQuote(before)] : [])];
  if (!Object.keys(now).length && !earlier.some((e) => Object.keys(e).length)) return { patch: {}, done };
  try {
    if (earlier.length) localStorage.setItem(key(quoteId), JSON.stringify(earlier.slice(-10)));
  } catch {
    /* the next save knows only the quote before it */
  }
  const { data, error } = await getEventPrivate([eventId]);
  if (error) throw error;
  const gig = data[0]?.private ?? {};
  const patch: Partial<Record<Col, string | null>> = {};
  for (const col of COLS) {
    const own = String(gig[col] ?? '').trim();
    const next = now[col] ?? '';
    if (own) {
      // From the quote: it follows it. Anything else was typed on the gig.
      if (own !== next && earlier.some((e) => e[col] === own)) patch[col] = next || null;
      // Empty on the gig: filled only by what is new on the quote, so what was emptied there stays empty.
    } else if (next && (!earlier.length || next !== (earlier[0][col] ?? ''))) patch[col] = next;
  }
  return { patch, done };
}
