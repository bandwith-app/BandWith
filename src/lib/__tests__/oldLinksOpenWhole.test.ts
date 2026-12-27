import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pageListeners } from '@/test/pageListeners';
import { QUOTE_STRINGS } from '../../quote/strings';
import { CONTRACT_STRINGS } from '../../contract/strings';
import { RIDER_STRINGS } from '../../rider/strings';
import { DEPUTY_STRINGS } from '../../deputy/strings';
import made from './fixtures/quotes-1.1.0.json';

/**
 * The links that bands sent with 1.1.0 open on the pages of today: whole, with every value that was sent, and with
 * the one thing the reader is there to do. A quote is kept as it was sent, so `quotes-1.1.0.json` was written by
 * 1.1.0's own buildClientQuoteSnapshot and buildClientBalance (commit b8dcfbee3); don't rewrite it with today's.
 * The other three are read from the database: here they have only what a 1.1.0 band could have put there.
 */
type Json = Record<string, unknown>;
const LANGS = ['en', 'it', 'es', 'fr', 'de', 'pt'] as const;
const quotes = made as unknown as Record<(typeof LANGS)[number], { full: Json; balance: Json; options?: Json; least?: Json }>;

let answers: Record<string, unknown> = {};
let close = () => {};
beforeEach(() => {
  close = pageListeners();
  vi.useFakeTimers({ now: new Date('2026-12-28T15:00:00Z') });
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const fn = String(url).split('/rpc/')[1];
    // A function that isn't there answers as the server does.
    return { ok: fn in answers, status: fn in answers ? 200 : 404, json: async () => answers[fn] ?? null, text: async () => '' } as Response;
  }));
});
afterEach(() => {
  close();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const pages = {
  quote: () => import('../../quote'),
  contract: () => import('../../contract'),
  rider: () => import('../../rider'),
  deputy: () => import('../../deputy'),
};
const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
async function open(page: keyof typeof pages, lang: string, given: Record<string, unknown>) {
  answers = given;
  vi.resetModules();
  document.body.innerHTML = '<main id="app"></main>';
  window.history.replaceState(null, '', `/${page}.html?t=${'a'.repeat(64)}&l=${lang}`);
  await pages[page]();
  await vi.advanceTimersByTimeAsync(5);
  const texts: string[] = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) texts.push(n.textContent ?? '');
  const text = flat(texts.join(' '));
  expect(text).not.toMatch(/undefined|\bnull\b|NaN|Invalid Date|\[object|\{\w+\}/);
  return {
    text,
    has: (...all: string[]) => {
      for (const one of all) for (const line of one.split('\n')) expect(text).toContain(flat(line));
    },
    button: (name: string) => {
      const b = [...document.querySelectorAll('button')].find((x) => flat(x.textContent ?? '') === name);
      expect(b, name).toBeTruthy();
      expect(b!.disabled).toBe(false);
    },
  };
}
/** Every word the client was sent, apart from the page's own keys, what 1.1.0's page didn't show (the kind of event) and the sums, which the page writes itself. */
const words = (v: unknown, key = ''): string[] => {
  if (typeof v === 'string') return ['contentKey', 'keyBase', 'conditionsSig', 'eventType', 'totalLabel', 'amountLabel', 'currency', 'date', 'dueDate', 'validUntil', 'start', 'end', 'stripeUrl', 'id'].includes(key) ? [] : [v];
  if (Array.isArray(v)) return v.flatMap((x) => words(x, key));
  return v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => words(x, k)) : [];
};

/** As 1.1.0's page wrote a sum. */
const money = (lang: string, n: number) => flat(new Intl.NumberFormat(lang, { style: 'currency', currency: 'USD', maximumFractionDigits: n % 1 ? 2 : 0 }).format(n));
/** The rows of the sums: each a name and its value. */
const sums = () => [...document.querySelectorAll('.totals > div')].map((row) => {
  expect(row.children).toHaveLength(2);
  return [...row.children].map((x) => flat(x.textContent ?? ''));
});

/** The one place with this: its words, whole. */
const only = (selector: string, root: ParentNode = document) => {
  const all = [...root.querySelectorAll(selector)];
  expect(all, selector).toHaveLength(1);
  return flat(all[0].textContent ?? '');
};
const say = (s: string, v: Record<string, string>) => flat(s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? ''));

