/**
 * The invoice of a band: what was played, what was already paid, what is left. The tax is the reader's to name and to number.
 * In Italian and Spanish the paper is a payment request (proforma) and says it isn't an invoice: there, an invoice comes
 * out of invoicing software with rules of its own, and this isn't one.
 */
import { DEMO } from '../../content/demoDates';
import { INTL_LOCALE } from '../../i18n/langs';
import { amount, dayText, filled, flawed, list, missingIn, str, type Ctx, type Paper, type Values } from './form';
import type { Block, Fact } from './doc';
import { count, currencyIn, invoiceSums, money, parseMoney, plain, type Item } from './money';

const cur = (v: Values, c: Ctx) => str(v, 'currency') || currencyIn(c.lang);
const items = (v: Values) => filled(list(v, 'items')) as Item[];
const sumsOf = (v: Values) => invoiceSums(items(v), str(v, 'taxRate'), str(v, 'deposit'));
const priced = (v: Values) => items(v).some((i) => i.price?.trim());

export const invoice: Paper = {
  id: 'invoice', who: 'client', title: 'Invoice',
  file: (say, lang) => (lang === 'en' ? 'Invoice' : say('payment-request')),
  groups: [
    { name: 'The invoice', fields: [{ k: 'number', l: 'Invoice number', must: true, max: 40 }, { k: 'date', l: 'Invoice date', kind: 'date', must: true }, { k: 'due', l: 'Pay by', kind: 'date' }, { k: 'currency', l: 'Currency', kind: 'pick' }] },
    { name: 'From', fields: [{ k: 'band', l: 'Band or musician', must: true }, { k: 'bandMail', l: 'Phone or email' }, { k: 'bandAddr', l: 'Address', max: 160 }, { k: 'bandTax', l: 'Tax or company number', hint: 'If you have one', max: 60 }] },
    { name: 'To', fields: [{ k: 'client', l: 'Client', must: true }, { k: 'clientMail', l: 'Phone or email' }, { k: 'clientAddr', l: 'Address', max: 160 }, { k: 'clientTax', l: 'Tax or company number', hint: 'If they asked for it', max: 60 }] },
    { name: 'What it’s for', fields: [{ k: 'event', l: 'Gig' }, { k: 'gigDate', l: 'Date of the gig', kind: 'date' }],
      rows: { k: 'items', one: 'Line', add: 'Add a line', max: 30, labels: true, cols: [{ k: 'what', l: 'Item', max: 200 }, { k: 'qty', l: 'Quantity', kind: 'qty', max: 10 }, { k: 'price', l: 'Price', kind: 'money', max: 24 }] } },
    { name: 'Tax and deposit', note: 'Leave the tax empty if you don’t charge any. Not sure? Ask an accountant.', fields: [{ k: 'taxName', l: 'Name of the tax', max: 40 }, { k: 'taxRate', l: 'Rate, %', kind: 'rate', max: 8 }, { k: 'deposit', l: 'Deposit already paid', kind: 'money', max: 24, paid: true }] },
    { name: 'How to pay', fields: [{ k: 'pay', l: 'Payment instructions', kind: 'area', rows: 3, must: true }, { k: 'other', l: 'Notes', kind: 'area', rows: 2 }] },
  ],
  example: (say, lang) => ({
    number: DEMO.invoiceNumber, date: DEMO.invoiced, due: DEMO.invoiceDue, currency: currencyIn(lang),
    band: 'Velvet Static', bandMail: '(555) 010-0142', bandAddr: '27 Sample St, Brooklyn, NY', bandTax: '',
    client: 'Emma Parker', clientMail: 'emma@example.com', clientAddr: '9 Example Ave, Beacon, NY', clientTax: '',
    event: say('Hudson Valley Wedding'), gigDate: DEMO.gig,
    items: [{ what: say('Live music, three sets'), qty: '1', price: plain(210000, lang) }, { what: say('PA and lights'), qty: '1', price: plain(30000, lang) }],
    taxName: '', taxRate: '', deposit: plain(60000, lang),
    pay: say('By check to Velvet Static, or by bank transfer. Call Leo at (555) 010-0142 for the account details.'), other: say('Thank you for having us.'),
  }),
  missing: (v) => [...missingIn(invoice, v), ...(priced(v) ? [] : ['Price'])],
  stop: (v) => flawed(invoice, v),
  sums: (v, c) => {
    const s = sumsOf(v);
    return { label: c.say('Balance due'), value: s.ok && priced(v) ? money(s.due, cur(v, c), c.lang) : '', warn: !s.ok ? c.say('One of the amounts needs fixing, so there’s no total yet.') : s.deposit > s.total ? c.say('The deposit is more than the total.') : '' };
  },
  doc: (v, c) => {
    const { say, lang, blank } = c, s = (k: string) => str(v, k), cu = cur(v, c), sums = sumsOf(v), ok = sums.ok && priced(v), pro = lang !== 'en', title = say(pro ? 'Payment request' : 'Invoice');
    const f = (l: string, x: string): Fact => ({ l: say(l), s: x }), day = (k: string) => dayText(s(k), INTL_LOCALE[lang]);
    const need = (k: string) => blank || !!s(k), m = (n: number) => (ok ? money(n, cu, lang) : '');
    const both = (l: string): Fact[][] => [[f(l, ''), f(l, '')]];
    /** One side whole, as on an envelope: read line by line, nobody takes one address for the other. */
    const side = (who: string, addr: string, mail: string, tax: string) => [s(who), s(addr), s(mail), s(tax) && `${say('Tax number')}: ${s(tax)}`].filter(Boolean).join('\n');
    // By hand, a payment request has no lines for tax: that's for the invoice.
    const taxed = (blank && !pro) || !!(s('taxRate') || s('taxName'));
    const rows = blank ? Array.from({ length: 5 }, () => ['', '', '', '']) : items(v).map((i, n) => {
      const line = sums.lines[n];
      return [i.what ?? '', i.qty?.trim() ? count(i.qty, lang) : i.price?.trim() ? '1' : '', i.price?.trim() ? amount(i.price, cu, lang) : '', line == null ? '' : money(line, cu, lang)];
    });
    return { title: `${title}${s('number') ? ` ${s('number')}` : ''}`, blank, blocks: [
      { k: 'title', s: title },
      ...(pro ? [{ k: 'text', s: say('Proforma document: this isn’t an invoice.') } as Block] : []),
      { k: 'facts', rows: [[f(pro ? 'Reference' : 'Number', s('number')), f('Date', day('date'))], [f('Gig', s('event')), f('Gig date', day('gigDate'))].filter((x) => blank || x.s), ...(need('due') ? [[f('Pay by', day('due'))]] : [])].filter((r) => r.length) },
      { k: 'h', s: say('From and to') },
      { k: 'facts', rows: !blank ? [[f('From', side('band', 'bandAddr', 'bandMail', 'bandTax')), f('To', side('client', 'clientAddr', 'clientMail', 'clientTax'))]] : [[f('From', ''), f('To', '')], ...both('Address'), ...both('Contact'), ...(pro ? [] : both('Tax number'))] },
      { k: 'h', s: say('What it’s for') },
      { k: 'table', head: ['Item', 'Quantity', 'Price', 'Amount'].map(say), w: [4.6, 1.3, 1.8, 1.9], right: 1, rows },
      { k: 'sums', rows: [
        ...(taxed ? [f('Subtotal', m(sums.subtotal)), { l: [s('taxName') || say('Tax'), s('taxRate') && `${s('taxRate').replace(/\s*%$/, '')}%`].filter(Boolean).join(' '), s: sums.tax == null ? '' : m(sums.tax) }] : []),
        f('Total', m(sums.total)), ...(need('deposit') ? [f('Deposit paid', parseMoney(s('deposit')) == null ? s('deposit') : m(-sums.deposit || 0))] : []), { ...f('Balance due', m(sums.due)), big: true },
      ] },
      ...(need('pay') || !blank ? [{ k: 'h', s: say('How to pay') } as Block, { k: 'text', s: s('pay'), room: 3 } as Block] : []),
      ...(need('other') ? [{ k: 'text', l: say('Notes'), s: s('other'), room: 1 } as Block] : []),
    ] };
  },
};
