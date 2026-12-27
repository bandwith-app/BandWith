import { gsap } from 'gsap';
import { DEMO, monthDay } from '../../content/demoDates';

/**
 * Fees & payouts: Hudson Valley Wedding is over. Leo's phone shows Your turn
 * on Home and the Money sheet; Sara's phone shows only her own payout.
 * Labels and rules are the app's (YourTurnList.tsx, FeePayoutsContent.tsx,
 * src/lib/payouts.ts, migration 221):
 * - the musicians are paid after the client: until the client has paid in
 *   full their rows have no button, and the sheet says to mark that first;
 * - an admin taps Mark as sent: the payout reads Sent, "Not received yet";
 * - the musician taps Received on their own phone: then it is Received.
 * Deputies are not paid out in BandWith: the five here are the band's members.
 */

export type Musician = { id: string; name: string; ini: string; role: string; fee: number };
export const BAND_FEE = 2400;
export const MUSICIANS: Musician[] = [
  { id: 'leo', name: 'Leo M.', ini: 'LM', role: 'Bass', fee: 480 },
  { id: 'sara', name: 'Sara', ini: 'SA', role: 'Vocals', fee: 400 },
  { id: 'nico', name: 'Nico', ini: 'NI', role: 'Drums', fee: 420 },
  { id: 'tom', name: 'Tom', ini: 'TO', role: 'Guitar', fee: 420 },
  { id: 'lena', name: 'Lena P.', ini: 'LP', role: 'Keys', fee: 180 },
];
export type Role = 'admin' | 'member';
/** Where a payout stands (src/lib/payouts.ts, PayoutState): due, sent by the admin, paid once the musician confirms. */
export type Payout = 'due' | 'sent' | 'paid';
export type MoneyState = { pay: Record<string, Payout>; clientPaid: boolean; role: Role };

export const initialMoney = (): MoneyState => ({ pay: {}, clientPaid: false, role: 'admin' });
export const payoutOf = (s: MoneyState, id: string): Payout => s.pay[id] ?? 'due';
/** The shares wait for the client's money (sharesLocked in the app). */
export const locked = (s: MoneyState) => !s.clientPaid;
export const setClientPaid = (s: MoneyState, clientPaid: boolean): MoneyState => ({ ...s, clientPaid });
/** The admin taps Mark as sent: the payout is Sent. Nothing moves while the shares are locked. */
export const pay = (s: MoneyState, id: string): MoneyState =>
  locked(s) || payoutOf(s, id) !== 'due' ? s : { ...s, pay: { ...s.pay, [id]: 'sent' } };
/** The musician taps Received on their own phone: Received. */
export const received = (s: MoneyState, id: string): MoneyState =>
  payoutOf(s, id) !== 'sent' ? s : { ...s, pay: { ...s.pay, [id]: 'paid' } };
export const due = (s: MoneyState) => MUSICIANS.filter((m) => payoutOf(s, m.id) === 'due');
export const dueTotal = (s: MoneyState) => due(s).reduce((t, m) => t + m.fee, 0);
export const sentCount = (s: MoneyState) => MUSICIANS.filter((m) => payoutOf(s, m.id) === 'sent').length;
export const paidCount = (s: MoneyState) => MUSICIANS.filter((m) => payoutOf(s, m.id) === 'paid').length;
export const payoutsTotal = () => MUSICIANS.reduce((t, m) => t + m.fee, 0);
export const bandFund = () => BAND_FEE - payoutsTotal();

export const usd = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;

/**
 * The log line after Mark as sent: who, and what is still due. One sentence per
 * musician, with the amount as the only moving part, so the Italian and
 * Spanish dictionaries hold it for every order of taps
 * (site/test/demo-money.test.ts).
 */
export const sentLine = (m: Musician, left: number) =>
  `${m.name} · Sent · ${left ? `<b>${usd(left)}</b> still due` : '<b>nothing left to pay</b> · the gig leaves Your turn on Home'}`;
