/**
 * Build-time HTML of /pricing/ (<!--@pricing-page-->) from content/pricing.ts.
 * Plain HTML: the plans, the table and the answers are in the page for people
 * without scripts and for crawlers.
 */
import { BILLING, COMPARE, FIGURES, FOUNDING, NEVER_PAID, PAID_SOON, PLANS, PLAN_ANSWERS, perMonth, yearlySaving, type Plan } from './pricing';
import { qaList } from './answersRender';
import { signupUrl, viaWeb } from './site';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const arrow = (name = 'arrow-right') => `<svg class="ico btn__arrow" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const check = '<svg class="ico" aria-hidden="true"><use href="#i-check"/></svg>';
const TERMS_REFUNDS = 'https://app.bandwith.fun/legal/terms.html#refunds';

/** One amount and its period, on one line. */
const line = (amount: string, per: string) =>
  `<span class="plan__line"><b class="plan__amt">${esc(amount)}</b><span class="plan__per">${esc(per)}</span></span>`;

/**
 * The price. A paid plan carries both periods; the Monthly / Yearly switch
 * (radios, CSS :has) shows one: .p-year by default, .p-month when Monthly is chosen.
 */
function cost(p: Plan) {
  if ('amount' in p.cost) return `<div class="plan__price">${line(p.cost.amount, p.cost.per)}</div>`;
  return (
    `<div class="plan__price plan__price--year p-year">${line(p.cost.year, 'a year')}<span class="plan__permo">${esc(perMonth(p.cost.year))} a month, billed yearly</span></div>` +
    `<div class="plan__price plan__price--month p-month">${line(p.cost.month, 'a month')}<span class="plan__permo">Billed monthly</span></div>`
  );
}

function card(p: Plan) {
  const cta =
    p.id === 'free'
      ? `<a class="btn btn--ink plan__btn" href="${signupUrl('site-pricing')}" data-web-door>Start free ${arrow('arrow-up-right')}</a>${viaWeb('site-pricing')}` +
        `<p class="plan__soon plan__soon--free">No card needed.</p>`
      : `<button type="button" class="btn plan__btn plan__btn--soon" aria-disabled="true" aria-describedby="${p.id}-soon">${esc(PAID_SOON.button)}</button>` +
        `<p class="plan__soon" id="${p.id}-soon">${esc(PAID_SOON.help)}</p>`;
  return (
    `<article class="plan plan--${p.id}" id="${p.id}" aria-labelledby="${p.id}-h">` +
      `<header class="plan__head"><h2 class="plan__name" id="${p.id}-h">${esc(p.name)}</h2><p class="plan__who">${esc(p.who)}</p></header>` +
      `<div class="plan__cost">${cost(p)}</div>` +
      `<p class="mono plan__unit">${esc(p.unit)}</p>` +
      `<ul class="plan__facts">${p.facts.map((f) => `<li>${check}<span>${esc(f)}</span></li>`).join('')}</ul>` +
      (p.note ? `<p class="plan__note">${esc(p.note)}</p>` : '') +
      `<div class="plan__act">${cta}</div>` +
    `</article>`
  );
}

/** Monthly / Yearly: two native radios, Yearly checked, so it works before (and without) any script. */
function periodSwitch() {
  const opt = (value: 'month' | 'year', label: string, extra = '') =>
    `<input type="radio" name="period" id="period-${value}" value="${value}"${value === 'year' ? ' checked' : ''} />` +
    `<label for="period-${value}">${label}${extra}</label>`;
  return (
    `<fieldset class="prswitch"><legend class="sr-only">Billing period</legend>` +
      `<div class="prswitch__seg">${opt('month', 'Monthly')}${opt('year', 'Yearly', ` <span class="prswitch__save">Save ${yearlySaving()}%</span>`)}</div>` +
    `</fieldset>`
  );
}

export function pricingPage() {
  const F = FIGURES;
  const head =
    `<section class="prhead" aria-labelledby="pr-h"><div class="wrap">` +
      `<p class="label"><span class="led"></span>Plans</p>` +
      `<h1 class="h1 prhead__title" id="pr-h" data-split>Free to play. Pay for clients and a separate click.</h1>` +
      `<p class="lead prhead__lead">Music, the stage, your people and your money are free on every plan, with your backing track as it is. A band pays to work with clients, or to have the click on the right.</p>` +
      `<p class="prhead__note"><span class="cap-line__led" aria-hidden="true"></span><span>Start free, no card. Paid plans from January 1, 2027. With an account made before that day, every band you create has Pro free until March 31, 2027.</span></p>` +
    `</div></section>`;

  const plans =
    `<section class="prplans" aria-label="The plans"><div class="wrap">${periodSwitch()}` +
      `<div class="prplans__grid">${PLANS.map(card).join('')}</div>` +
    `</div></section>`;

  const never =
    `<section class="sec prnever" aria-labelledby="never-h"><div class="wrap prnever__grid">` +
      `<div><p class="label">On every plan</p><h2 class="h2" id="never-h" data-split>Never<br />behind a plan.</h2></div>` +
      `<ul class="prnever__list">${NEVER_PAID.map((n) => `<li><b>${esc(n.name)}</b><span>${esc(n.line)}</span></li>`).join('')}</ul>` +
    `</div></section>`;

  const table =
    `<section class="sec sec--bone prcompare" aria-labelledby="cmp-h" data-light><div class="wrap">` +
      `<p class="label">Side by side</p><h2 class="h2" id="cmp-h" data-split>Every plan,<br />line by line.</h2>` +
      `<div class="prcompare__scroll" tabindex="0" role="region" aria-labelledby="cmp-h"><table class="prcompare__t">` +
        `<thead><tr><th scope="col"><span class="sr-only">Feature</span></th><th scope="col">Free</th><th scope="col">Pro</th><th scope="col">Bandleader</th></tr></thead>` +
        `<tbody>${COMPARE.map(([row, ...cells]) => `<tr><th scope="row">${esc(row)}</th>${cells.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>` +
      `</table></div>` +
    `</div></section>`;

  const fp = F.founding;
  const foundPlan = (id: 'pro' | 'bandleader', name: string) => {
    const row = (per: 'month' | 'year', label: string) =>
      `<p class="prfound__price p-${per}">` +
        `<span class="sr-only">Regular price</span><s class="prfound__was">${esc(F[id][per])}</s>` +
        `<span class="sr-only">Founding price</span><b class="plan__amt">${esc(fp[id][per])}</b><span class="plan__per">${label}</span>` +
      `</p>`;
    return `<div class="prfound__plan" data-plan="${id}"><h3 class="prfound__name">${esc(name)}</h3>${row('year', 'a year')}${row('month', 'a month')}</div>`;
  };
  const founding =
    `<section class="prfound" id="founding" aria-labelledby="found-h"><div class="wrap"><div class="prfound__panel">` +
      `<div class="prfound__top">` +
        `<div><p class="label"><span class="led"></span>The first bands</p><h2 class="h2" id="found-h" data-split>Founding bands.</h2></div>` +
        `<p class="lead prfound__who">${esc(FOUNDING.who)}</p>` +
      `</div>` +
      // The same two radios as above the cards: these labels only switch them, so the panel needs no scroll back up.
      `<div class="prfound__seg" aria-hidden="true"><label for="period-month">Monthly</label><label for="period-year">Yearly</label></div>` +
      `<div class="prfound__prices">${foundPlan('pro', 'Pro')}${foundPlan('bandleader', 'Bandleader')}</div>` +
      `<ol class="prfound__steps">${FOUNDING.steps.map(([when, what], i) => `<li><span class="mono prfound__n">0${i + 1}</span><b>${esc(when)}</b><span>${esc(what)}</span></li>`).join('')}</ol>` +
      `<p class="prfound__keep">${esc(FOUNDING.keep)}</p>` +
    `</div></div></section>`;

  const billing =
    `<section class="sec prbill" aria-labelledby="bill-h"><div class="wrap prbill__grid">` +
      `<div><p class="label">Paying</p><h2 class="h2" id="bill-h" data-split>How paying works.</h2></div>` +
      `<div><ul class="prbill__list">${BILLING.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>` +
      `<p class="prbill__more"><a href="${TERMS_REFUNDS}">Refund policy</a> · <a href="https://app.bandwith.fun/legal/terms.html#plans">Terms: plans and billing</a></p></div>` +
    `</div></section>`;

  const answers =
    `<section class="sec sec--bone faq answers" id="questions" aria-labelledby="prqa-h" data-light><div class="wrap faq__grid">` +
      `<div><p class="label">Questions</p><h2 class="h2" id="prqa-h" data-split>Asked<br />and answered.</h2>` +
      `<a class="answers__all" href="/faq/#plans">All questions ${arrow()}</a></div>` +
      qaList(PLAN_ANSWERS) +
    `</div></section>`;

  return head + plans + founding + never + table + billing + answers;
}
