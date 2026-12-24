/** /templates/band-invoice/: the invoice that does its own sums (ui/paper/invoice.ts), with the same gig as the contract. */
import { hero, nextPage, questions, sheet } from './parts';
import { more, SAVED, steps, tool, WORD } from './templateParts';

const ON_IT: [string, string][] = [
  ['A number', 'Any system works if it never repeats and never skips. The year and three figures is an easy one: 2027-001.'],
  ['Two dates', 'The day you write it and the day you want to be paid by. A real date, not “as soon as possible”.'],
  ['Both sides', 'Your name and theirs, with addresses. If a company pays, ask what they need written on it.'],
  ['What you did', 'The gig and its date, then one line for each thing: the music, the PA, the travel.'],
  ['The deposit', 'What they already paid, taken off at the end. Forget it and you ask for it twice.'],
  ['How to pay', 'Check, transfer, cash. One way, explained well, gets paid before three.'],
];
const SUM = `<dl class="gsum"><div><dt>Live music, three sets</dt><dd>2100</dd></div><div><dt>PA and lights</dt><dd>300</dd></div><div><dt>Total</dt><dd>2400</dd></div><div><dt>Deposit paid</dt><dd>–600</dd></div><div class="tot"><dt>Balance due</dt><dd>1800</dd></div></dl>`;
const PAID: [string, string][] = [
  ['Send it the next morning', 'The client still remembers how good the night was. In two weeks it’s one more bill.'],
  ['Give account details with care', 'Send them only to the person who pays. If they get a message with new details, ask them to call you first, on the number they already have.'],
  ['Remind them kindly, with the number', '“Hi Emma, invoice 2027-001 was due on Monday. Did it reach you?” It’s enough nearly every time.'],
];
const QA: [string, string][] = [
  ['Do I have to add tax?', 'It depends on where you live and how you work, so the template never suggests a rate. Leave the two tax fields empty and no tax line shows up. If you’re not sure, ask an accountant.'],
  ['Is this enough for my country’s rules?', 'It has what most clients ask for, but some countries want a certain numbering, a tax number or an electronic invoice. Check before you send the first one.'],
  ['Can I change the currency?', 'Yes, next to the dates. The sums stay the same: it doesn’t convert anything.'],
  ['How do I write the amounts?', 'As you usually do: 2400, 2,400 and 2.400 are all two thousand four hundred. A deposit is taken off the total, with a minus in front or without. If it can’t read an amount, it tells you and shows no total.'],
  ['Why can’t I share it with a link?', 'Because it holds names, addresses and money. The PDF goes only to the people you send it to.'],
  WORD, SAVED,
];

export const bandInvoice = () => hero({
  lines: ['Free band invoice', 'template.'],
  lead: 'Write what you played and what’s already paid. It does the sums, you download the PDF. No account.',
  to: ['#template', 'Fill it in'],
}) +
  tool('invoice', 'Fill in your invoice') +
  sheet('b', 'what', 'What goes on a band invoice', 'Enough for the client to pay it without writing back.', steps(ON_IT, 'gst g3')) +
  sheet('c', 'example', 'One wedding, added up', 'It’s the invoice the template opens with: one night with a quarter of the fee paid in advance.', SUM) +
  sheet('l', 'paid', 'How to get paid on time', '', steps(PAID)) +
  sheet('k', 'app', 'Or ask from the gig', '', `<div class="gtx"><p class="big">In BandWith the fee, the deposit and what’s left are already on the gig.</p><p>When you ask the client for the balance, it becomes an invoice with the next number of your band’s own series, and a PDF. No money goes through BandWith: the client pays you your way.</p><p>${more('/features/money/', 'How money works in the app')}</p></div>`) +
  questions(QA) +
  nextPage('/guides/split-band-pay/', 'How to split band pay', 'Four fair ways, one example worked out and a calculator.');