export const receivedLine = (m: Musician) => `${m.name} · <b>Received</b>`;
const BADGE: Record<Payout, string> = { due: 'OWED', sent: 'SENT', paid: 'RECEIVED' };
const badge = (p: Payout) => `<span class="mdp__badge${p === 'paid' ? ' is-paid' : ''}">${BADGE[p]}</span>`;
const GIG = `Hudson Valley Wedding · ${monthDay(DEMO.gig)}`, PAID = monthDay(DEMO.paidOut);
/** The amount and the gig under the admin's turn: what the client owes first, then what the band is owed. */
export const turnMeta = (s: MoneyState) => (locked(s) ? `${usd(BAND_FEE)} · ${GIG}` : `${usd(dueTotal(s))} to ${due(s).length} · ${GIG}`);

/** What each role's phone holds, for the side panel. A member never gets the band's numbers. */
export function seesList(s: MoneyState) {
  if (s.role === 'admin') return [
    { yes: true, what: 'Band fee', v: usd(BAND_FEE) },
    { yes: true, what: 'Every musician’s fee', v: `Five fees · ${usd(payoutsTotal())}` },
    { yes: true, what: 'Band fund', v: usd(bandFund()) },
    { yes: true, what: 'Whether the client has paid', v: s.clientPaid ? 'Paid in full' : 'Not yet' },
    { yes: true, what: 'Who confirmed their payout', v: `${paidCount(s)} of ${MUSICIANS.length}` },
  ];
  return [
    { yes: true, what: 'Her own fee', v: usd(MUSICIANS[1].fee) },
    { yes: true, what: 'Owed, sent or received', v: { due: 'Owed', sent: 'Sent', paid: 'Received' }[payoutOf(s, 'sara')] },
    { yes: false, what: 'The band fee', v: 'Not on her phone' },
    { yes: false, what: 'Other people’s fees', v: 'Not on her phone' },
    { yes: false, what: 'Band fund and deposit', v: 'Not on her phone' },
    { yes: false, what: 'Whether the client has paid', v: 'Not on her phone' },
    { yes: false, what: 'Marking pay as sent', v: 'Admins only' },
  ];
}

/** One row of Home's "Your turn" list: a title, a line under it and the action. */
const turn = (title: string, meta: string, action: string, amount = false) =>
  `<p class="mdp__lab mdp__turn">Your turn · 1</p><div class="mdp__home"><div class="mdp__hrow"><p class="mdp__ht"${amount ? ' data-md-own-title' : ''}>${title}</p>` +
  `<button type="button" class="mdp__view" data-k="view" data-md-act="view">${action}</button></div><p class="mdp__k">${meta}</p></div>`;
const noTurn = `<p class="mdp__lab mdp__turn">Your turn</p><p class="mdp__none">Nothing needs you right now</p>`;

/** FeePayoutsContent's line over the list: what is sent goes when nobody is left to confirm. */
export const counted = (s: MoneyState) => (sentCount(s) === 0 && paidCount(s) > 0 ? `MUSICIANS · ${paidCount(s)} RECEIVED OF ${MUSICIANS.length}`
  : `MUSICIANS · ${sentCount(s)} SENT · ${paidCount(s)} RECEIVED OF ${MUSICIANS.length}`);

