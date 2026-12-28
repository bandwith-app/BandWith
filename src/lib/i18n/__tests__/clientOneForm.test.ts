import { describe, expect, it } from 'vitest';
import { CONTRACT_EMAIL_STRINGS } from '../../../../supabase/functions/_shared/contract-email';
import { QUOTE_BALANCE_STRINGS, QUOTE_EMAIL_STRINGS } from '../../../../supabase/functions/_shared/quote-email-strings';
import { QUOTE_STRINGS } from '@/quote/strings';
import { CONTRACT_STRINGS } from '@/contract/strings';
import { RIDER_STRINGS } from '@/rider/strings';
import { loadLocale, translate, type Locale } from '../index';

/**
 * F6 (Dec 28): a client was "du" on the page, "ihr" in its payment part and "Sie" in the email. One way per
 * language, on every page, email, message and PDF a client reads: du, tu, tú, vous, você.
 */
const NEVER: Partial<Record<Locale, RegExp>> = {
  de: /\b(Ihnen|Ihr|Ihre[mnrs]?|euch|eure[mnrs]?|Gebt|Schreibt)\b|\b\w+en Sie\b|\b(dass|wie|wenn) (Sie|ihr)\b|\b\w+t ihr\b/,
  it: /\b(vostr[aeio]|avete|potete|trovate|usate|ricevete|incollate|Gentile|Lei|vi (ha|ricordiamo|preghiamo|contatterà|chiede))(?!\p{L})/u,
  es: /\b(usted|ustedes|vosotros|vuestr\w+|habéis|podéis|aceptara|Le parece)(?!\p{L})/u,
  fr: /(?<!\p{L})(tu|te|toi|ton|ta|tes)(?!\p{L})/iu,
  pt: /(?<!\p{L})(tu|teu|tua|vocês)(?!\p{L})/iu,
};

/** What the app writes for a client, in the client's language. */
const MESSAGES = [
  'We answered your message about {event}. You can read it and write back here:',
  'Read it and download the PDF here: {url}',
  'Hi {name},',
  'Hi there,',
  'Hi,',
  'Please let us know if you have any questions or would like to tailor the package!',
  'Let us know if anything needs adjusting.',
  'Please review it and send it back signed.',
  'Please find attached the contract "{title}" for {event} on {date}.',
  'Please find attached the technical rider "{title}".',
  'Just a reminder: your quote from {band} for {event} is waiting for your answer.',
  '{band} updated your quote for {event}. New total: {total}.',
  '{band} sent you a quote for {event}: {total}.',
  'Open it here to accept it, decline it or ask a question:',
  '{band} asks to change the quote you accepted for {event}. The total stays {total}.',
  '{band} asks to change the quote you accepted for {event}. With the change the total is {total}.',
  'You already paid {paid}. With the change, {left} is left to pay.',
  'You already paid {paid}. With the change, nothing is left to pay.',
  'Here is the quote you accepted for {event}: {total}.',
  'Until you say yes, the quote stays as you accepted it. Say yes or no here:',
  'You can see it here:',
  'You already paid {paid}.',
  'The balance is {amount}.',
  'The balance is {amount}, due by {date}.',
  'The deposit that confirms the date is {amount}.',
  'The deposit that confirms the date is {amount}, due by {date}.',
  'It’s paid in full. Thank you!',
  'Here is the quote you accepted from {band} for "{event}":',
  'If you have any questions, write to us.',
  'Bank details and the other ways to pay are here:',
  'Thank you for choosing {band}! Here is the balance for {event}: {amount}.',
  'Thank you for choosing {band}! Here is the balance for {event}: {amount}, due by {date}.',
  'Hi {name}, a reminder that {amount} is still open for {gig} on {date}. Thank you, {band}',
  'Something changed after you accepted the quote.',
  'You accepted: {client}. It would be: {quote}.',
  'Is that OK for you?',
  'How to pay the balance',
  'How to pay the deposit',
  'To accept, open the quote link {band} sent you, or reply to them.',
  'To choose, open the quote page {band} sent you: pick one option and accept it there.',
  'Scan to pay by card',
];

const all = (v: unknown): string[] => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(all) : []);

describe('the client is addressed one way', () => {
  it.each(Object.entries(NEVER) as [Locale, RegExp][])('%s', async (lang, other) => {
    await loadLocale(lang);
    const read = [
      // The example in the message box is the client writing to the band.
      all({ ...QUOTE_STRINGS[lang], messagePlaceholder: '' }),
      all(CONTRACT_STRINGS[lang]),
      all(RIDER_STRINGS[lang]),
      all(QUOTE_EMAIL_STRINGS[lang]),
      all(QUOTE_BALANCE_STRINGS[lang]),
      all(CONTRACT_EMAIL_STRINGS[lang]),
      MESSAGES.map((k) => translate(lang, k)),
    ];
    for (const lines of read) expect(lines.length).toBeGreaterThan(5);
    expect(read.flat().filter((l) => other.test(l))).toEqual([]);
  });
});
