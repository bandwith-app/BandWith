/**
 * Something of a quote moved on the server from this device: its client's page (sent, answered, turned off, the balance)
 * or its gig (confirmed, back on hold, the deposit). Said by the service that wrote it, so every screen's action counts:
 * the Quotes list and Home's "Your turn" read again where each quote stands (useQuoteSignals).
 */
export const QUOTE_CHANGED = 'bw:quote-changed';

/** Says it if the write went through, and gives back its answer. */
export const quoteChanged = <R extends { error?: unknown } | null | undefined>(answer: R): R => {
  if (typeof window !== 'undefined' && !answer?.error) window.dispatchEvent(new Event(QUOTE_CHANGED));
  return answer;
};