function adminHtml(s: MoneyState) {
  const d = due(s);
  const total = dueTotal(s);
  const lock = locked(s);
  const home = !d.length ? noTurn
    : lock ? turn('Still to collect', turnMeta(s), 'Request balance')
      : turn('Payouts due', turnMeta(s), 'Mark as sent');
  const rows = MUSICIANS.map((m) => {
    const p = payoutOf(s, m.id);
    const sub = p === 'due' ? '' : `<small>${p === 'sent' ? 'Sent' : 'Received'} · ${PAID}</small>${p === 'sent' && m.id !== 'leo' ? '<small class="is-warn">Not received yet</small>' : ''}`;
    // Who is still owed gets Mark as sent, once the client has paid; the admin confirms their own payout with Received.
    const act = p === 'due' && lock ? '' : p === 'due'
      ? `<button type="button" class="mdp__pay" data-k="pay-${m.id}" data-md-act="pay" data-id="${m.id}" aria-label="Mark as sent: ${m.name}">Mark as sent</button>`
      : p === 'sent' && m.id === 'leo'
        ? `<button type="button" class="mdp__pay" data-k="rec-${m.id}" data-md-act="received" data-id="${m.id}">Received</button>`
        : p === 'paid' ? `<i class="mdp__tick" aria-hidden="true"><svg class="ico"><use href="#i-check"/></svg></i>` : '';
    return `<li class="mdp__row is-${p}"><i class="mdp__ini">${m.ini}</i><span class="mdp__nm"><span>${m.name} · ${m.role}</span>${sub}</span>` +
      `<span class="mdp__fee">${usd(m.fee)}</span>${act}</li>`;
  }).join('');
  return `<div class="mdp__screen" data-md-screen>` +
    `<p class="mdp__k"><span class="mdp__dot"></span>Admin</p><p class="mdp__h1">Velvet Static</p>${home}` +
    `<div class="mdp__sheet" data-md-own tabindex="-1"><span class="mdp__grab"></span><p class="mdp__k">Admin only</p><p class="mdp__h2">Money</p>` +
    `<p class="mdp__lab">Band fee</p><p class="mdp__big">${usd(BAND_FEE)}</p>` +
    (lock ? `<div class="mdp__lock"><p><b>The client · Not paid yet</b><span>The client hasn’t paid yet. Mark the payment, then pay the band.</span></p></div>` : '') +
    (total > 0 ? `<p class="mdp__due"><span>PAYOUTS DUE · ${d.length}</span><b data-md-due="sheet">${usd(total)}</b></p>` : '') +
    `<p class="mdp__lab">${counted(s)}</p><ul class="mdp__rows">${rows}</ul>` +
    `<p class="mdp__fund"><span>Band fund (${Math.round((bandFund() / BAND_FEE) * 100)}%)</span><b>${usd(bandFund())}</b></p>` +
    `</div></div>`;
}

function memberHtml(s: MoneyState) {
  const sara = MUSICIANS[1];
  const p = payoutOf(s, 'sara');
  const home = p === 'paid' ? noTurn
    : p === 'sent' ? turn(`${usd(sara.fee)} sent to you`, GIG, 'Confirm', true)
      : turn(`You’re owed ${usd(sara.fee)}`, GIG, 'Open', true);
  const own = p === 'due' ? ''
    : `<div class="mdp__got"><p class="mdp__k">${p === 'sent' ? 'Sent' : 'Received'} · ${PAID}</p>` +
      (p === 'sent' ? `<button type="button" class="mdp__all" data-k="rec-sara" data-md-act="received" data-id="sara"><svg class="ico" aria-hidden="true"><use href="#i-check"/></svg>Received</button><p class="mdp__hint">Tap when the money has arrived.</p>` : '') + `</div>`;
  return `<div class="mdp__screen" data-md-screen>` +
    `<p class="mdp__k"><span class="mdp__dot mdp__dot--m"></span>Member</p><p class="mdp__h1">Velvet Static</p>${home}` +
    `<div class="mdp__sheet" data-md-own tabindex="-1"><span class="mdp__grab"></span><p class="mdp__k">Hudson Valley Wedding</p><p class="mdp__h2">Your fee</p>` +
    `<div class="mdp__own"><div><p class="mdp__big">${usd(sara.fee)}</p></div>${badge(p)}</div>${own}</div></div>`;
}

