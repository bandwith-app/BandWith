// The quiet band reminder (migration 230, template "band-nudge"): the two
// steps fit the band, the words follow the admin's language (EN default, IT,
// ES, FR, DE, PT), and every button opens the app on its step in that band.
import { describe, expect, it } from 'vitest';
import {
  BAND_NUDGE_STRINGS,
  bandNudgeVars,
  listNames,
  nudgeActionUrl,
  pickNudgeLang,
  pickNudgeSteps,
} from '../../../supabase/functions/_shared/band-nudge';
import { EMAIL_TEMPLATES, renderEmail } from '../../../supabase/functions/_shared/email-templates';
import { renderBandEmail } from '../../../supabase/functions/_shared/band-email-words';
import { emailActionFromUrl } from '../emailAction';

const BAND = '3f2b8c1e-1d2a-4b5c-9e8f-0a1b2c3d4e5f';
const band = (over: Partial<{ id: string; name: string; members: number; upcomingGigs: number; setlists: number }> = {}) => ({
  id: BAND, name: 'Night Shift', members: 1, upcomingGigs: 0, setlists: 0, ...over,
});
const vars = (over: Partial<Parameters<typeof bandNudgeVars>[0]> = {}) =>
  bandNudgeVars({ lang: 'en', firstName: 'Alex', bands: [band()], appUrl: 'https://app.bandwith.fun', unsubscribeUrl: 'https://app.bandwith.fun/unsubscribe.html?u=x&s=y', ...over });

describe('pickNudgeSteps', () => {
  it('a band of one: a bandmate first, then what is missing', () => {
    expect(pickNudgeSteps({ members: 1, upcomingGigs: 0, setlists: 0 })).toEqual(['invite', 'gig']);
    expect(pickNudgeSteps({ members: 1, upcomingGigs: 2, setlists: 0 })).toEqual(['invite', 'setlist']);
    expect(pickNudgeSteps({ members: 1, upcomingGigs: 2, setlists: 3 })).toEqual(['invite', 'gig']);
  });
  it('a full band still gets two steps', () => {
    expect(pickNudgeSteps({ members: 4, upcomingGigs: 0, setlists: 0 })).toEqual(['gig', 'setlist']);
    expect(pickNudgeSteps({ members: 4, upcomingGigs: 1, setlists: 1 })).toEqual(['gig', 'setlist']);
  });
});

describe('pickNudgeLang', () => {
  it('the app’s six languages when the profile says so, English otherwise', () => {
    expect(pickNudgeLang('it')).toBe('it');
    expect(pickNudgeLang('es-ES')).toBe('es');
    expect(pickNudgeLang('fr')).toBe('fr');
    expect(pickNudgeLang('de-CH')).toBe('de');
    expect(pickNudgeLang('pt_BR')).toBe('pt');
    expect(pickNudgeLang('nl')).toBe('en');
    expect(pickNudgeLang('toString')).toBe('en');
    expect(pickNudgeLang(null)).toBe('en');
  });
});

describe('walk 2-I: French, German and Portuguese', () => {
  it.each([
    ['fr', 'Night Shift n’attend plus que toi', 'Salut Alex,', 'Confidentialité'],
    ['de', 'Night Shift wartet auf dich', 'Hallo Alex,', 'Datenschutz'],
    ['pt', 'Night Shift está esperando você', 'Oi Alex,', 'Privacidade'],
  ])('%s: its own words, the footer’s links too', (lang, subject, hello, privacy) => {
    const v = vars({ lang });
    expect(v.Subject).toBe(subject);
    expect(v.Greeting).toBe(hello);
    const { html } = renderBandEmail('band-nudge', { ...v, AppURL: 'https://app.bandwith.fun' }, v.Lang);
    expect(html).toContain(privacy);
    expect(html).not.toMatch(/Button not working|your music, your schedule|>Terms<|\{\{\w+\}\}/);
  });
});

