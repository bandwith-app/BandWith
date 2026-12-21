// Dec 20 feedback, block 8 (case 259): the Academy says what the gig says once
// the stage changed after the venue agreed, in every language, with the app's
// own words: the readiness line and the rider card's NOT CONFIRMED.
import { describe, it, expect } from 'vitest';
import en from '../../../academy/content/gigs';
import itGigs from '../../../academy/content/i18n/it/gigs';
import esGigs from '../../../academy/content/i18n/es/gigs';
import frGigs from '../../../academy/content/i18n/fr/gigs';
import deGigs from '../../../academy/content/i18n/de/gigs';
import ptGigs from '../../../academy/content/i18n/pt/gigs';
import itDict from '@/lib/i18n/locales/it';
import esDict from '@/lib/i18n/locales/es';
import frDict from '@/lib/i18n/locales/fr';
import deDict from '@/lib/i18n/locales/de';
import ptDict from '@/lib/i18n/locales/pt';

const strings = (v: unknown): string[] =>
  typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : [];

const LANGS: [string, unknown, Record<string, unknown>][] = [
  ['en', en, {}],
  ['it', itGigs, itDict as Record<string, unknown>],
  ['es', esGigs, esDict as Record<string, unknown>],
  ['fr', frGigs, frDict as Record<string, unknown>],
  ['de', deGigs, deDict as Record<string, unknown>],
  ['pt', ptGigs, ptDict as Record<string, unknown>],
];

describe.each(LANGS)('Academy, gigs (%s): changed after the venue agreed', (_lang, content, dict) => {
  const app = (key: string) => (typeof dict[key] === 'string' ? (dict[key] as string) : key);
  const all = strings(content);
  const changed = `**${app('Rider v{version} · changed after the venue agreed')}**`;
  const good = `**${app('Rider v{version} · the venue says it looks good')}**`;

  it('lists the line everywhere the readiness lines of the rider are listed', () => {
    const lists = all.filter((s) => s.includes(good));
    expect(lists).toHaveLength(2);
    for (const s of lists) expect(s).toContain(changed);
  });

  it('says the rider card reads NOT CONFIRMED', () => {
    const card = all.filter((s) => s.includes(`**${app('LOOKS GOOD')}**`) && s.includes(`**${app('NEEDS CHANGES')}**`));
    expect(card).toHaveLength(1);
    expect(card[0]).toContain(`**${app('NOT CONFIRMED')}**`);
  });
});
