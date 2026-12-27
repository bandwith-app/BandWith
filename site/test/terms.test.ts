import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { FIGURES, FOUNDING } from '../src/content/pricing';

/**
 * Terms §6 and the pricing page describe founding bands the same way: any band
 * that created a rehearsal or gig before paid plans start (owner, 12-11: "Prima di gennaio";
 * plan_settings.founding_rules.launch_date), no minimum number of members, Pro free for the founding
 * months, then the founding price for as long as the subscription stays active.
 * The Terms carry no prices: those live on the pricing page.
 */
const TERMS = readFileSync(path.resolve(__dirname, '../../public/legal/terms.html'), 'utf8');
const SECTION = TERMS.slice(TERMS.indexOf('<h2 id="plans">'), TERMS.indexOf('<h2>7.'));
const items = [...SECTION.matchAll(/<li[^>]*><strong>([^<]+)<\/strong>([\s\S]*?)<\/li>/g)].map((m) => ({ lead: m[1], text: m[2].replace(/\s+/g, ' ').trim() }));
const item = (lead: string) => items.find((i) => i.lead === lead)?.text ?? '';
const plain = (s: string) => s.replace(/’/g, "'");

describe('Terms §6: founding bands', () => {
  it('has a "Founding bands." paragraph right after the free trial, before renewal', () => {
    const leads = items.map((i) => i.lead);
    expect(leads).toContain('Founding bands.');
    expect(leads.indexOf('Founding bands.')).toBe(leads.indexOf('Free trial.') + 1);
    expect(leads.indexOf('Free months for early accounts.')).toBe(leads.indexOf('Founding bands.') + 1);
    expect(leads.indexOf('Renewal.')).toBe(leads.indexOf('Founding bands.') + 2);
  });

  it('defines a founding band as the pricing page does, with no minimum number of members', () => {
    const text = item('Founding bands.');
    const definition = FOUNDING.who.split('. ')[0] + '.';
    expect(definition).toBe('A band that created at least one rehearsal or gig before January 1, 2027 is a founding band.');
    // The same sentence in the Terms, which also say what starts that day.
    expect(text.replace('paid plans start (January 1, 2027)', 'January 1, 2027').startsWith(definition)).toBe(true);
    expect(text).toContain('before paid plans start (January 1, 2027)');
    expect(TERMS).not.toMatch(/\bbeta\b/i);
    expect(FOUNDING.who).toMatch(/No minimum number of members/);
    expect(text).not.toMatch(/members|minimum/i);
  });

  it('gives the same founding window and keeps the price while subscribed, like the pricing page', () => {
    const text = item('Founding bands.');
    const months = FIGURES.founding.months;
    expect(text).toContain(`a founding band gets ${months} months of Pro free, until March 31, 2027`);
    expect(text).toContain('by that date, the founding price applies and stays as long as that subscription stays active');
    expect(plain(FOUNDING.steps.map(([, what]) => what).join(' '))).toMatch(/stays as long as the subscription is active/);
    expect(text).toContain('Switching between monthly and yearly keeps it');
    expect(FOUNDING.keep).toMatch(/Switching between monthly and yearly keeps it/);
    expect(text).toMatch(/goes back to Free, the founding price ends/);
    expect(FOUNDING.keep).toMatch(/Going back to Free ends it/);
    expect(text).toContain('Founding prices are shown on our pricing page.');
  });

  it('free months for every account created before the start: one end date, the creator only, no founding price', () => {
    const text = item('Free months for early accounts.');
    expect(text).toMatch(/created your BandWith account before January 1, 2027, every band you create gets Pro free until March 31, 2027/);
    expect(text).toMatch(/The end date is the same for everyone/);
    expect(text).toMatch(/not for members who join it or admins added later/);
    expect(text).toMatch(/Only founding bands get the founding price/);
    // The app's words and 164's rule: once per account, never on a band that had a plan.
    expect(item('Free trial.')).toMatch(/14 days, once per account, on a band that has never had Pro or Bandleader\./);
    expect(item('Who sells the plans.')).toMatch(/^Outside the app stores, paid plans are sold by our reseller Paddle/);
    // The server counts every date of section 6 there (220, 313): said once.
    expect(SECTION.match(/New York time/g)).toHaveLength(1);
    expect(text).toMatch(/Dates in this section are in New York time\.$/);
  });

  it('states no price', () => {
    expect(item('Free months for early accounts.')).not.toMatch(/[$€£]\s?\d/);
    expect(item('Founding bands.')).not.toMatch(/[$€£]\s?\d/);
  });
});

describe('Terms §6: store subscriptions renew as the stores require', () => {
  it('says when the store charges, how auto-renew stops and where to manage it', () => {
    const text = item('Renewal.');
    expect(text).toContain('For subscriptions bought in an app store, payment is charged to your store account when you confirm the purchase');
    expect(text).toContain('renews automatically unless you turn off auto-renew at least 24 hours before the end of the current period');
    expect(text).toContain('You can manage or cancel it in your store account settings.');
  });
});
