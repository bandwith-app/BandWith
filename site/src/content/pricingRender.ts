/**
 * Build-time HTML of /pricing/ (<!--@pricing-page-->) from content/pricing.ts.
 * Plain HTML: the plans, the table and the answers are in the page for people
 * without scripts and for crawlers.
 */
import { BILLING, COMPARE, FIGURES, FOUNDING, NEVER_PAID, PLANS, PLAN_ANSWERS, type Plan } from './pricing';
import { qaList } from './answersRender';
import { signupUrl } from './site';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const arrow = (name = 'arrow-right') => `<svg class="ico btn__arrow" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const check = '<svg class="ico" aria-hidden="true"><use href="#i-check"/></svg>';
const TERMS_REFUNDS = 'https://app.bandwith.fun/legal/terms.html#refunds';

function price(pairs: Plan['price']) {
  return pairs
    .map(([amount, per], i) => `<span class="plan__price">${i ? '<span class="plan__or">or</span>' : ''}<b class="plan__amt">${esc(amount)}</b><span class="plan__per">${esc(per)}</span></span>`)
    .join('');
}

function card(p: Plan) {
  const cta =
    p.id === 'free'
      ? `<a class="btn btn--ink plan__btn" href="${signupUrl('site-pricing')}" data-web-door>Start free ${arrow('arrow-up-right')}</a>`
      : `<p class="mono plan__soon">Chosen in the app, by a band admin</p>`;
  return (
    `<article class="plan plan--${p.id}" id="${p.id}" aria-labelledby="${p.id}-h">` +
      `<header class="plan__head"><h2 class="plan__name" id="${p.id}-h">${esc(p.name)}</h2><p class="plan__who">${esc(p.who)}</p></header>` +
      `<div class="plan__cost">${price(p.price)}</div>` +
      `<p class="mono plan__unit">${esc(p.unit)}</p>` +
      `<ul class="plan__facts">${p.facts.map((f) => `<li>${check}<span>${esc(f)}</span></li>`).join('')}</ul>` +
      (p.note ? `<p class="plan__note">${esc(p.note)}</p>` : '') +
      `<div class="plan__act">${cta}</div>` +
    `</article>`
  );
}

export function pricingPage() {
  const F = FIGURES;
  const head =
    `<section class="prhead" aria-labelledby="pr-h"><div class="wrap">` +
      `<p class="label"><span class="led"></span>Plans</p>` +
      `<h1 class="h1 prhead__title" id="pr-h" data-split>Pay only to work with clients.</h1>` +
      `<p class="lead prhead__lead">Music, the stage, your people and your money are free on every plan. A band pays when it works with clients like a business.</p>` +
      `<p class="prhead__beta"><span class="cap-line__led" aria-hidden="true"></span><span>Everything is free during the beta. Paid plans start when it ends: every band hears from us first, and founding bands get ${F.founding.months} months of Pro.</span></p>` +
    `</div></section>`;

  const plans = `<section class="prplans" aria-label="The plans"><div class="wrap prplans__grid">${PLANS.map(card).join('')}</div></section>`;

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
  const founding =
    `<section class="sec prfound" id="founding" aria-labelledby="found-h"><div class="wrap prfound__grid">` +
      `<div><p class="label"><span class="led"></span>Beta bands</p><h2 class="h2" id="found-h" data-split>Founding bands.</h2></div>` +
      `<div class="prfound__body">` +
        `<p class="lead">${esc(FOUNDING.who)}</p>` +
        `<p>${esc(FOUNDING.gets)}</p>` +
        `<dl class="prfound__prices">` +
          `<div><dt>Pro, founding price</dt><dd class="plan__cost">${price([[fp.pro.month, 'a month'], [fp.pro.year, 'a year']])}</dd></div>` +
          `<div><dt>Bandleader, founding price</dt><dd class="plan__cost">${price([[fp.bandleader.month, 'a month'], [fp.bandleader.year, 'a year']])}</dd></div>` +
        `</dl>` +
        `<p>${esc(FOUNDING.keep)}</p>` +
      `</div>` +
    `</div></section>`;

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

  return head + plans + never + table + founding + billing + answers;
}
