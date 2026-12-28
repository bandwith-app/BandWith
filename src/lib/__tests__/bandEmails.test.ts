// Walk I6: the invite, the reminder, "joined", "invite expired" and the welcome
// were English for everybody.
import { describe, expect, it } from 'vitest';
import { BAND_EMAIL_VALUES, BAND_EMAIL_WORDS, emailLang, readerLang, renderBandEmail, templateInLang } from '../../../supabase/functions/_shared/band-email-words';
import { EMAIL_TEMPLATES, renderEmail } from '../../../supabase/functions/_shared/email-templates';
import sendEmail from '../../../supabase/functions/send-email/index.ts?raw';

const NAMES = ['band-invite', 'invite-reminder', 'member-joined', 'invite-expired', 'welcome', 'sub-withdrawn', 'sub-rehearsal'] as const;
const OTHERS = ['it', 'es', 'fr', 'de', 'pt'] as const;

/** The sentences of a template: its text between tags, without styles, comments and the preheader's filler. */
const sentences = (html: string) =>
  [...html.replace(/<(style|script)[\s\S]*?<\/\1>/g, '').replace(/<!--[\s\S]*?-->/g, '<>').matchAll(/>([^<]+)</g)]
    .map((m) => m[1].replace(/(&#8199;|&#847;)+\s*$/g, '').trim())
    .filter((s) => /\p{L}/u.test(s.replace(/&[#a-zA-Z0-9]+;/g, '').replace(/\{\{\w+\}\}/g, '').replace(/BandWith$/, '')));

const vars = {
  To: 'sam@example.com', AppURL: 'https://app.example.com', InviteURL: 'https://app.example.com/?invite=x',
  BandName: 'Velvet Static', InviterName: 'Leo M.', Role: 'Musician', ExpiresIn: 'x', ExpiresInLabel: 'X',
  NewMemberName: 'Sam', HeroName: 'Sam', InviteeName: 'Sam', NameSuffix: ', Sam',
};

describe('the band emails, in the reader\'s language', () => {
  it('every sentence of each has its words in the five other languages', () => {
    for (const name of NAMES) {
      const t = EMAIL_TEMPLATES[name];
      for (const s of [t.subject, ...sentences(t.html)]) {
        // A value alone is filled by send-email in the reader's language already.
        if (/^\{\{\w+\}\}$/.test(s)) continue;
        for (const lang of OTHERS) expect(BAND_EMAIL_WORDS[s]?.[lang], `${name} [${lang}] ${s}`).toBeTruthy();
      }
    }
  });

  it('keeps every value and the layout: same links, same tags, no placeholder lost', () => {
    const count = (s: string, re: RegExp) => [...s.matchAll(re)].map((m) => m[0]).sort();
    for (const name of NAMES) {
      for (const lang of OTHERS) {
        const t = templateInLang(name, lang);
        expect(count(t.html, /<[a-z/!][^>]*>/g).length).toBe(count(EMAIL_TEMPLATES[name].html, /<[a-z/!][^>]*>/g).length);
        expect(new Set(count(t.html + t.subject, /\{\{\w+\}\}/g)), `${name} ${lang}`)
          .toEqual(new Set(count(EMAIL_TEMPLATES[name].html + EMAIL_TEMPLATES[name].subject, /\{\{\w+\}\}/g)));
      }
    }
  });

  it('writes the invite in Italian, with its button', () => {
    const mail = renderBandEmail('band-invite', { ...vars, Role: 'Musicista' }, 'it-IT');
    expect(mail.subject).toBe('Entra in Velvet Static su BandWith');
    expect(mail.html).toContain('Accetta l’invito');
    expect(mail.html).toContain('<html lang="it"');
    expect(mail.html).not.toContain('Accept invite');
    expect(mail.html).toContain(vars.InviteURL);
  });

  it('English is the template as it was', () => {
    for (const name of NAMES) expect(renderBandEmail(name, vars, 'en')).toEqual(renderEmail(name, vars));
  });

  it('the reader\'s language, else the inviter\'s, else English', () => {
    expect(readerLang('fr', 'de')).toBe('fr');
    expect(readerLang(null, 'de')).toBe('de');
    expect(readerLang('en', 'de')).toBe('en');
    expect(readerLang(undefined, undefined)).toBe('en');
    expect(emailLang('pt-BR')).toBe('pt');
    expect(BAND_EMAIL_VALUES.de.inDays(3)).toBe('in 3 Tagen');
  });

  it('send-email sends these five that way', () => {
    expect(sendEmail).toContain('renderBandEmail(template, vars, lang)');
    expect(sendEmail).toMatch(/vars\.Role = roleInLang\(/);
  });
});
