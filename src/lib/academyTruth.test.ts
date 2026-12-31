import { describe, expect, it } from 'vitest';
import { SOURCE } from '../../academy/content/source';
import type { AreaText, Article, Block } from '../../academy/content/types';
import it_ from '../../academy/content/i18n/it';
import es from '../../academy/content/i18n/es';
import fr from '../../academy/content/i18n/fr';
import de from '../../academy/content/i18n/de';
import pt from '../../academy/content/i18n/pt';
import dictIt from './i18n/locales/it';
import dictEs from './i18n/locales/es';
import dictFr from './i18n/locales/fr';
import dictDe from './i18n/locales/de';
import dictPt from './i18n/locales/pt';

// The Academy tells only what BandWith is and does today (owner rule of 12-13).
// The audit of that day found guides still describing screens the app no
// longer has: the old Live for everyone, payouts marked with a toggle, chat
// messages lost offline, polls open to members left out. Each test below is
// one of those findings, read from the guide's own data and the app's texts.

const ACADEMY: Record<string, AreaText[]> = { it: it_, es, fr, de, pt };
const DICTS: Record<string, Record<string, string>> = { it: dictIt, es: dictEs, fr: dictFr, de: dictDe, pt: dictPt };

function texts(b: Block): string[] {
  switch (b.type) {
    case 'p':
    case 'note':
      return [b.text];
    case 'steps':
    case 'list':
      return [b.title ?? '', ...b.items];
    case 'roles':
    case 'devices':
      return b.rows.map((r) => r.text);
    case 'shot':
      return [b.caption];
    case 'table':
      return [...b.head, ...b.rows.flat()];
    case 'symbols':
      return [b.title ?? '', ...b.rows.flatMap((r) => [r.what, r.text])];
  }
}
const bodyOf = (a: Pick<Article, 'body'>): string => a.body.flatMap(texts).join('\n');
const labelsOf = (text: string): string[] => [...text.matchAll(/\*\*([^*]+?)\*\*/g)].map((m) => m[1].trim());

const english = new Map(SOURCE.flatMap((m) => m.articles.map((a) => [a.id, a] as const)));
const translated = (lang: string) => new Map(ACADEMY[lang].flatMap((m) => m.articles.map((a) => [a.id, a] as const)));
const FAQ = SOURCE.flatMap((m) => m.faq);
const GLOSSARY = SOURCE.flatMap((m) => m.glossary);
const everything = [...[...english.values()].map((a) => `${a.summary}\n${bodyOf(a)}`), ...FAQ.map((f) => `${f.q}\n${f.a}`), ...GLOSSARY.map((g) => `${g.term}\n${g.definition}`)].join('\n');

describe('Academy: the Live everyone has (audit 12-13, H1)', () => {
  // Controls of the old Live screen. "Follow leader" lives on in the setlist view, so it is not here.
  const GONE = ['Count in', 'Count in anyway', 'Song only', 'Follow the tempo'];

  it('no guide names a control of the old Live as a label, in any language', () => {
    const hits: string[] = [];
    for (const a of english.values()) for (const l of labelsOf(bodyOf(a))) if (GONE.includes(l)) hits.push(`en ${a.id}: ${l}`);
    for (const lang of Object.keys(ACADEMY)) {
      // Where a language gives “Count in” and the still-current “Count-in” one word, the word stays.
      const gone = GONE.map((k) => DICTS[lang][k]).filter((v) => v && v !== DICTS[lang]['Count-in']);
      for (const a of translated(lang).values()) for (const l of labelsOf(bodyOf(a))) if (gone.includes(l)) hits.push(`${lang} ${a.id}: ${l}`);
    }
    expect(hits).toEqual([]);
  });

  it('the FAQ and the glossary do not present them either', () => {
    const hits = [...FAQ.map((f) => `${f.q} ${f.a}`), ...GLOSSARY.map((g) => `${g.term}: ${g.definition}`)].filter((s) => /Count in\b(?!-)|Song only|Follow leader|no Count in/.test(s));
    expect(hits).toEqual([]);
  });

  it('the Live guides open on the song, with the strip, Options and Play', () => {
    const stage = bodyOf(english.get('stage-mode')!);
    for (const label of ['Options', 'Play', 'Exit Live', 'Big chords']) expect(labelsOf(stage), label).toContain(label);
    expect(stage).toMatch(/no lyrics and no chord charts/);
    expect(labelsOf(bodyOf(english.get('follow-the-tempo')!))).toContain('Sync the band here');
    expect(labelsOf(bodyOf(english.get('follow-in-stage-mode')!))).toEqual(expect.arrayContaining(['Following', 'Back now', 'Stay here']));
  });

  it('Options: Beat light starts the beat light, Count-in opens its options (H6)', () => {
    expect(bodyOf(english.get('live-v2-options')!)).toContain('**Beat light** starts or stops the beat light. **Count-in** opens the count-in options');
    expect(bodyOf(english.get('stage-manager')!)).not.toMatch(/Count in anyway|no \*\*Count in\*\*/);
  });

  it('Live without internet: the web says what it can do (H7)', () => {
    const answer = FAQ.find((f) => /Live.*without internet|without internet.*Live/i.test(f.q));
    expect(answer, 'the FAQ about Live without internet').toBeTruthy();
    expect(answer!.a).toMatch(/computer|browser|web/i);
  });
});

