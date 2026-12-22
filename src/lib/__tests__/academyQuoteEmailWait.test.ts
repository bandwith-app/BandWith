/**
 * Review 3, L5: the Academy and the handbook say what the send sheet does when
 * an email just went to the link (a countdown, then it sends itself; closing
 * the sheet takes the send back), not the old "wait a minute and try again".
 */
import { describe, it, expect } from 'vitest';

const RAW = import.meta.glob(
  [
    '../../../academy/content/business.ts',
    '../../../academy/content/i18n/*/business.ts',
    '../../../docs/handbook/{en,it}/ch-business.html',
  ],
  { query: '?raw', import: 'default', eager: true },
) as Record<string, string>;

const OLD = /Wait a minute and try again|Aspetta un minuto e riprova|Espera un minuto y vuelve a intentarlo|Warte eine Minute und versuche es erneut|Attends une minute et réessaie|Espere um minuto e tente de novo/;
// A contract's email has no countdown: its own paragraph still says to wait a minute.
const CONTRACT = /One email a minute per contract|al minuto per contratto|minuto por contrato|pro Minute und Vertrag|minute et par contrat/;
const COUNTDOWN: Record<string, RegExp> = {
  'academy/content/business.ts': /counts down[\s\S]*taken back/,
  'i18n/it/': /conto alla rovescia[\s\S]*annullato/,
  'i18n/es/': /cuenta atrás[\s\S]*se anula/,
  'i18n/de/': /zählt das Sende-Fenster herunter[\s\S]*zurückgenommen/,
  'i18n/fr/': /compte à rebours[\s\S]*annulé/,
  'i18n/pt/': /contagem regressiva[\s\S]*desfeito/,
  'handbook/en/': /counts down[\s\S]*taken back/,
  'handbook/it/': /conto alla rovescia[\s\S]*annullato/,
};

describe('review 3 L5: the one-email-per-minute note matches the countdown', () => {
  it('six Academy languages and the en/it handbook', () => {
    const files = Object.entries(RAW);
    expect(files.length).toBe(8);
    for (const [path, text] of files) {
      const sentence = text.split('\n').filter((l) => /minute|minuto|Minute/.test(l) && /email|e-mail|E-Mail/i.test(l) && !CONTRACT.test(l)).join('\n');
      expect(sentence, path).not.toMatch(OLD);
      const key = Object.keys(COUNTDOWN).find((k) => path.replace('../../../', '').includes(k) && (k !== 'academy/content/business.ts' || !path.includes('/i18n/')));
      expect(key, path).toBeTruthy();
      expect(text, path).toMatch(COUNTDOWN[key!]);
    }
  });
});
