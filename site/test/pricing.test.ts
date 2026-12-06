/**
 * /pricing/ (content/pricing.ts): the owner's plans of 2026-12-05 as the site
 * shows them. Every amount comes from FIGURES only; the answers carry no price;
 * Bandleader is for people who run two or more bands; members never pay.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { JSDOM } from 'jsdom';
import { FIGURES, PLANS, PLAN_ANSWERS, COMPARE } from '../src/content/pricing';
import { pricingPage } from '../src/content/pricingRender';
import { faqPage } from '../src/content/answersRender';
import { englishPage } from '../tools/pages';

const SRC = readFileSync(path.resolve(__dirname, '../src/content/pricing.ts'), 'utf8');
const doc = new JSDOM(`<main>${pricingPage()}</main>`).window.document;

describe('pricing page', () => {
  it('shows Free, Pro and Bandleader in that order, each with its card', () => {
    expect(PLANS.map((p) => p.id)).toEqual(['free', 'pro', 'bandleader']);
    expect([...doc.querySelectorAll('.plan')].map((e) => e.id)).toEqual(['free', 'pro', 'bandleader']);
  });

  it('every amount on the page comes from FIGURES (one place to change them)', () => {
    const body = SRC.slice(SRC.indexOf('export type Plan'));
    expect(body.match(/\$\d/g), 'a dollar amount outside FIGURES').toBeNull();
    const amounts = new Set([...doc.querySelectorAll('.plan__amt')].map((e) => e.textContent));
    for (const a of [FIGURES.pro.month, FIGURES.pro.year, FIGURES.bandleader.month, FIGURES.bandleader.year, FIGURES.founding.pro.month, FIGURES.founding.pro.year]) expect(amounts).toContain(a);
  });

  it('Bandleader is for people who run two or more bands', () => {
    const b = PLANS.find((p) => p.id === 'bandleader')!;
    expect(b.who).toMatch(/two or more bands/);
    expect(b.note).toMatch(/at least two bands/);
  });

  it('the principle and the members: free music, stage, people and money; members never pay', () => {
    expect(doc.querySelector('.prhead__title')?.textContent).toBe('Pay only to work with clients.');
    const names = [...doc.querySelectorAll('.prnever__list b')].map((e) => e.textContent);
    expect(names).toEqual(expect.arrayContaining(['Music', 'The stage', 'People', 'Money']));
    expect(PLAN_ANSWERS.find((q) => /Who pays/.test(q.q))?.a).toMatch(/Members and deputies never pay/);
  });

  it('the answers carry no price, and /faq/ has them under Plans', () => {
    for (const { a } of PLAN_ANSWERS) expect(a).not.toMatch(/\$\s?\d/);
    const faq = new JSDOM(faqPage()).window.document;
    const plans = faq.querySelector('#plans');
    expect(plans).not.toBeNull();
    expect([...plans!.querySelectorAll('summary')].map((s) => s.textContent)).toEqual(PLAN_ANSWERS.map((x) => x.q));
  });

  it('the table has a row per line and four columns', () => {
    const rows = [...doc.querySelectorAll('.prcompare__t tbody tr')];
    expect(rows).toHaveLength(COMPARE.length);
    for (const r of rows) expect(r.children).toHaveLength(4);
  });

  it('the paid plans link nowhere to buy: a band admin chooses them in the app', () => {
    for (const id of ['pro', 'bandleader']) expect(doc.querySelector(`#${id} .plan__act a`)).toBeNull();
    expect(doc.querySelector('#free .plan__act a')?.getAttribute('href')).toContain('src=site-pricing');
  });

  it('is in the header, the menu and the footer of every page', () => {
    const html = englishPage('index.html');
    const page = new JSDOM(html).window.document;
    expect(page.querySelector('.nav__deck a[href="/pricing/"]')).not.toBeNull();
    expect(page.querySelector('.sheet__util a[href="/pricing/"]')).not.toBeNull();
    expect(page.querySelector('.foot a[href="/pricing/"]')).not.toBeNull();
  });

  it('says how paying works and links the refund policy', () => {
    expect(doc.querySelector('.prbill__more a[href$="terms.html#refunds"]')).not.toBeNull();
    expect(doc.querySelector('.prbill__list')?.textContent).toMatch(/Paddle/);
  });
});