export function initMoneyDemo(root: HTMLElement | null, reduce: boolean) {
  if (!root) return;
  const phone = root.querySelector<HTMLElement>('[data-md-phone]');
  const sees = root.querySelector<HTMLElement>('[data-md-sees]');
  const log = root.querySelector<HTMLElement>('[data-md-log]');
  const radios = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-md-role]'));
  const client = root.querySelector<HTMLButtonElement>('[data-md-client]');
  if (!phone) return;
  root.classList.add('is-live');
  let s = initialMoney();

  const say = (msg: string) => {
    if (!log) return;
    const li = document.createElement('li');
    li.innerHTML = msg;
    log.prepend(li);
    while (log.children.length > 4) log.lastElementChild?.remove();
    if (!reduce) gsap.fromTo(li, { autoAlpha: 0, y: -8 }, { autoAlpha: 1, y: 0, duration: 0.4 });
  };

  const render = (from?: number) => {
    const focusKey = (document.activeElement as HTMLElement | null)?.dataset?.k;
    const scroll = phone.querySelector('[data-md-screen]')?.scrollTop ?? 0;
    phone.innerHTML = s.role === 'admin' ? adminHtml(s) : memberHtml(s);
    phone.dataset.role = s.role;
    const scr = phone.querySelector<HTMLElement>('[data-md-screen]');
    if (scr) scr.scrollTop = scroll;
    // Payouts due counts down (or up) from the amount before the tap.
    const to = dueTotal(s);
    if (from !== undefined && from !== to && !reduce) {
      const els = phone.querySelectorAll<HTMLElement>('[data-md-due]');
      const o = { v: from };
      gsap.to(o, { v: to, duration: 0.6, ease: 'power2.out', onUpdate: () => els.forEach((el) => { el.textContent = usd(o.v); }) });
    }
    if (sees) {
      sees.innerHTML = `<p class="md__lab mono">On ${s.role === 'admin' ? 'Leo’s' : 'Sara’s'} phone</p><ul>` +
        seesList(s).map((x) => `<li class="${x.yes ? 'is-yes' : 'is-no'}"><svg class="ico" aria-hidden="true"><use href="#i-${x.yes ? 'check' : 'eye-off'}"/></svg><span>${x.what}</span><b>${x.v}</b></li>`).join('') + `</ul>`;
    }
    radios.forEach((r) => { const on = r.dataset.mdRole === s.role; r.setAttribute('aria-checked', String(on)); r.tabIndex = on ? 0 : -1; });
    if (client) { client.setAttribute('aria-checked', String(s.clientPaid)); client.classList.toggle('is-on', s.clientPaid); }
    if (focusKey) phone.querySelector<HTMLElement>(`[data-k="${focusKey}"]`)?.focus({ preventScroll: true });
  };

  const setRole = (role: Role, focus = false) => {
    if (role === s.role) return;
    s = { ...s, role };
    if (reduce) render();
    else gsap.timeline()
      .to(phone, { autoAlpha: 0, y: 14, scale: 0.97, duration: 0.2, ease: 'power2.in' })
      .add(() => render())
      .to(phone, { autoAlpha: 1, y: 0, scale: 1, duration: 0.45, ease: 'power3.out' });
    if (focus) radios.find((r) => r.dataset.mdRole === role)?.focus();
    say(role === 'member'
      ? `Sara’s phone · her own fee, <b>${usd(MUSICIANS[1].fee)} · ${BADGE[payoutOf(s, 'sara')]}</b>. No band fee, no one else’s fee`
      : `Leo’s phone · <b>${usd(dueTotal(s))}</b> still to pay out`);
  };

  radios.forEach((r) => {
    r.addEventListener('click', () => setRole(r.dataset.mdRole as Role));
    r.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
      e.preventDefault();
      setRole(s.role === 'admin' ? 'member' : 'admin', true);
    });
  });

  phone.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-md-act]');
    if (!b) return;
    const before = dueTotal(s);
    const m = MUSICIANS.find((x) => x.id === b.dataset.id);
    if (b.dataset.mdAct === 'pay' && m) {
      const next = pay(s, m.id);
      if (next === s) return;
      s = next;
      render(before);
      say(sentLine(m, dueTotal(s)));
    } else if (b.dataset.mdAct === 'received' && m) {
      const next = received(s, m.id);
      if (next === s) return;
      s = next;
      render();
      say(receivedLine(m));
    } else if (b.dataset.mdAct === 'view') {
      const own = phone.querySelector<HTMLElement>('[data-md-own]');
      own?.focus({ preventScroll: true });
      own?.scrollIntoView?.({ block: 'nearest' });
      if (own && !reduce) gsap.fromTo(own, { boxShadow: '0 0 0 0 rgba(213,251,70,.8)' }, { boxShadow: '0 0 0 12px rgba(213,251,70,0)', duration: 0.7 });
    }
  });

  client?.addEventListener('click', () => {
    s = setClientPaid(s, !s.clientPaid);
    render();
    say(s.clientPaid ? 'The client paid in full · <b>now mark what you send each player</b>' : 'The client still owes · <b>the band waits</b>');
  });

  root.querySelector<HTMLButtonElement>('[data-md-reset]')?.addEventListener('click', () => {
    s = initialMoney();
    if (log) log.innerHTML = '';
    render();
    say(`The show is over · <b>${usd(dueTotal(s))}</b> to pay out to five musicians`);
  });

  render();
  say(`The show is over · <b>${usd(dueTotal(s))}</b> to pay out to five musicians`);
}