describe('Academy: payouts are paid by an admin and confirmed by the musician (H2)', () => {
  const GUIDES = ['fee-and-payouts-on-a-gig', 'how-a-musician-was-paid', 'payouts-due', 'my-money'];

  it.each(GUIDES)('%s names Received, and Mark as sent where an admin pays', (id) => {
    const labels = labelsOf(bodyOf(english.get(id)!));
    expect(labels).toContain('Received');
    if (id !== 'my-money') expect(labels).toContain('Mark as sent');
    expect(bodyOf(english.get(id)!)).not.toMatch(/round toggle|\*\*PENDING\*\*/);
  });

  it.each(Object.keys(ACADEMY))('%s: the same guides use the app’s words for Mark as sent and Received', (lang) => {
    const guides = translated(lang);
    for (const id of GUIDES) {
      const labels = labelsOf(bodyOf(guides.get(id)!));
      expect(labels, `${id}: ${DICTS[lang].Received}`).toContain(DICTS[lang].Received);
      if (id !== 'my-money') expect(labels, `${id}: ${DICTS[lang]['Mark as sent']}`).toContain(DICTS[lang]['Mark as sent']);
    }
  });

  it('locked shares, the client who hasn’t paid and the Home lines are told', () => {
    expect(labelsOf(bodyOf(english.get('fee-and-payouts-on-a-gig')!))).toEqual(expect.arrayContaining(['SHARES LOCKED', 'Not received yet']));
    expect(labelsOf(bodyOf(english.get('home-screen')!))).toEqual(expect.arrayContaining(['Still to collect', '1 payout not received yet', '{amount} sent to you']));
    expect(GLOSSARY.filter((g) => g.term === 'Payout').map((g) => g.definition).join(' ')).not.toMatch(/marks it paid|Marked paid by an admin/);
  });
});

describe('Academy: what the app does today (H3–H5 and the medium findings)', () => {
  it('first gig: no step the app does not have (H3)', () => {
    expect(bodyOf(english.get('first-gig-in-10-minutes')!)).not.toMatch(/scroll to the bottom/i);
  });

  it('a poll is kept from the members left out (H4)', () => {
    const poll = bodyOf(english.get('poll-who-votes-and-deadline')!);
    expect(poll).not.toMatch(/others in the band can open the poll/);
    expect(poll).toMatch(/can’t open it/);
  });

  it('chat messages written offline wait and are sent (H5)', () => {
    const faq = FAQ.find((f) => /messages I send without a connection/.test(f.q))!;
    expect(faq.a).not.toMatch(/They are not sent/);
    expect(faq.a).toContain('Waiting for connection');
    const offline = bodyOf(english.get('offline-mode')!);
    expect(offline).not.toContain('Sending chat messages.');
    expect(labelsOf(offline)).toContain('Waiting for connection');
  });

  it('Settings shows the band’s plan card; no guide tells a plan limit as active', () => {
    expect(labelsOf(bodyOf(english.get('settings-overview')!))).toContain('Your band’s plan');
    expect(bodyOf(english.get('member-roles')!)).not.toMatch(/plan has no room/);
  });

  it('invites: renewed once on day 7; quiet bands get one email', () => {
    expect(bodyOf(english.get('invite-members')!)).toMatch(/day 7.*renews it once.*day 14/s);
    expect(bodyOf(english.get('notification-settings')!)).toMatch(/quiet/i);
    expect(labelsOf(bodyOf(english.get('accept-an-invite')!))).toContain('I have an invite');
  });

  it('gig page: the setlist is a preview with EDIT, the answer bar is at the bottom', () => {
    expect(bodyOf(english.get('gig-setlist')!)).toMatch(/read-only preview/);
    expect(bodyOf(english.get('gig-workspace')!)).toMatch(/bar fixed at the bottom/);
    expect(bodyOf(english.get('gig-workspace')!)).toContain('**OVERVIEW**, **SETLIST**, **RIDER & STAGE** and **MONEY** (admins)');
    expect(bodyOf(english.get('calendar-overview')!)).not.toMatch(/\*\*See all\*\* next to \*\*Upcoming\*\*/);
  });

  it('stage units follow the band’s currency, as the code does', () => {
    const units = bodyOf(english.get('stage-units')!);
    expect(units).toMatch(/prices in US dollars gets feet/);
    expect(units).not.toMatch(/invoices from the United States gets feet/);
  });

  it('quotes: nothing is kept offline, a deleted quote frees its date, PayPal is a method', () => {
    expect(bodyOf(english.get('create-a-quote')!)).not.toMatch(/only its calendar event is kept/);
    expect(bodyOf(english.get('edit-duplicate-delete-quote')!)).not.toMatch(/To free the date too, delete the quote event/);
    expect(bodyOf(english.get('quote-billing-and-terms')!)).not.toMatch(/\*\*PayPal\*\* stays switched off/);
  });

  it('a chat is deleted from Options; a reply also starts by holding the bubble', () => {
    expect(bodyOf(english.get('delete-a-chat')!)).not.toMatch(/\(the bin\)/);
    expect(bodyOf(english.get('send-and-reply-to-messages')!)).toMatch(/hold its bubble/);
  });
});

