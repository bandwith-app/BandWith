/**
 * 12-20 block 6, second review of the contracts branch:
 * L3 the contract email's language comes from the strings' own keys (a name
 *    like "constructor" is not a language);
 * M4 the Portuguese of the contract email, its page and the app's new lines
 *    is Brazilian (Você, Compartilhar, baixar, link, Carregando…), not European;
 * H1 the two new refusal messages exist in every language.
 */
import { describe, expect, it } from 'vitest';
import { CONTRACT_EMAIL_STRINGS, pickContractEmailLang } from '../../../supabase/functions/_shared/contract-email';
import { CONTRACT_STRINGS } from '@/contract/strings';
import pt from '@/lib/i18n/locales/pt';
import it_ from '@/lib/i18n/locales/it';
import es from '@/lib/i18n/locales/es';
import fr from '@/lib/i18n/locales/fr';
import de from '@/lib/i18n/locales/de';

describe('L3 the contract email\'s language', () => {
  it('only a language the strings have; Object.prototype names fall back to English', () => {
    for (const lang of ['en', 'it', 'es', 'fr', 'de', 'pt']) expect(pickContractEmailLang(lang)).toBe(lang);
    for (const bad of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf', 'xx', '', 5, null, undefined]) {
      expect(pickContractEmailLang(bad), String(bad)).toBe('en');
    }
  });
});

/** Words and forms of European Portuguese (and "tu") the Brazilian copy must not use. */
const EUROPEAN = /descarreg|a carregar|ligação|\bPode (baixar|ler|descarregar)|enviou-lhe|envia-lhe|\b[Pp]artilh|\bVerifica\b|\bAnexa\b|\b(Abra|Leia|assine|devolva)-o\b|para o ler|\btem de\b|ecrã|\bguardad|na sua página|Recebe este|\bemail\b/;

describe('M4 Portuguese is Brazilian', () => {
  it('the contract email', () => {
    for (const [k, v] of Object.entries(CONTRACT_EMAIL_STRINGS.pt)) expect(v, `email.${k}`).not.toMatch(EUROPEAN);
    expect(CONTRACT_EMAIL_STRINGS.pt.intro).toContain('enviou para você');
    expect(CONTRACT_EMAIL_STRINGS.pt.pdfText).toBe('Você pode baixar o PDF na página do contrato.');
    expect(CONTRACT_EMAIL_STRINGS.pt.fallbackText).toBe('Cole este link no seu navegador:');
    expect(CONTRACT_EMAIL_STRINGS.pt.footer).toContain('pelo BandWith');
  });

  it('the client\'s contract page', () => {
    for (const [k, v] of Object.entries(CONTRACT_STRINGS.pt)) expect(v, `page.${k}`).not.toMatch(EUROPEAN);
    expect(CONTRACT_STRINGS.pt.download).toBe('Baixar o PDF');
    expect(CONTRACT_STRINGS.pt.loading).toBe('Carregando…');
    expect(CONTRACT_STRINGS.pt.offlineTitle).toBe('Sem conexão');
    expect(CONTRACT_STRINGS.pt.updatingTitle).toBe('{band} está atualizando este contrato');
  });

  it('the app\'s lines this branch added', () => {
    const keys = [
      'Shared, but not marked as sent.',
      'Here is the contract "{title}" for {event} on {date}.',
      'Read it and download the PDF here: {url}',
      '(link to the contract)',
      'BandWith emails the client a link to the contract, with the PDF on its page.',
      'Attach a PDF or a picture of the signed contract.',
      'Check the date in Notes & terms',
      'Keep this date',
      'The document keeps its date',
      'Signed copy of the earlier version',
      'Update the signed contract?',
      'The client signed the {date} version. It goes back to Draft and needs signing again.',
      "The band reached today's limit of contract emails. Share the link instead, or try again tomorrow.",
      "This contract is signed, so it isn't emailed again.",
    ];
    for (const k of keys) {
      expect(pt[k], k).toBeTruthy();
      expect(pt[k], k).not.toMatch(EUROPEAN);
    }
    expect(pt['Shared, but not marked as sent.']).toBe('Compartilhado, mas não marcado como enviado.');
    expect(pt['Attach a PDF or a picture of the signed contract.']).toBe('Anexe um PDF ou uma foto do contrato assinado.');
  });
});

describe('H1 the new refusal messages exist in every language (French with "tu")', () => {
  it('daily cap and signed contract', () => {
    for (const [name, dict] of Object.entries({ it: it_, es, fr, de, pt })) {
      for (const k of ["The band reached today's limit of contract emails. Share the link instead, or try again tomorrow.", "This contract is signed, so it isn't emailed again."]) {
        expect(dict[k], `${name}: ${k}`).toBeTruthy();
        expect(dict[k]).not.toBe(k);
      }
    }
    expect(fr['Attach a PDF or a picture of the signed contract.']).toBe('Joins un PDF ou une photo du contrat signé.');
    expect(fr['Check the date in Notes & terms']).toBe('Vérifie la date dans Notes & conditions');
  });
});

describe('review 3', () => {
  it('L1 the contract lines of the last review are Brazilian Portuguese, not "tu" or European', () => {
    for (const k of [
      "Couldn't undo it. Check your connection and try again.",
      'The signed copy didn’t open. Check your connection and try again.',
      'The signed copy wasn’t attached. Check your connection and try again.',
      'The PDF was saved and WhatsApp opened with the message. Attach the PDF, send it, then mark the document as sent.',
      'Changes saved. The client still has the version sent before.',
    ]) {
      expect(pt[k], k).toBeTruthy();
      expect(pt[k], k).not.toMatch(/ligação|guardad|\bVerifica\b|\bAnexa\b|envia-o|marca o|tenta de novo/);
    }
    expect(pt["Couldn't undo it. Check your connection and try again."]).toBe('Não foi possível desfazer. Verifique a conexão e tente novamente.');
    expect(pt['The PDF was saved and WhatsApp opened with the message. Attach the PDF, send it, then mark the document as sent.']).toBe(
      'O PDF foi salvo e o WhatsApp abriu com a mensagem. Anexe o PDF, envie e depois marque o documento como enviado.',
    );
  });

  it('L4 the per-person daily cap message exists in every language (French with "tu")', () => {
    const k = "You reached today's limit of contract emails. Share the link instead, or try again tomorrow.";
    for (const [name, dict] of Object.entries({ it: it_, es, fr, de, pt })) {
      expect(dict[k], name).toBeTruthy();
      expect(dict[k], name).not.toBe(k);
    }
    expect(fr[k]).toMatch(/^Tu as atteint/);
    expect(pt[k]).not.toMatch(EUROPEAN);
  });
});
