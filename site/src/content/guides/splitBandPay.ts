/** /guides/split-band-pay/: four ways to share one gig's money, the same $2,400 night in each, and a calculator. */
import { split } from './math';
import { esc, field, hero, nextPage, questions, sheet } from './parts';

const usd = (n: number) => `$${n.toLocaleString('en-US')}`;

/* Rooftop Session, Aurora Rooftop, Brooklyn: what comes in, what goes out first. */
const FEE = 2400;
const COSTS: [string, number][] = [['Sound engineer', 300], ['Gas and tolls', 70], ['Parking', 50]];
const costs = COSTS.reduce((t, [, n]) => t + n, 0);
const LEFT = FEE - costs;
const base = { fee: FEE, costs, sub: 0, fund: 0, players: 5, leader: 0, gear: 0 };
const equal = split(base), lead = split({ ...base, leader: 1 }), gear = split({ ...base, gear: 0.5 }), withSub = split({ ...base, sub: 300, players: 4 });
const FIXED: [string, number][] = [['Sara', 400], ['Nico', 350], ['Tom', 350], ['Lena', 300]];
const kept = LEFT - FIXED.reduce((t, [, n]) => t + n, 0);

/** The shares drawn to scale: one block per person, as wide as their money. */
const bar = (list: [string, number][]) => `<ul class="gb">${list.map(([n, v], i) => `<li style="flex-grow:${v}"${i ? '' : ' class="first"'}><span>${n}</span><b>${usd(v)}</b></li>`).join('')}</ul>`;
const five = (leo: number, tom: number, one: number): [string, number][] => [['Leo', leo], ['Sara', one], ['Nico', one], ['Tom', tom], ['Lena', one]];

const WAYS: [title: string, how: string, list: [string, number][], fits: string, watch: string][] = [
  ['Equal shares', 'Take out the costs, then divide by the people on stage.', five(equal.player, equal.player, equal.player), 'A band of friends where everyone does a bit of everything.', 'If one person does all the booking, say thanks out loud. Or look at the next one.'],
  ['A share for the leader', 'The person who books, answers the client and drives the van gets two shares instead of one.', five(lead.leader, lead.player, lead.player), 'Bands where one person does the office work.', 'Agree on what the extra share pays for, or it turns into a grudge.'],
  ['A share for the gear', 'Tom brings the PA and gets half a share more. Renting one would cost money too.', five(gear.player, gear.gear, gear.player), 'Bands that use one member’s PA, van or rehearsal room.', 'Decide who pays when a speaker blows.'],
  ['Fixed fees', 'Everyone knows their number before they say yes. The leader keeps what’s left and carries the risk.', [['Leo', kept], ...FIXED], 'Wedding bands, big lineups and nights with subs.', 'When a gig pays less than planned, the leader is the one who earns less.'],
];
const ways = `<ol class="gwy">${WAYS.map(([t, how, list, fits, watch]) => `<li><h3>${t}</h3><p>${esc(how)}</p>${bar(list)}<dl><div><dt>Works for</dt><dd>${esc(fits)}</dd></div><div><dt>Watch out</dt><dd>${esc(watch)}</dd></div></dl></li>`).join('')}</ol>`;

const night = `<dl class="gsum"><div><dt>Fee from the client</dt><dd>${usd(FEE)}</dd></div>${COSTS.map(([n, v]) => `<div><dt>${n}</dt><dd>−${usd(v)}</dd></div>`).join('')}<div class="tot"><dt>Left to share</dt><dd>${usd(LEFT)}</dd></div></dl>`;

const mix = `<div class="gtx"><p>Now say Lena is sick and Ivo plays keys for a fixed ${usd(300)}. That comes out first, right after the costs, and the four members split the remaining ${usd(LEFT - 300)}.</p></div>${bar([['Leo', withSub.player], ['Sara', withSub.player], ['Nico', withSub.player], ['Tom', withSub.player], ['Ivo', 300]])}<div class="gtx"><p>Ivo said yes to a number, so the number doesn’t change: not if the bar was full, and not if parking cost double.</p></div>`;