describe('a quote sent by 1.1.0', () => {
  const view = (lang: string, quote: Json, over: Json = {}) => {
    const { pay, ...sent } = quote;
    const v = {
      status: 'viewed', lang, band_name: 'Velvet Static', client_name: 'Nora Patel', version: 1, updated_at: null, pdf_url: null, accepted_name: null, accepted_at: null,
      declined_at: null, decline_reason: null, expired: false, messages: [], quote: over.status === 'accepted' ? { ...sent, pay } : sent, ...over,
    };
    return { bw_quote_link_seen: v, bw_quote_link_view: v };
  };
  const yes = { status: 'accepted', accepted_name: 'Nora Patel', accepted_at: '2026-12-20T15:00:00Z' };
  const without = (q: Json, ...keys: string[]) => Object.fromEntries(Object.entries(q).filter(([k]) => !keys.includes(k)));

  it.each(LANGS)('opens whole and can be accepted (%s)', async (lang) => {
    const q = quotes[lang].full;
    const page = await open('quote', lang, view(lang, q));
    page.has('Velvet Static', ...words(without(q, 'pay')));
    page.button(QUOTE_STRINGS[lang].accept);
  });

  it('has every sum, as it was sent', async () => {
    const page = await open('quote', 'en', view('en', quotes.en.full));
    page.has('$3,800', '$600', '$400', '$500', '$180', '$320', '$125', '$5,925', '−$592.50', '$5,332.50', '$446.60', '$5,779.10', '$1,733.73', '8:30 PM–11:30 PM', 'Jun 12, 2099', 'April 20, 2099');
  });

  it('has its packages to choose from', async () => {
    const q = quotes.en.options!;
    const page = await open('quote', 'en', view('en', q));
    const options = q.options as { label: string; totalLabel?: string }[];
    expect(options).toHaveLength(2);
    page.has('Trio', '$2,400', 'Full band', '$4,800');
    // Each with its own price.
    const priced = (rows: string, name: string) => [...document.querySelectorAll(rows)].map((o) => [only(name, o), only('.amt', o).replace(QUOTE_STRINGS.en.chosen, '').trim()]);
    expect(priced('label.opt', 'b')).toEqual([['Trio', '$2,400'], ['Full band', '$4,800']]);
    // Before one is picked the ticket and the bar say the quote's own total; then the one picked.
    const total = () => [only('[data-testid="ticket-total"]'), only('.actionbar b')];
    expect(total()).toEqual([money('en', q.total as number), money('en', q.total as number)]);
    for (const [i, sum] of [[1, '$4,800'], [0, '$2,400']] as const) {
      const pick = document.querySelectorAll<HTMLInputElement>('input[name="quote-option"]')[i];
      pick.checked = true;
      pick.dispatchEvent(new Event('change', { bubbles: true }));
      expect(total()).toEqual([sum, sum]);
      expect(priced('label.opt', 'b')).toEqual([['Trio', '$2,400'], ['Full band', '$4,800']]);
    }
    // Once accepted they are a list, with the same prices.
    await open('quote', 'en', view('en', q, yes));
    const list = [...document.querySelectorAll('.items')].slice(-1)[0];
    expect([...list.querySelectorAll('li')].map((o) => [only('.what b', o), only('.amt', o)])).toEqual([['Trio', '$2,400'], ['Full band', '$4,800']]);
  });

  it('opens with little in it, and with the first kind of summary', async () => {
    const few = await open('quote', 'en', view('en', quotes.en.least!, { client_name: null }));
    few.has('MAIN BAND', '$900', 'Sales tax 21%', '$189', '$1,089');
    few.button(QUOTE_STRINGS.en.accept);
    const first = without(quotes.en.full, 'conditions', 'payOnPage', 'vatRate', 'contentKey', 'keyBase', 'conditionsSig', 'pay');
    const page = await open('quote', 'en', view('en', first));
    page.has('$5,779.10', 'Two parking spots by the door.');
    page.button(QUOTE_STRINGS.en.accept);
  });

  it.each(LANGS)('says how to pay the deposit once accepted, and that it came in (%s)', async (lang) => {
    const { pay } = quotes[lang].full as { pay: { bank: { label: string; value: string }[]; reference: string; stripeUrl: string } };
    const page = await open('quote', lang, view(lang, quotes[lang].full, yes));
    page.has(...pay.bank.flatMap((r) => [r.label, r.value]), pay.reference);
    // By card: the deposit, the same sum as above it and on the bank row.
    const S = QUOTE_STRINGS[lang];
    const asked = money(lang, (quotes[lang].full as { deposit: { amount: number } }).deposit.amount);
    expect(only(`a[href="${pay.stripeUrl}"]`)).toBe(say(S.payCard, { amount: asked }));
    expect(only('[data-testid="deposit-pay"] .big')).toBe(asked);
    expect(only('[data-copy="dep-amount"]')).toBe(asked);
    // 1.1.0 could record a deposit without its amount.
    const came = await open('quote', lang, view(lang, quotes[lang].full, { ...yes, deposit_paid: true }));
    came.has(QUOTE_STRINGS[lang].depositPaidTitle);
  });

  it.each(LANGS)('has the balance as it was sent (%s)', async (lang) => {
    const { full, balance } = quotes[lang];
    const page = await open('quote', lang, view(lang, full, { ...yes, deposit_paid: true, balance, balance_at: '2026-12-21T15:00:00Z', balance_paid: false }));
    page.has(...words(balance));
    const S = QUOTE_STRINGS[lang];
    const { total, received, amount } = balance as { total: number; received: { label: string; amount: number }[]; amount: number };
    expect(received).toHaveLength(2);
    // The sums, by hand: 5,779.10 − 1,733.73 − 200 = 3,845.37.
    expect([total, ...received.map((r) => r.amount), amount]).toEqual([5779.1, 1733.73, 200, 3845.37]);
    const rows = sums();
    for (const [name, value] of [[S.total, money(lang, total)], ...received.map((r) => [r.label, `−${money(lang, r.amount)}`]), [S.balanceRow, money(lang, amount)]]) {
      expect(rows.filter(([n]) => n === name), name).toEqual([[name, value]]);
      expect(rows.filter(([, v]) => v === value), value).toEqual([[name, value]]);
    }
    // In this order, at the end: the total, what came in, what is left.
    expect(rows.slice(-4).map(([n]) => n)).toEqual([S.total, ...received.map((r) => r.label), S.balanceRow]);
    // And large at the top, as on the row.
    expect([...document.querySelectorAll('[data-testid="balance-amount"]')].map((x) => flat(x.textContent ?? ''))).toEqual([money(lang, amount)]);
    // On the button that pays by card, on the bank row and on the bar at the bottom.
    expect(only(`a[href="${balance.stripeUrl}"]`)).toBe(say(S.payCard, { amount: money(lang, amount) }));
    expect(only('[data-copy="amount"]')).toBe(money(lang, amount));
    expect(only('.actionbar b')).toBe(money(lang, amount));
    // What is already in, of the total: 1,733.73 + 200 = 1,933.73.
    const soFar = say(S.paidOf, { paid: money(lang, 1933.73), total: money(lang, total) });
    expect(only('.progress-row span:first-child')).toBe(soFar);
    expect(flat(document.querySelector('.progress')!.getAttribute('aria-label')!)).toBe(soFar);
    // The quote's own total stays on its ticket.
    expect(only('[data-testid="ticket-total"]')).toBe(money(lang, 5779.1));
  });

  it.each(LANGS)('paid in full: the whole of the whole (%s)', async (lang) => {
    const { full, balance } = quotes[lang];
    const S = QUOTE_STRINGS[lang];
    await open('quote', lang, view(lang, full, { ...yes, deposit_paid: true, balance, balance_at: '2026-12-21T15:00:00Z', balance_paid: true, balance_paid_at: '2026-12-22T15:00:00Z' }));
    expect(only('.progress-row span:first-child')).toBe(say(S.paidOf, { paid: money(lang, 5779.1), total: money(lang, 5779.1) }));
    expect(sums().slice(-1)).toEqual([[S.balanceRow, money(lang, 0)]]);
  });

  it.each(LANGS)('has each sum of the quote on a row of its own, once (%s)', async (lang) => {
    const q = quotes[lang].full as { subtotal: number; discount: number; net: number; vatLabel: string; vat: number; total: number; deposit: { percent: number; amount: number }; items: { label: string; amount: number }[] };
    await open('quote', lang, view(lang, q));
    const S = QUOTE_STRINGS[lang];
    expect(sums().slice(0, 6)).toEqual([
      [S.subtotal, money(lang, q.subtotal)],
      [S.discount, `−${money(lang, q.discount)}`],
      [S.net, money(lang, q.net)],
      [q.vatLabel, money(lang, q.vat)],
      [S.total, money(lang, q.total)],
      [S.deposit.replace('{percent}', String(q.deposit.percent)), money(lang, q.deposit.amount)],
    ]);
    // The same total on the ticket and on the bar.
    expect(only('[data-testid="ticket-total"]')).toBe(money(lang, q.total));
    expect(only('.actionbar b')).toBe(money(lang, q.total));
    const items = [...document.querySelectorAll('.items > li')].map((li) => [flat(li.querySelector('.what b')?.textContent ?? ''), flat(li.querySelector('.amt')?.textContent ?? '')]);
    expect(items).toEqual(q.items.map((i) => [i.label, money(lang, i.amount)]));
  });
});

