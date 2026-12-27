/**
 * The band contract: who, when, where, for how much, and what happens if it's
 * called off. A starting point: every term is the example's, written in a
 * field, and nothing here says what a law asks for.
 */
import { DEMO } from '../../content/demoDates';
import { INTL_LOCALE } from '../../i18n/langs';
import { amount, dayText, fill, flawed, lines, missingIn, str, type Ctx, type Paper, type Values } from './form';
import type { Block, Fact } from './doc';
import { currencyIn, money, parseMoney, parsePaid, plain } from './money';

/** The balance, when both amounts can be read. */
function balance(v: Values) {
  const fee = parseMoney(str(v, 'fee')), dep = parsePaid(str(v, 'deposit')), wrong = flawed(contract, v).length > 0;
  return { wrong, over: !wrong && fee != null && dep != null && dep > fee, due: wrong || fee == null || (dep ?? 0) > fee ? null : fee - (dep ?? 0) };
}
const cur = (v: Values, c: Ctx) => str(v, 'currency') || currencyIn(c.lang);

export const contract: Paper = {
  id: 'contract', who: 'client', title: 'Performance agreement',
  groups: [
    { name: 'About the band', fields: [{ k: 'band', l: 'Band name', must: true }, { k: 'bandBy', l: 'Who signs for the band' }, { k: 'bandAddr', l: 'Address', max: 160 }, { k: 'bandMail', l: 'Phone or email' }] },
    { name: 'The client', fields: [{ k: 'client', l: 'Client', must: true, hint: 'A person, a venue or a company' }, { k: 'clientBy', l: 'Who signs for the client' }, { k: 'clientAddr', l: 'Address', max: 160 }, { k: 'clientMail', l: 'Phone or email' }] },
    { name: 'The gig', fields: [
      { k: 'event', l: 'Event' }, { k: 'date', l: 'Date', kind: 'date', must: true }, { k: 'venue', l: 'Place', must: true, wide: true, max: 160 },
      { k: 'loadin', l: 'Load-in', max: 40 }, { k: 'soundcheck', l: 'Soundcheck', max: 40 }, { k: 'start', l: 'Music from', max: 40, must: true }, { k: 'end', l: 'Until', max: 40, must: true }, { k: 'breaks', l: 'Sets and breaks', wide: true, max: 160 },
    ] },
    { name: 'The money', fields: [
      { k: 'fee', l: 'Fee', kind: 'money', must: true, max: 24 }, { k: 'currency', l: 'Currency', kind: 'pick' }, { k: 'deposit', l: 'Deposit', kind: 'money', max: 24, paid: true }, { k: 'depositBy', l: 'Deposit due', max: 80 },
      { k: 'balanceBy', l: 'Balance due', wide: true, max: 160 }, { k: 'pay', l: 'How it’s paid', wide: true, max: 160 }, { k: 'late', l: 'If it runs longer', wide: true, max: 160 },
    ] },
    { name: 'Who provides what', fields: [{ k: 'bandGives', l: 'The band provides', kind: 'area', rows: 3 }, { k: 'clientGives', l: 'The client provides', kind: 'area', rows: 4 }] },
    { name: 'If it’s called off', note: 'These terms are an example. Write what the two of you agreed.', fields: [{ k: 'offClient', l: 'If the client cancels', kind: 'area', rows: 3 }, { k: 'offBand', l: 'If the band cancels', kind: 'area', rows: 3 }, { k: 'offNobody', l: 'If nobody could prevent it', kind: 'area', rows: 3 }] },
    { name: 'Anything else', fields: [{ k: 'other', l: 'Other terms', kind: 'area', rows: 4 }] },
  ],
  example: (say, lang) => ({
    band: 'Velvet Static', bandBy: 'Leo M.', bandAddr: '27 Sample St, Brooklyn, NY', bandMail: '(555) 010-0142',
    client: 'Emma Parker', clientBy: 'Emma Parker', clientAddr: '9 Example Ave, Beacon, NY', clientMail: 'emma@example.com',
    event: say('Hudson Valley Wedding'), date: DEMO.gig, venue: 'Glenwood Manor, 14 Orchard Rd, Rhinebeck, NY',
    loadin: say('3:00 PM'), soundcheck: say('4:30 PM'), start: say('8:30 PM'), end: say('12:30 AM'), breaks: say('Three sets of 60 minutes, with two breaks'),
    fee: plain(240000, lang), currency: currencyIn(lang), deposit: plain(60000, lang), depositBy: say('When both have signed'), balanceBy: say('On the night, before the band leaves'), pay: say('By check or bank transfer to the band'), late: say('Agreed with the band first, for an extra fee'),
    bandGives: lines(say, 'Five musicians and their instruments', 'PA and lights for a room of 150 people', 'A mix of background songs for the breaks'),
    clientGives: lines(say, 'A dry, flat space of at least 16 × 12 ft', 'Two separate power circuits next to the stage', 'Parking for one van, close to the entrance', 'A hot meal and water for five people'),
    offClient: say('Up to 60 days before the date, the band keeps the deposit and nothing else is owed. Later than that, half of the fee is owed, deposit included.'),
    offBand: say('The band gives the deposit back within 14 days. Before that, it offers the client a band of the same level, if there is one.'),
    offNobody: say('Bad weather, illness, a closed venue: the two agree on a new date and the deposit moves to it. If there’s no new date, the deposit goes back to the client.'),
    other: lines(say, 'A musician who can’t come is replaced by a sub of the same level.', 'Any change to this agreement is written down and accepted by both.'),
  }),
  missing: (v) => missingIn(contract, v),
  stop: (v) => [...flawed(contract, v), ...(balance(v).over ? ['deposit'] : [])],
  sums: (v, c) => {
    const b = balance(v);
    return { label: c.say('Balance'), value: b.due == null ? '' : money(b.due, cur(v, c), c.lang), warn: b.wrong ? c.say('One of the amounts needs fixing, so there’s no total yet.') : b.over ? c.say('The deposit is more than the fee.') : '' };
  },
  doc: (v, c) => {
    const { say, lang, blank } = c, s = (k: string) => str(v, k), b = balance(v), cu = cur(v, c);
    const f = (l: string, x: string): Fact => ({ l: say(l), s: x });
    const need = (k: string) => blank || !!s(k);
    const h = (n: number, x: string): Block => ({ k: 'h', s: `${n}. ${say(x)}` });
    const area = (k: string, l: string, room: number): Block[] => (need(k) ? [{ k: 'text', l: say(l), s: s(k), room }] : []);
    const row = (...p: ([string, string] | false | '')[]) => p.filter(Boolean).map((x) => f(...(x as [string, string])));
    const sections: [string, Block[]][] = [
      ['The gig', [{ k: 'facts', rows: [
        ...(need('event') ? [row(['Event', s('event')])] : []), row(['Date', dayText(s('date'), INTL_LOCALE[lang])]), row(['Place', s('venue')]),
        row(need('loadin') && ['Load-in', s('loadin')], need('soundcheck') && ['Soundcheck', s('soundcheck')]), row(['Music from', s('start')], ['Until', s('end')]), ...(need('breaks') ? [row(['Sets and breaks', s('breaks')])] : []),
      ].filter((r) => r.length) }]],
      ['The money', [{ k: 'facts', rows: [
        row(['Fee', amount(s('fee'), cu, lang)]),
        ...(need('deposit') ? [row(['Deposit', amount(s('deposit'), cu, lang, true)], ['Due', s('depositBy')])] : []),
        row(['Balance', b.due == null ? '' : money(b.due, cu, lang)], ['Due', s('balanceBy')]),
        ...(need('pay') ? [row(['How it’s paid', s('pay')])] : []), ...(need('late') ? [row(['If it runs longer', s('late')])] : []),
      ] }]],
      ['Who provides what', [...area('bandGives', 'The band provides', 3), ...area('clientGives', 'The client provides', 4)]],
      ['If it’s called off', [...area('offClient', 'If the client cancels', 2), ...area('offBand', 'If the band cancels', 2), ...area('offNobody', 'If nobody could prevent it', 2)]],
      ['Anything else', need('other') ? [{ k: 'text', s: s('other'), room: 3 }] : []],
    ];
    const line = '____________________________';
    return { title: say('Performance agreement'), blank, blocks: [
      { k: 'title', s: say('Performance agreement') },
      { k: 'text', s: fill(say('This agreement is between {band}, the band, and {client}, the client.'), { band: s('band') || line, client: s('client') || line }) },
      { k: 'facts', rows: [
        ...(need('bandAddr') || need('clientAddr') ? [row(['Band address', s('bandAddr')], ['Client address', s('clientAddr')])] : []),
        ...(need('bandMail') || need('clientMail') ? [row(['Band contact', s('bandMail')], ['Client contact', s('clientMail')])] : []),
      ] },
      ...sections.filter(([, x]) => x.length).flatMap(([name, x], i): Block[] => [h(i + 1, name), ...x]),
      { k: 'h', s: say('Signatures') },
      { k: 'sign', words: [say('Name'), say('Signature'), say('Date')], who: [{ h: say('For the band'), name: s('bandBy') }, { h: say('For the client'), name: s('clientBy') }] },
    ] };
  },
};