const AGREE: [string, string][] = [
  ['What comes out first', 'Gas, parking, sound, commission. Write the list once, and keep the receipts.'], ['Who gets more, and why', 'Booking, driving, gear. Put a number on it.'],
  ['What a sub gets', 'A fixed amount, said before they say yes.'], ['When the money moves', 'That night, or when the client’s transfer lands. Pick one.'],
  ['What happens if it’s canceled', 'Who keeps the deposit, and how you share it.'], ['Whether the band keeps some', 'A small slice of every gig pays for strings, ads and the next recording.'],
];
const agree = `<ol class="gst g3">${AGREE.map(([t, x]) => `<li><h3>${t}</h3><p>${esc(x)}</p></li>`).join('')}</ol>`;

const calc = `<form class="gcalc" id="pay-calc" data-calc="pay" novalidate><div class="gcalc-in">
  ${field('fee', 'Fee from the client', '$', FEE, 0, 100000, 50)}${field('costs', 'Costs', '$', costs, 0, 100000, 10)}${field('sub', 'Fixed fees for subs', '$', 300, 0, 100000, 10)}
  ${field('players', 'Members sharing the rest', 'people', 4, 1, 30, 1)}${field('leader', 'Extra for the leader', 'shares', 0.5, 0, 3, 0.25)}${field('gear', 'Extra for the gear', 'shares', 0, 0, 3, 0.25)}${field('fund', 'For the band fund', '%', 0, 0, 50, 1)}</div>
  <div class="gcalc-out" aria-live="polite"><p>Each member gets</p><output data-out="player" class="xl"></output><dl><div data-row="leader"><dt>The leader</dt><dd data-out="leader"></dd></div><div data-row="gear"><dt>Who brings the gear</dt><dd data-out="gear"></dd></div><div data-row="sub"><dt>Subs, fixed</dt><dd data-out="sub"></dd></div><div data-row="fund"><dt>For the band fund</dt><dd data-out="fund"></dd></div><div data-row="over"><dt>Left over from rounding</dt><dd data-out="over"></dd></div></dl><p class="gwarn" data-warn hidden>Costs and subs add up to more than the fee.</p></div></form>
  <p class="gmore">Nothing you type here leaves this page.</p>`;

const QA: [string, string][] = [
  ['How do bands split pay?', 'Most ways come down to four: equal shares, an extra share for the leader, an extra share for whoever brings the gear, or a fixed fee for each player. Take the costs out first in every case.'],
  ['Do band members get paid equally?', 'Often, but it isn’t a rule. Equal shares are fair when the work is equal. When one person books, drives or owns the PA, many bands add a share for that.'],
  ['How do members of a band get paid?', 'Usually the client pays one person, who pays the others by bank transfer, a payment app or cash. Write down each amount and the date you paid it, so nobody has to remember.'],
  ['Should the bandleader earn more?', 'If the leader finds the gigs, writes the quotes and answers for the band, an extra half share or full share is a fair place to start. Say it before the gig.'],
  ['How much should you pay a sub?', 'A fixed fee you agree on before they say yes. A useful starting point is what a member gets on a similar night, plus travel if it’s far.'],
];

export const splitBandPay = () => hero({
  lines: ['How to split', 'band pay.'],
  lead: 'Take out the costs, pay the subs what you agreed, then share the rest: equally, or with something more for the leader or the gear. Agree on it before the gig.',
  to: ['#calculator', 'Do the math'],
}) +
  sheet('b', 'night', 'One night, $2,400', 'Rooftop Session, at Aurora Rooftop in Brooklyn. Five on stage: Leo leads and plays bass, Sara sings, Nico is on drums, Tom on guitar and Lena on keys.', night) +
  sheet('c', 'ways', 'Four ways to share it', 'Same night, same $1,980. Each block is as wide as the money.', ways) +
  sheet('b', 'sub', 'When there’s a sub', 'You can mix two ways. This one is easy to explain.', mix) +
  sheet('k', 'calculator', 'Do it with your numbers', '', calc) +
  sheet('l', 'agree', 'Agree before the gig', 'Ten minutes now save a bad ride home.', agree) +
  sheet('b', 'app', 'Keep it out of the group chat', '', `<div class="gtx"><p class="big">In BandWith you write each player’s fee on the gig. You mark a member’s pay as sent, and they confirm it arrived.</p><p>Members see their own fee and nobody else’s. Costs, subs and what’s still owed stay with the gig, so you don’t have to scroll back through a year of messages.</p><p><a class="allq" href="/features/money/">How pay works in BandWith<i data-i="right"></i></a></p></div>`) +
  questions(QA) +
  nextPage('/guides/how-many-songs-in-a-setlist/', 'How many songs in a setlist', 'From 30 minutes to four hours, with a calculator.');