describe('a contract sent by 1.1.0', () => {
  const deal = {
    title: 'Performance agreement', type: 'contract', status: 'sent', band_name: 'Velvet Static', client_name: 'Nora Patel', event_name: 'Harbor Room summer party', event_date: '2099-06-12',
    expires_at: '2099-04-20', content: 'The fee is $3,600.\nA deposit confirms the date.', sent_at: '2026-12-20T15:00:00Z', signed_at: null, updated_at: '2026-12-20T15:00:00Z',
  };
  it.each(LANGS)('opens whole, with its copy to save (%s)', async (lang) => {
    const page = await open('contract', lang, { bw_contract_view: deal });
    page.has('Performance agreement', 'Velvet Static', 'Nora Patel', 'Harbor Room summer party', '2099', deal.content);
    page.button(CONTRACT_STRINGS[lang].download);
  });
  it('opens with its words only', async () => {
    const page = await open('contract', 'en', { bw_contract_view: { ...deal, client_name: null, event_name: null, event_date: null, expires_at: null, sent_at: null } });
    page.has('Performance agreement', deal.content);
  });
});

describe('a rider sent by 1.1.0', () => {
  const stage = {
    plots: [{ id: 'full', name: 'Full band', width_m: 7.3, depth_m: 4.9, items: [{ id: 'dr', kind: 'player', code: 'DR', label: 'Drums', x: 0.5, y: 0.24 }, { id: 'vx', kind: 'player', code: 'VX', label: 'Vocals', x: 0.5, y: 0.7, lead: true }, { id: 'w1', kind: 'wedge', x: 0.5, y: 0.9 }] }],
    plot_extras: { full: [{ id: 'p', kind: 'power', x: 0.12, y: 0.06, count: 2, amps: 20, label: 'Back wall' }] },
    show_info: { contact_name: 'Leo Marino', contact_role: 'Band leader', contact_phone: '+1 (914) 555-0142', doors: '17:30', curfew: '00:30' },
    inputs: [{ id: 'c0', source: 'Kick', mic: 'Beta 52', kind: 'mic', who: 'Marta', itemId: 'dr' }, { id: 'c4', source: 'Lead vocal', mic: 'SM58', kind: 'mic', who: 'Ava', itemId: 'vx' }],
    input_details: { c0: { stand: 'short', notes: 'Inside the shell' } },
    monitor_mixes: [{ id: 'm1', kind: 'wedge', who: 'Ava', wants: 'Voice and keys', items: ['w1'] }],
    mixer: 'X32', band_brings: ['Backline', 'In-ear rack'], venue_provides: ['PA and monitors'], venue_agreed: false,
  };
  const rider = {
    title: 'Technical rider', version: 4, notes: 'Two 20 A circuits.\nLoad-in through the barn doors.', band_name: 'Velvet Static', event_title: 'Hudson Valley Wedding', event_date: '2099-06-12',
    start_time: '19:00:00', end_time: '23:00:00', load_in_time: '15:00:00', soundcheck_time: '16:30:00', venue_name: 'Rhinecliff Barn', venue_city: 'Rhinecliff, NY',
  };
  it.each(LANGS)('opens whole and can be answered (%s)', async (lang) => {
    const page = await open('rider', lang, { bw_rider_view: { ...rider, stage_units: 'imperial', stage }, bw_rider_answer_view: { version: 4, open: true, answer: null, answered_version: null } });
    page.has('Velvet Static', 'Hudson Valley Wedding', 'Rhinecliff Barn', 'Rhinecliff, NY', 'v4', rider.notes, 'Full band', 'Drums', 'Vocals', 'Leo Marino', 'Band leader', '+1 (914) 555-0142', 'Back wall');
    page.has('Kick', 'Beta 52', 'Marta', 'Inside the shell', 'Lead vocal', 'SM58', 'Ava', 'Voice and keys', 'X32', 'Backline', 'In-ear rack', 'PA and monitors');
    page.button(RIDER_STRINGS[lang].looksGood);
    page.button(RIDER_STRINGS[lang].needsChanges);
  });
  it('opens with the first kind of stage, and with none', async () => {
    // Before plot_extras, input_details, show_info and monitor_mixes; the units and the answer came later too.
    const { plots, inputs, mixer, band_brings, venue_provides, venue_agreed } = stage;
    const older = await open('rider', 'en', { bw_rider_view: { ...rider, stage: { plots, inputs, mixer, band_brings, venue_provides, venue_agreed } } });
    older.has('Drums', 'Vocals', 'Kick', 'Lead vocal', 'Backline', 'PA and monitors', rider.notes);
    const none = await open('rider', 'en', { bw_rider_view: { ...rider, stage: null } });
    none.has('Hudson Valley Wedding', 'Rhinecliff Barn', rider.notes);
  });
});

