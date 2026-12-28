// Development only: /quote.html?t=demo shows a sample quote kept in memory
// (`&state=discussing|accepted|accepted_band|change|change_declined|deposit_paid|declined|expired|balance|balance_paid|options|called_off`, `&l=it`,
// `&brand=0E5E6F`: the band's own colour). Production
// builds drop it (quote.ts imports it behind import.meta.env.DEV).
import type { QuoteLinkView } from './types';
import { springGalaDay } from '../lib/demo/springGala';

const day = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

/** The year the quote was sent in, as the app numbers them. */
const refNow = () => `Q-${new Date(ago(60 * 24 * 3)).getFullYear()}-0013`;

export function demoQuoteApi(state: string, brand = '') {
  let v: QuoteLinkView = {
    status: 'viewed',
    lang: 'en',
    band_name: 'The Night Shift',
    client_name: 'Northwind Conferences',
    version: 1,
    updated_at: null,
    pdf_url: null,
    accepted_name: null,
    accepted_at: null,
    declined_at: null,
    decline_reason: null,
    expired: false,
    messages: [],
    quote: {
      v: 1,
      ref: refNow(),
      title: 'Spring gala',
      eventType: 'Corporate Event',
      date: springGalaDay(),
      start: '20:30',
      end: '23:30',
      venue: 'Liberty Hall',
      city: 'Jersey City',
      guests: 300,
      lineup: '6 musicians',
      sets: 'Includes 3 sets of 45 minutes or equivalent',
      items: [
        { label: 'MAIN BAND', detail: '6pc band', amount: 3800 },
        { label: 'MUSICAL PRODUCTION', detail: 'Pro Production', amount: 900 },
        { label: 'DJ SET', detail: null, amount: null },
      ],
      currency: 'USD',
      subtotal: 4700,
      discount: 0,
      discountNote: null,
      net: 4700,
      // A New York band at 0%, not marked exempt: no tax line (quoteTax.ts).
      vatLabel: '',
      vat: 0,
      total: 4700,
      totalLabel: '$4,700.00',
      deposit: { percent: 30, amount: 1410, dueDate: day(7) },
      // 168: how to pay the deposit (the server sends it only once accepted).
      pay: {
        bank: [
          // Stripe's published test account and routing numbers: not a real account.
          { label: 'Beneficiary', value: 'The Night Shift LLC' },
          { label: 'Account number', value: '000123456789' },
          { label: 'Routing (ABA)', value: '110000000' },
        ],
        stripeUrl: 'https://buy.stripe.com/test_demo',
        reference: `${refNow()} · Deposit`,
      },
      payOnPage: true,
      validUntil: day(14),
      notes: 'Dress code black. We arrive two hours before the first set for the soundcheck.',
      // 12-20 #127: the conditions the band chose, as the PDF prints them.
      conditions: [
        { label: 'Cancellation', value: 'Moderate: full refund up to 60 days before the event, 50% up to 30 days before, no refund after that.' },
        { label: 'How to pay', value: 'Bank transfer or credit card' },
        { label: 'Hotel', value: 'Included in the price' },
      ],
      terms: 'Deposit due within 7 days of acceptance; balance on the day of the event.',
      ...(/^[0-9a-f]{6}$/i.test(brand) ? { brand: { color: `#${brand.toUpperCase()}` } } : {}),
    },
  };
  if (state === 'discussing' || state === 'accepted' || state === 'deposit_paid') {
    v = {
      ...v,
      status: 'discussing',
      version: 2,
      updated_at: ago(60),
      messages: [
        { from: 'client', body: 'Could you add a DJ set after the band?', at: ago(60 * 26) },
        { from: 'band', body: 'Of course: I added a 2-hour DJ set, included in the price.', at: ago(65) },
      ],
    };
  }
  if (state === 'accepted' || state === 'deposit_paid') v = { ...v, status: 'accepted', accepted_name: 'Leo M.', accepted_at: ago(20), deposit_paid: state === 'deposit_paid', deposit_paid_amount: state === 'deposit_paid' ? 1200 : null, deposit_paid_currency: state === 'deposit_paid' ? 'USD' : null };
  if (state === 'accepted_band') v = { ...v, status: 'accepted', accepted_name: null, accepted_by_band: 'Mia Torres', accepted_at: ago(20) };
  // 352: accepted, the deposit in, then the band asks to play one hour more.
  if (state === 'change' || state === 'change_declined') {
    const quote = { ...v.quote, end: '00:30', items: [...v.quote.items, { label: 'ONE HOUR MORE', detail: null, amount: 500 }], subtotal: 5200, net: 5200, total: 5200, totalLabel: '$5,200.00', deposit: { ...v.quote.deposit!, amount: 1560 } };
    v = {
      ...v, status: 'accepted', accepted_name: 'Leo M.', accepted_at: ago(60 * 24 * 2), deposit_paid: true, deposit_paid_amount: 1410, deposit_paid_currency: 'USD',
      change: state === 'change' ? { status: 'asked', version: 2, at: ago(30), quote } : { status: 'declined', version: 2, at: ago(10) },
    };
  }
  // 168: the band asked for the final balance (and, for balance_paid, recorded it).
  if (state === 'balance' || state === 'balance_paid') {
    v = {
      ...v,
      status: 'accepted',
      accepted_name: 'Leo M.',
      accepted_at: ago(60 * 24 * 30),
      balance_at: ago(60),
      deposit_paid: true,
      deposit_paid_amount: 1410,
      deposit_paid_currency: 'USD',
      balance_paid: state === 'balance_paid',
      balance_paid_at: state === 'balance_paid' ? ago(30) : null,
      balance: {
        v: 1,
        currency: 'USD',
        total: 4700,
        received: [{ label: 'Deposit received', amount: 1410 }],
        amount: 3290,
        amountLabel: '$3,290.00',
        dueDate: springGalaDay(),
        reference: `${refNow()} · Balance`,
        bank: [
          { label: 'Beneficiary', value: 'The Night Shift LLC' },
          { label: 'Account number', value: '000123456789' },
          { label: 'Routing (ABA)', value: '110000000' },
          { label: 'Bank', value: 'Demo Bank' },
        ],
        stripeUrl: 'https://buy.stripe.com/test_demo',
        cash: 'Cash, to the band leader on the night.',
        note: null,
        // 211: the balance as a numbered invoice (the receipt once paid).
        invoice: { year: new Date().getFullYear(), seq: 14, issuedOn: day(-1), payer: { name: 'Northwind Conferences', email: 'events@northwind.example' } },
      },
    };
  }
  if (state === 'called_off') {
    // 344: accepted, the deposit in, then the band cancelled the gig: no way to pay in it any more.
    v = {
      ...v, status: 'accepted', accepted_name: 'Leo M.', accepted_at: ago(60 * 24 * 2), deposit_paid: true, deposit_paid_amount: 1410, deposit_paid_currency: 'USD',
      called_off: true,
    };
  }
  if (state === 'declined') v = { ...v, status: 'declined', declined_at: ago(30), decline_reason: 'We chose another date.' };
  // 245 (point 8): two packages to choose from; choosing one is the acceptance.
  if (state === 'options') {
    const pkg = (id: string, label: string, detail: string, main: number) => {
      const total = main + 900;
      return {
        id,
        label,
        detail,
        total,
        choice: {
          items: [{ label: 'MAIN BAND', detail, amount: main }, ...v.quote.items.slice(1)],
          subtotal: total,
          discount: 0,
          net: total,
          vatLabel: v.quote.vatLabel,
          vat: 0,
          total,
          totalLabel: `$${total.toLocaleString('en-US')}.00`,
          deposit: { percent: 30, amount: Math.round(total * 30) / 100, dueDate: day(7) },
          lineup: detail,
        },
      };
    };
    v = { ...v, quote: { ...v.quote, options: [pkg('opt-1', 'Quartet', '4 musicians', 2900), pkg('opt-2', 'Six-piece', '6 musicians', 3800)] } };
  }
  if (state === 'expired') v = { ...v, expired: true, quote: { ...v.quote, validUntil: day(-5) } };

  // As bw_quote_link_view: how to pay the deposit only once accepted.
  const wait = (x: QuoteLinkView) =>
    new Promise<QuoteLinkView>((r) =>
      setTimeout(() => {
        const out = structuredClone(x);
        if (out.status !== 'accepted') delete out.quote.pay;
        r(out);
      }, 250),
    );
  return {
    seen: () => wait(v),
    view: () => wait(v),
    respond: (action: 'accept' | 'decline', name: string | null, reason: string | null, _version?: number, option?: string | null) => {
      // 245: as the server, the chosen option becomes the quote (a final version).
      const o = action === 'accept' ? v.quote.options?.find((x) => x.id === option && x.choice) : undefined;
      if (o?.choice) {
        const rest = { ...v.quote };
        delete rest.options;
        v = { ...v, version: v.version + 1, quote: { ...rest, ...o.choice, chosenOption: { id: o.id!, label: o.label, detail: o.detail, of: v.quote.options!.length } } };
      }
      v =
        action === 'accept'
          ? { ...v, status: 'accepted', accepted_name: name, accepted_at: new Date().toISOString() }
          : { ...v, status: 'declined', declined_at: new Date().toISOString(), decline_reason: reason };
      return wait(v);
    },
    change: (action: 'accept' | 'decline', name: string | null, _reason: string | null, version: number) => {
      const c = v.change;
      if (c?.status !== 'asked' || c.version !== version) return wait({ ...v, stale: true });
      const at = new Date().toISOString();
      v = action === 'accept' ? { ...v, quote: { ...c.quote, pay: v.quote.pay }, version, accepted_name: name, accepted_by_band: null, accepted_at: at, change: null } : { ...v, change: { status: 'declined', version, at } };
      return wait(v);
    },
    message: (body: string) => {
      v = { ...v, status: v.status === 'accepted' ? v.status : 'discussing', messages: [...v.messages, { from: 'client', body, at: new Date().toISOString() }] };
      return wait(v);
    },
  };
}
