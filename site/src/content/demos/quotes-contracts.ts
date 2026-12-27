/**
 * Quotes & contracts demo markup: "Be the client" (script: ui/demos/quotes-contracts.ts,
 * styles: styles/demos/quotes-contracts.css). Left, the client's personal quote page
 * (labels from src/quote/strings.ts, the real /quote.html); right, Leo's phone with
 * the quote on Leo's phone (Academy: client-quote-page, client-confirmation, quote-to-gig).
 * Amounts in dollars, no tax line: the total, $2,400, is the band fee the gig gets; the deposit is 25% of it.
 */
import { dayLabel, DEMO, longDay } from '../demoDates';

const ico = (id: string) => `<svg class="ico" aria-hidden="true"><use href="#i-${id}"/></svg>`;

const hero =
  `<p class="qc__p qc__hello" data-qd-hello>Hi Emma Parker, Velvet Static sent you this quote. Have a look, then accept it, decline it or ask a question.</p>` +
  `<section class="qc qc--ink qc--hero">` +
  `<p class="qc__k">Velvet Static · Quote ${DEMO.quoteRef}</p>` +
  `<h3 class="qc__h1">Hudson Valley Wedding</h3>` +
  `<dl class="qc__dl">` +
  `<dt>Date</dt><dd>${longDay(DEMO.gig)}</dd>` +
  `<dt>Time</dt><dd>8:30 PM–12:30 AM</dd>` +
  `<dt>Venue</dt><dd>Glenwood Manor</dd>` +
  `<dt>City</dt><dd>Rhinebeck, NY</dd>` +
  `<dt>Guests</dt><dd>140</dd>` +
  `<dt>Line-up</dt><dd>5 musicians</dd>` +
  `</dl><p class="qc__sum"><span>Total</span><strong>$2,400</strong></p></section>`;

const items =
  `<section class="qc"><h3 class="qc__h2">What’s in the quote</h3>` +
  `<ul class="qc__items">` +
  `<li><span><b>MAIN BAND</b><em>5pc band · two sets</em></span><strong>$2,100.00</strong></li>` +
  `<li><span><b>MUSICAL PRODUCTION</b><em>Sound and lights</em></span><strong>$300.00</strong></li>` +
  `</ul><div class="qc__tot">` +
  `<p class="qc__grand"><span>Total</span><span>$2,400.00</span></p>` +
  `<p><span>Deposit 25%</span><span>$600.00</span></p>` +
  `<p><span>Valid until</span><span>${dayLabel(DEMO.quoteUntil)}</span></p>` +
  `</div></section>`;

const answer =
  `<section class="qc" data-qd-answer><h3 class="qc__h2">Does it work for you?</h3>` +
  `<label class="qc__k qc__lab" for="qd-name">Your full name</label>` +
  `<input class="qc__in" id="qd-name" type="text" autocomplete="off" maxlength="80" placeholder="e.g. Emma Parker" data-qd-name />` +
  `<p class="qc__err" id="qd-name-err" data-qd-err="name" hidden>Type your full name to accept.</p>` +
  `<div class="qc__check"><input type="checkbox" id="qd-check" data-qd-check /><label for="qd-check">I accept this quote (${DEMO.quoteRef}, version 1).</label></div>` +
  `<p class="qc__err" id="qd-check-err" data-qd-err="check" hidden>Tick the box to confirm.</p>` +
  `<button type="button" class="qc__btn qc__btn--lime" data-qd-act="accept">${ico('check')}<span>Accept the quote</span></button>` +
  `<p class="qc__mute">Your name, the date and the time are saved as your acceptance of this quote. It is not a legal signature: if a contract is needed, Velvet Static will send it to you to sign separately.</p>` +
  `<details class="qc__dec" data-qd-decline><summary>Decline the quote</summary>` +
  `<label class="qc__k qc__lab" for="qd-reason">Reason (optional)</label>` +
  `<textarea class="qc__in" id="qd-reason" rows="2" maxlength="200" placeholder="e.g. we chose another date" data-qd-reason></textarea>` +
  `<button type="button" class="qc__btn qc__btn--light" data-qd-act="decline">${ico('x')}<span>Decline</span></button>` +
  `</details></section>`;

const chat =
  `<section class="qc" data-qd-chat><h3 class="qc__h2">Questions or changes?</h3>` +
  `<p class="qc__mute">Write to Velvet Static. Their answer appears on this page: keep the link to come back.</p>` +
  `<div class="qc__thread" data-qd-thread></div>` +
  `<label class="qc__k qc__lab" for="qd-msg">Your message</label>` +
  `<textarea class="qc__in" id="qd-msg" rows="3" maxlength="300" placeholder="e.g. Could you play one more set?" data-qd-msg>Could you play one more set after dinner?</textarea>` +
  `<p class="qc__err" data-qd-err="msg" hidden>Write a message first.</p>` +
  `<button type="button" class="qc__btn qc__btn--light" data-qd-act="send">${ico('send')}<span>Send message</span></button></section>`;

export const markup = () =>
  `<div class="qd" data-qd-demo>` +
  `<div class="qd__bar"><p class="qd__hint mono">${ico('lock')}You are Emma Parker · no account, no app</p>` +
  `<button type="button" class="qd__reset" data-qd-reset>${ico('refresh')}Start over</button></div>` +
  `<div class="qd__floor">` +
  `<div class="qd__client"><p class="qd__who"><span class="tag">Client</span>The personal link</p>` +
  `<div class="qdb"><div class="qdb__chrome" aria-hidden="true"><i></i><i></i><i></i><span>${ico('lock')}Velvet Static · Quote ${DEMO.quoteRef}</span></div>` +
  `<div class="qdb__page" tabindex="0" role="region" aria-label="Emma Parker’s quote page" data-qd-page>` +
  `<div data-qd-status></div><div class="qc__cols"><div class="qc__col">${hero}${items}</div><div class="qc__col">${answer}${chat}</div></div><p class="qc__foot">BandWith</p></div></div>` +
  `<p class="qd__echo" data-qd-echo aria-hidden="true"></p></div>` +
  `<div class="qd__leo"><p class="qd__who"><span class="tag tag--ink">Admin</span>Leo M. · the quote in the app</p>` +
  `<div class="qdp" data-qd-phone></div></div>` +
  `</div>` +
  `<ol class="qd__log mono" data-qd-log aria-live="polite" aria-label="What happened"></ol>` +
  `<noscript><p class="qd__nojs">The demo needs JavaScript. Here is the quote as Leo sees it in the app:</p><img src="/shots/quote-client-confirmation@phone.webp" alt="A quote in the app: its state and the client’s message" width="390" height="844" /></noscript>` +
  `</div>`;