describe('a sub request sent by 1.1.0', () => {
  const ask = {
    status: 'pending', deputy_name: 'Sam Rivera', role: 'Bass', fee: 250, currency: 'USD', reply_note: null, band_name: 'Velvet Static', event_title: 'Rooftop Session', event_date: '2099-06-12',
    start_time: '20:00:00', end_time: '23:00:00', load_in_time: '17:00:00', soundcheck_time: '18:00:00', venue_name: 'Harbor Room', venue_city: 'Beacon, NY', venue_address: '5 Water St',
    event_cancelled: false, event_updated_at: null, changes: [], before: {}, closed: false,
  };
  const facts = ['Rooftop Session', 'Velvet Static', 'Sam', '2099', 'Harbor Room', 'Beacon, NY', '5 Water St', '250'];
  it.each(LANGS)('opens whole and can be answered (%s)', async (lang) => {
    const page = await open('deputy', lang, { bw_deputy_request_view: ask, bw_deputy_request_extras: {} });
    const S = DEPUTY_STRINGS[lang];
    // The part is said in the reader's language.
    page.has(...facts, { es: 'Bajo', pt: 'Baixo' }[lang as string] ?? (lang === 'it' ? 'Basso' : 'Bass'), S.loadIn, S.soundcheck);
    for (const answer of [S.yes, S.maybe, S.no]) page.button(answer);
  });
  it('opens without the parts that came later', async () => {
    const page = await open('deputy', 'en', { bw_deputy_request_view: { ...ask, role: null, fee: null, end_time: null, load_in_time: null, soundcheck_time: null } });
    page.has('Rooftop Session', '8 PM', 'Harbor Room');
    page.button(DEPUTY_STRINGS.en.yes);
  });
  it('once booked: the setlist without the songs\' own keys, and the calendar', async () => {
    const page = await open('deputy', 'en', {
      bw_deputy_request_view: { ...ask, status: 'available', reply_note: 'Happy to.', calendar_token: 'c'.repeat(64), gig_calendar_token: 'e'.repeat(64) },
      bw_deputy_request_extras: { setlist: [{ title: 'City Lights', artist: 'Velvet Static', key: 'D', bpm: 120, set: 1 }, { title: 'Slow River', artist: null, key: null, bpm: null, set: 2 }] },
    });
    page.has(...facts, 'City Lights', '120 BPM', 'Slow River', 'Happy to.');
    expect(document.querySelectorAll('a[href*="cccccccc"], a[href*="eeeeeeee"]').length).toBeGreaterThan(0);
  });
});
