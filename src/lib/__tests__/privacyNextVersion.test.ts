import { describe, expect, it } from 'vitest';
import en from '../../../public/legal/privacy.html?raw';
import it_ from '../../../public/legal/privacy-it.html?raw';
import es from '../../../public/legal/privacy-es.html?raw';
import terms from '../../../public/legal/terms.html?raw';
import gone from '../../../public/legal/delete-account.html?raw';

/** What 2.2 keeps is said in the three policies, in the same places, and the way to Privacy & account is the app's own. */
const pages = {
  en: { page: en, says: ["Joining with a band's link:", 'Songs to practice:', 'Marks for the band:', 'Past members:', "A band's link:", 'wait for an answer for 30 days', 'Marks you wrote for the band'], way: 'Band › You &amp; settings › Privacy &amp; account' },
  it: { page: it_, says: ['Entrare con il link di una band:', 'Brani da studiare:', 'Segni per la band:', 'Ex membri:', 'Il link di una band:', 'aspettano una risposta per 30 giorni', 'I segni che hai scritto per la band'], way: 'Band › Tu e impostazioni › Privacy e account' },
  es: { page: es, says: ['Entrar con el enlace de una banda:', 'Canciones para practicar:', 'Marcas para la banda:', 'Antiguos miembros:', 'El enlace de una banda:', 'esperan respuesta durante 30 días', 'Las marcas que escribiste para la banda'], way: 'Banda › Tú y ajustes › Privacidad y cuenta' },
};

const day = (page: string) => /class="muted">[^<]*?(\d{1,2})°? /.exec(page)?.[1];

describe('the legal pages and what 2.2 keeps', () => {
  for (const [lang, { page, says, way }] of Object.entries(pages)) {
    it(`${lang}: every sentence, once and in order, and the way in is today's`, () => {
      const at = says.map((s) => page.indexOf(s));
      expect(at.every((n) => n > 0)).toBe(true);
      expect([...at].sort((a, b) => a - b)).toEqual(at);
      expect(page.split(way).length - 1).toBe(7);
      expect(page).not.toMatch(/(Settings|Impostazioni|Ajustes) › (Privacy|Privacidad)/);
    });
  }
  it('the terms and the delete page say the same way in, and all five the same day', () => {
    for (const page of [terms, gone]) {
      expect(page).toContain(pages.en.way);
      expect(page.split(pages.en.way).join('')).not.toContain('Settings › Privacy');
    }
    expect(new Set([en, it_, es, terms, gone].map(day)).size).toBe(1);
  });
});