describe('Academy English: US examples, generic devices (low findings)', () => {
  const MONTH = '(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec|January|February|March|April|June|July|August|September|October|November|December)';

  it('no price in euros', () => {
    // "EUR €" is the name of a currency in the pricing sheet, not an example.
    const hits = everything.split('\n').filter((l) => /€/.test(l.replace(/EUR €/g, '')));
    expect(hits).toEqual([]);
  });

  it('no day-first date', () => {
    const dayFirst = new RegExp(`\\b\\d{1,2} ${MONTH}\\b(?! \\d{1,2}\\b)`);
    expect(everything.split('\n').filter((l) => dayFirst.test(l)).map((l) => l.match(dayFirst)![0])).toEqual([]);
  });

  it('American spelling outside the app’s own labels', () => {
    // What’s new repeats the app’s release notes word for word (whatsNew.ts).
    const prose = [...[...english.values()].filter((a) => a.id !== 'whats-new').map((a) => `${a.summary}\n${bodyOf(a)}`), ...FAQ.map((f) => `${f.q}\n${f.a}`), ...GLOSSARY.map((g) => g.definition)]
      .join('\n')
      .replace(/\*\*[^*]+\*\*/g, '').replace(/[“"][^”"]*[”"]/g, '');
    expect(prose.match(/\b(colou?red|colour|centred|practise|greyed|kilometres|metres)\b/gi)?.filter((w) => /colour|centred|practise|greyed|tres\b/i.test(w)) ?? []).toEqual([]);
  });

  /** Where a brand name is the fact: a system feature only that platform has, the app's own section name, or the app's release notes. */
  const PLATFORM_NOTES = new Set(['invite-your-band', 'whats-new', 'app-navigation', 'iphone-and-android-phones', 'calendar-sync', 'duo-laptop-pose', 'settings-overview', 'stage-bluetooth-sync', 'app-lock', 'live-lock', 'create-an-account', 'sign-in', 'create-your-band', 'back-behaviour', 'live-v2-screen']);

  it('prose says phone, tablet and computer', () => {
    const hits = [...english.values()]
      .filter((a) => !PLATFORM_NOTES.has(a.id))
      .flatMap((a) => bodyOf(a).replace(/\*\*[^*]+\*\*/g, '').split('\n').filter((l) => /\biPad\b|\biPhone\b|\bthe Duo\b/.test(l)).map((l) => `${a.id}: ${l.slice(0, 90)}`));
    expect(hits).toEqual([]);
  });
});

// Block 7 review M5 (case 186): Past events no longer has "Earned"; its figures are "Received in
// {year}" and "Still to collect" (earlier years included), other currencies apart.
describe('Academy: Past events counts what came in (review M5)', () => {
  const LABELS = ['Received in {year}', 'Still to collect', 'Played in {year}'];
  it('English and every language name the archive’s figures as the app does, never Earned', () => {
    const hits: string[] = [];
    for (const id of ['past-events', 'personal-gigs']) {
      const en = labelsOf(bodyOf(english.get(id)!));
      if (en.includes('Earned')) hits.push(`en ${id}: Earned`);
      for (const lang of Object.keys(ACADEMY)) {
        const tr = labelsOf(bodyOf(translated(lang).get(id)!));
        const earned = [DICTS[lang]['Earned']].filter(Boolean);
        for (const l of tr) if (earned.includes(l) || ['Earned', 'Guadagnato', 'Ganado', 'Gagné', 'Verdient', 'Ganho'].includes(l)) hits.push(`${lang} ${id}: ${l}`);
        if (id === 'past-events') for (const label of LABELS) if (!tr.includes(DICTS[lang][label])) hits.push(`${lang} ${id}: no “${DICTS[lang][label]}”`);
      }
    }
    const past = bodyOf(english.get('past-events')!);
    for (const label of LABELS) if (!labelsOf(past).includes(label)) hits.push(`en past-events: no ${label}`);
    expect(past).toMatch(/another currency/);
    expect(hits).toEqual([]);
  });
});

// Block 7 review L6 (case 180): the exports article said "a total row" and nothing of other
// currencies; the files now have one total per currency, a row per musician per currency, and
// money in another currency never counts toward the 1099-NEC check.
describe('Academy: exports, one total per currency (review L6)', () => {
  it('English says so, and every language has the same lines with the app’s “Sent, not received yet”', () => {
    const en = bodyOf(english.get('exports-and-year-end')!);
    expect(en).toMatch(/one total row for each currency/);
    expect(en).toMatch(/a row for each currency/);
    expect(en).toMatch(/Only money in the band’s currency counts toward the 1099-NEC check/);
    const hits: string[] = [];
    for (const lang of Object.keys(ACADEMY)) {
      const tr = bodyOf(translated(lang).get('exports-and-year-end')!);
      if (tr.split('\n').length !== en.split('\n').length) hits.push(`${lang}: ${tr.split('\n').length} lines, English ${en.split('\n').length}`);
      const sent = DICTS[lang]['Sent, not received yet'];
      if (labelsOf(tr).filter((l) => l === sent).length !== 2) hits.push(`${lang}: “${sent}” not named twice`);
    }
    expect(hits).toEqual([]);
  });
});

// 2.0: New quote and Edit quote are one page of rows, a quote's other actions are under Options, and an
// earlier version the client accepted has its two ways out. The guide still told of five cards and sections.
describe('Academy: quotes as they are in 2.0', () => {
  const WAYS = ['Keep what the client accepted', 'Ask the client about the change', 'The client accepted an earlier version', 'Open the quote'];
  const read = (lang: string) => {
    const by = lang === 'en' ? english : translated(lang);
    const say = (s: string) => (lang === 'en' ? s : DICTS[lang][s]);
    return { say, make: bodyOf(by.get('create-a-quote')!), edit: bodyOf(by.get('edit-duplicate-delete-quote')!), follow: bodyOf(by.get('client-confirmation')!) };
  };
  it.each(['en', ...Object.keys(ACADEMY)])('%s', (lang) => {
    const { say, make, edit, follow } = read(lang);
    expect(make).not.toMatch(/\b5\b/);
    for (const row of ['More tools', 'PDF']) expect(labelsOf(make)).toContain(say(row));
    for (const row of ['Edit quote', 'Kind of event and details', 'Terms and options', 'Options']) expect(labelsOf(edit)).toContain(say(row));
    if (say('More') !== say('Options')) expect(labelsOf(edit)).not.toContain(say('More'));
    for (const way of WAYS) expect(labelsOf(follow)).toContain(say(way));
  });
});

// 2.0: New band asks its name and what you play; the photo and the currency are folded, the city and the bio are on the band's page.
describe('Academy: making a band is as it is in 2.0', () => {
  it.each(['en', ...Object.keys(ACADEMY)])('%s', (lang) => {
    const by = lang === 'en' ? english : translated(lang);
    const say = (s: string) => (lang === 'en' ? s : DICTS[lang][s]);
    for (const id of ['create-your-band', 'several-bands']) {
      const labels = labelsOf(bodyOf(by.get(id)!));
      for (const asked of ['Band name', 'Photo and currency', 'Create band']) expect(labels).toContain(say(asked));
      for (const gone of ['Home base city', 'Band bio / tagline (optional)', '1 member']) expect(labels).not.toContain(say(gone));
    }
  });
});
