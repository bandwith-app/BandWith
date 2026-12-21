/**
 * Review 2, L-d: the quote send screen's French speaks to the user as "tu"
 * (like the rest of the app and its Academy), never "vous".
 */
import { describe, it, expect } from 'vitest';
import { loadAllDictionaries } from '@/test/dictionaries';

const DICTIONARIES = await loadAllDictionaries();
const ACADEMY = import.meta.glob('/academy/content/i18n/fr/business.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

const KEYS = [
  '{name} will read that you’ll send the payment details for the deposit. Add your bank details or a payment link to show them on the quote.',
  'Your client will read that you’ll send the payment details for the deposit. Add your bank details or a payment link to show them on the quote.',
  'Shared, but not marked as sent. Share the link again to mark it as sent.',
  'The client’s page was not updated: it still asks them to accept. Try again.',
  'The client’s page was not updated: it still asks them to answer. Try again.',
  '{email} may or may not have received it. The quote is marked as sent: check with them, or send it again.',
];
const VOUS = /\b(vous|votre|vos)\b|\b(réessayez|partagez|ajoutez|vérifiez|renvoyez|touchez|enverrez-vous)\b|-vous\b|renvoyez-le/i;

describe('French of the quote send screen: tu', () => {
  it('the new strings have no "vous"', () => {
    const fr = DICTIONARIES.fr;
    for (const k of KEYS) {
      expect(fr[k], k).toBeTruthy();
      expect(fr[k]).not.toMatch(VOUS);
    }
  });
  it('the Academy’s send-email paragraph says "vérifie… touche"', () => {
    const text = Object.values(ACADEMY)[0];
    const p = text.split('\n').find((l) => l.includes('Nous n’avons pas pu confirmer l’e-mail')) ?? '';
    expect(p).toContain('Vérifie auprès du client ou touche **Renvoyer**');
    expect(p).not.toMatch(/Vérifiez|touchez/);
  });
});
