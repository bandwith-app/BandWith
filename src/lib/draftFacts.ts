/**
 * A message kept on the device was written from facts (an amount, a day) that can change before it is
 * opened again: a payment recorded meanwhile, a gig moved. The person's words stay; the old facts in
 * them become the new ones, and it is said.
 */
export type DraftFacts = Record<string, string>;

export interface KeptMessage {
  text: string;
  /** What it was written from. */
  facts: DraftFacts;
  /** The language it was written in (a client's). */
  lang?: string;
}

/** `updated`: the old facts were in the text and are the new ones now. `check`: something changed that the text says in other words. */
export type DraftNews = 'updated' | 'check' | null;

/** `from` as a whole word or amount: "$1,200" is not the start of "$1,200.50", "Al" is not in "also". No lookbehind: iOS 15 can't read it. */
const swap = (text: string, from: string, to: string): string => {
  const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text.replace(new RegExp(`(^|[^\\p{L}\\p{N}])(${escaped})(?![\\p{L}\\p{N}]|[.,]\\d)`, 'gu'), (_all, before: string) => before + to);
};

/** `must`: the facts a message can't be wrong about; one not found in the text is the person's to check. */
export function refreshMessage(kept: KeptMessage, now: DraftFacts, must: readonly string[]): { text: string; news: DraftNews } {
  let text = kept.text;
  let news: DraftNews = null;
  for (const [key, to] of Object.entries(now)) {
    const from = kept.facts[key];
    if (from === to) continue;
    const next = from ? swap(text, from, to) : text;
    if (next !== text) news ??= 'updated';
    else if (must.includes(key) && swap(text, to, '') === text) news = 'check';
    text = next;
  }
  return { text, news };
}
