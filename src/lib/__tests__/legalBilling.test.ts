/**
 * Paid plans (docs/plans/paid-plans.md §0): Pro and Bandleader are sold by
 * Paddle (Merchant of Record) on the web and the Android app from our site,
 * and by Apple and Google in their stores; RevenueCat keeps the subscription
 * status in step. Paddle's domain review reads the Terms for the seller, the
 * plans, renewal, cancellation and refunds; every edition of the Privacy
 * Policy must name the new providers. No prices in the Terms: they live on the
 * pricing page and at checkout.
 */
import { describe, it, expect } from 'vitest';

// The app's tsconfig has no Node types, hence the loose import.
const NODE_FS = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ NODE_FS)) as { readFileSync: (path: string, enc: 'utf8') => string };
const { process } = globalThis as unknown as { process: { cwd(): string } };
const read = (path: string) => readFileSync(`${process.cwd()}/${path}`, 'utf8'); // vitest runs from the repo root

// The iOS app opens these pages: nothing in them may lead to a place that sells plans (App Store 3.1.1).
it.each(['terms', 'privacy', 'privacy-it', 'privacy-es', 'help', 'delete-account'])('%s.html has no link to the prices or to Paddle', (page) => {
  const links = [...read(`public/legal/${page}.html`).matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
  expect(links.length).toBeGreaterThan(0);
  expect(links.filter((l) => /pricing|prezzi|precios|paddle|checkout/i.test(l))).toEqual([]);
});

describe('Terms of Service: plans, billing and refunds', () => {
  const terms = read('public/legal/terms.html');
  const section = terms.slice(terms.indexOf('<h2 id="plans">'), terms.indexOf('<h2>7.'));

  it('has its own section, no longer "free of charge"', () => {
    expect(section.length).toBeGreaterThan(0);
    expect(terms).not.toMatch(/currently offered free of charge/);
  });

  it('names the plans and who sells them', () => {
    for (const s of ['Free', 'Pro', 'Bandleader', 'Paddle', 'Merchant of Record', 'app store']) expect(section).toContain(s);
  });

  it('says how the trial, renewal and cancellation work', () => {
    expect(section).toMatch(/14-day/);
    expect(section).toMatch(/no card/i);
    expect(section).toMatch(/renews automatically/);
    expect(section).toMatch(/cancel at any time/i);
    expect(section).toMatch(/end of the period you paid for/);
  });

  it('promises no email of ours before a renewal: nothing sends one (walk 12-28, G9)', () => {
    expect(section).not.toMatch(/email reminder|remind you|send you a reminder/i);
    expect(section).toMatch(/The day it renews is always shown in the app/);
  });

  it('defines founding bands without the beta (BandWith is official since Dec 2026)', () => {
    // A founding band = a rehearsal or gig before paid plans start; matches
    // plan_settings.founding_rules.launch_date (migration 220).
    expect(terms).not.toMatch(/\bbeta\b/i);
    expect(section).toMatch(/Founding bands\.<\/strong> A band that created at least one rehearsal or gig before paid plans start/);
  });

  it('has a refund policy with an anchor the checkout can link to', () => {
    expect(section).toContain('id="refunds"');
    expect(section).toMatch(/full refund/);
    expect(section).toMatch(/within 14 days/);
  });

  it('says what happens to a band when a paid plan ends', () => {
    expect(section).toMatch(/back to Free/);
    expect(section).toMatch(/nothing is deleted/i);
  });

  it('shows no prices', () => {
    expect(section).not.toMatch(/[$€£]\s?\d/);
  });

  it('band payments stay outside BandWith', () => {
    expect(terms).toMatch(/We are not a party to them and we don't handle payments between you, your band and your clients/);
  });
});

const editions = {
  en: { file: 'public/legal/privacy.html', purchases: /Purchases/ },
  it: { file: 'public/legal/privacy-it.html', purchases: /Acquisti/ },
  es: { file: 'public/legal/privacy-es.html', purchases: /Compras/ },
};

describe.each(Object.entries(editions))('Privacy Policy (%s): paid plans', (_lang, e) => {
  const policy = read(e.file);

  it('names Paddle, RevenueCat and the app stores as providers', () => {
    expect(policy).toMatch(/<tr><td>Paddle\.com Market Ltd<\/td>/);
    expect(policy).toMatch(/<tr><td>RevenueCat, Inc\.<\/td>/);
    expect(policy).toMatch(/<tr><td>Apple (and|e|y) Google, (for|per|por) [^<]*app[^<]*<\/td>/);
  });

  it('says which purchase data we keep, without card numbers', () => {
    expect(policy).toContain('id="purchases"');
    expect(policy).toMatch(e.purchases);
  });

  it('says the day it was updated', () => {
    expect(policy).toMatch(/(December|dicembre|diciembre de) 2026|(January|gennaio|enero de) 2027/);
  });
});
