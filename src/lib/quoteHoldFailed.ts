/**
 * What a quote's date on hold still owes, on this device: one entry per account
 * (`bw:quote-hold:<user id>`, ids and flags only). Kept on sign-out, as a gig left behind would
 * otherwise stay on the band's calendar for good; erased with the account.
 *
 * Per quote:
 * - `failed`: review 12-20 (3) M3. The date could not be held (the gig was not made), so the quote's
 *   next save tries again even after Quotes, or the app, was closed and opened. Review (4) M2: set
 *   ONLY for a failed creation, never for a failed sync of an event that exists. Cleared once the
 *   date is held, when there is nothing to hold, and when the quote is deleted.
 * - `lineup`: the date is held, but the quote's musicians could not be put on the gig.
 *
 * `tries`: every gig on hold being made, kept from before it is sent until a quote points at it. One
 * that no quote came for (its reply was lost, the save failed, the app was closed) is taken off the
 * calendar by quoteSaveSteps' sweepHolds. A try is never used again: the next one makes its own gig.
 */
interface QuoteHold {
  failed?: boolean;
  lineup?: boolean;
}

/** `at`: when it was sent. `who`: the lineup it was made for. */
export interface HoldTry {
  at: number;
  who: string[];
}

interface Kept {
  quotes: Record<string, QuoteHold>;
  tries: Record<string, HoldTry>;
}

export const QUOTE_HOLD_PREFIX = 'bw:quote-hold:';
let owner = 'me';
/** The account signed in: what is kept is only its own. */
export const setQuoteHoldOwner = (userId: string): void => {
  owner = userId;
};
const key = () => `${QUOTE_HOLD_PREFIX}${owner}`;

const read = (): Kept => {
  try {
    const kept = JSON.parse(localStorage.getItem(key()) || '{}') as Partial<Kept> | null;
    return { quotes: kept?.quotes ?? {}, tries: kept?.tries ?? {} };
  } catch {
    return { quotes: {}, tries: {} };
  }
};
const change = (edit: (kept: Kept) => void): void => {
  try {
    const kept = read();
    edit(kept);
    if (Object.keys(kept.quotes).length + Object.keys(kept.tries).length === 0) localStorage.removeItem(key());
    else localStorage.setItem(key(), JSON.stringify(kept));
  } catch {
    /* storage unavailable */
  }
};
const setQuote = (quoteId: string, patch: QuoteHold): void =>
  change((kept) => {
    const next: QuoteHold = { ...kept.quotes[quoteId], ...patch };
    if (next.failed || next.lineup) kept.quotes[quoteId] = next;
    else delete kept.quotes[quoteId];
  });

export const markQuoteHoldFailed = (quoteId: string | null | undefined): void => {
  if (quoteId) setQuote(quoteId, { failed: true });
};

export const clearQuoteHoldFailed = (quoteId: string | null | undefined): void => {
  if (quoteId) setQuote(quoteId, { failed: false });
};

export const quoteHoldFailed = (quoteId: string | null | undefined): boolean => !!quoteId && !!read().quotes[quoteId]?.failed;

export const markLineupOwed = (quoteId: string): void => setQuote(quoteId, { lineup: true });
export const clearLineupOwed = (quoteId: string): void => setQuote(quoteId, { lineup: false });
export const lineupOwed = (quoteId: string): boolean => !!read().quotes[quoteId]?.lineup;
export const quotesOwingLineup = (): string[] => Object.entries(read().quotes).flatMap(([id, q]) => (q.lineup ? [id] : []));

/**
 * Review (4) M3: a dated quote saved without its gig on hold (the event was not made) is
 * remembered, so its next save holds the date. Returns true when it marked.
 */
export const markHoldIfEventMissing = (
  quoteId: string | null | undefined,
  state: { createdEventId?: string | null; quoteEventId?: string | null; eventDate?: string | null },
): boolean => {
  if (state.createdEventId || state.quoteEventId || !state.eventDate) return false;
  markQuoteHoldFailed(quoteId);
  return !!quoteId;
};

export const holdTries = (): [eventId: string, HoldTry][] => Object.entries(read().tries);
export const keepHoldTry = (eventId: string, who: string[]): void =>
  change((kept) => {
    kept.tries[eventId] = { at: Date.now(), who };
  });
export const forgetHoldTry = (eventId: string): void =>
  change((kept) => {
    delete kept.tries[eventId];
  });

/** An owed lineup not added because the gig, still on hold, has one done by hand: some of the quote's musicians are not on it. */
export const LINEUP_BY_HAND = new Error('The gig has a lineup done by hand, without some of the quote’s musicians');