describe('links', () => {
  it('each button opens its step in the band, and the app reads it back', () => {
    for (const step of ['invite', 'gig', 'setlist'] as const) {
      const url = nudgeActionUrl('https://app.bandwith.fun/', step, BAND);
      expect(url).toBe(`https://app.bandwith.fun/?go=${step}&band=${BAND}`);
      expect(emailActionFromUrl(url)).toEqual({ step, bandId: BAND });
    }
  });
  it('a band id that is not a uuid is left out', () => {
    expect(nudgeActionUrl('https://app.bandwith.fun', 'gig', 'x"><script>')).toBe('https://app.bandwith.fun/?go=gig');
  });
});

describe('bandNudgeVars', () => {
  it('English: name, band, two steps with their own buttons', () => {
    const v = vars();
    expect(v.Subject).toBe('Night Shift is ready when you are');
    expect(v.Greeting).toBe('Hi Alex,');
    expect(v.Step1Title).toBe('Invite a bandmate');
    expect(v.Step2Title).toBe('Add your next gig');
    expect(v.CtaLabel).toBe('Open BandWith');
    expect(v.CtaURL).toBe('https://app.bandwith.fun/');
    expect(v.Step1URL).toBe(`https://app.bandwith.fun/?go=invite&band=${BAND}`);
    expect(v.Step2URL).toBe(`https://app.bandwith.fun/?go=gig&band=${BAND}`);
  });
  it('Italian and Spanish words, no name → a plain hello', () => {
    expect(vars({ lang: 'it', firstName: '' }).Greeting).toBe('Ciao,');
    expect(vars({ lang: 'it' }).Subject).toBe('Night Shift è pronta quando vuoi tu');
    expect(vars({ lang: 'es' }).Step1Cta).toBe('Invitar a alguien');
  });
  it('several quiet bands: one email naming them all, buttons on the first', () => {
    const v = vars({ lang: 'it', bands: [band(), band({ id: BAND.replace('3f', '4a'), name: 'SCP' }), band({ name: 'Appetite' })] });
    expect(v.Subject).toBe('Le tue 3 band sono pronte quando vuoi tu');
    expect(v.BandName).toBe('Night Shift, SCP e Appetite');
    expect(v.Step1URL).toContain(`band=${BAND}`);
    expect(v.Step2URL).toBe(`https://app.bandwith.fun/?go=gig&band=${BAND}`);
  });
  it('no beta wording, generic devices, a way out in every language', () => {
    for (const s of Object.values(BAND_NUDGE_STRINGS)) {
      const all = JSON.stringify(s);
      expect(all).not.toMatch(/beta|iphone|ipad|\bios\b|android/i);
      expect(s.footer.length).toBeGreaterThan(40);
      expect(s.unsubscribe).toBeTruthy();
    }
  });
});

describe('band-nudge template', () => {
  it('renders every value, escaped, with the unsubscribe link and header-safe subject', () => {
    expect(EMAIL_TEMPLATES['band-nudge']).toBeDefined();
    const { subject, html } = renderEmail('band-nudge', { ...vars({ bands: [band({ name: 'R&B <Crew>' })] }), AppURL: 'https://app.bandwith.fun' });
    expect(subject).toBe('R&B <Crew> is ready when you are');
    expect(html).toContain('R&amp;B &lt;Crew&gt;');
    expect(html).not.toContain('<Crew>');
    expect(html).toContain(`href="https://app.bandwith.fun/?go=invite&band=${BAND}"`);
    expect(html).toContain(`href="https://app.bandwith.fun/?go=gig&band=${BAND}"`);
    expect(html).toContain('unsubscribe.html?u=x&s=y');
    expect(html).toContain('Unsubscribe');
    expect(html).not.toMatch(/\{\{\w+\}\}/);
  });
});

describe('listNames', () => {
  it('joins with the language’s "and"', () => {
    expect(listNames(['A'], 'en')).toBe('A');
    expect(listNames(['A', 'B'], 'es')).toBe('A y B');
    expect(listNames(['A', 'B', 'C'], 'en')).toBe('A, B and C');
  });
});
