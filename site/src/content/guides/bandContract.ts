/** /templates/band-contract/: the agreement to fill in (ui/paper/contract.ts). A starting point: no law is quoted, because laws differ. */
import { hero, nextPage, questions, sheet } from './parts';
import { more, SAVED, steps, tool, WORD } from './templateParts';

const SETTLES: [string, string][] = [
  ['Who', 'The band and the client, with a name for each and a way to reach them. If a company is paying, write the company.'],
  ['When and where', 'The date with its day of the week, the full address, and four times: load-in, soundcheck, start and end.'],
  ['The money', 'The fee, the deposit and when it’s due, the balance and when it’s due. Then what an extra half hour costs.'],
  ['Who brings what', 'PA, lights, power, parking, a meal. The small things are the ones you argue about at six in the evening.'],
  ['What if it’s called off', 'Three cases: the client cancels, you cancel, or nobody could help it. Write who keeps what in each.'],
  ['What if something changes', 'A new time, one more set, a different singer. Say that changes count when both have written yes.'],
];
const USE: [string, string][] = [
  ['Talk first', 'A contract writes down what you already agreed. If the client reads a surprise in it, you skipped this step.'],
  ['Fill it in and read it aloud', 'If a sentence makes you stumble, write a shorter one.'],
  ['Send the PDF, sign both copies', 'You sign, they sign, each keeps one. The signature lines are left blank for a pen.'],
  ['Then ask for the deposit', 'Hold the date for good when it arrives. Until then, say it’s penciled in.'],
];
const LAW = '<p class="pp-law"><b>A starting point, not legal advice.</b> The terms in it are an example, and the law isn’t the same everywhere. For a gig that matters, have someone who knows the rules where you play read it before you sign.</p>';
const QA: [string, string][] = [
  ['Is this contract valid where I live?', 'We can’t tell you: it depends on the place and on what you write in it. It’s a clear way to put on paper what you agreed. For the rest, ask a lawyer or a musicians’ union near you.'],
  ['How much deposit should a band ask for?', 'Whatever the two of you agree. The example uses a quarter of the fee. Think about what you’d lose if the date fell through a month before.'],
  ['Can we sign it here?', 'No. This page doesn’t collect signatures, and it doesn’t send the contract to anyone. Print the PDF and sign it, or use a signing service you both trust.'],
  ['Do we need one for a bar gig?', 'If it feels like too much, write the date, the times, the fee and who brings the PA in one message, and get a clear yes back. The questions are the same.'],
  ['Why can’t I share it with a link?', 'Because it holds names, addresses and money. The PDF goes only to the people you send it to.'],
  WORD, SAVED,
];

export const bandContract = () => hero({
  lines: ['Free band', 'contract template.'],
  lead: 'Date, times, fee, deposit, and what happens if it’s called off. Fill it in, download the PDF, sign it with a pen. A starting point, not legal advice.',
  to: ['#template', 'Fill it in'],
}) +
  tool('contract', 'Fill in your contract', LAW) +
  sheet('b', 'what', 'What a band contract settles', 'Six things you’d rather not discuss in the parking lot.', steps(SETTLES, 'gst g3')) +
  sheet('l', 'use', 'How to use it', '', steps(USE)) +
  sheet('k', 'app', 'Or let the gig fill it in', '', `<div class="gtx"><p class="big">In BandWith you send a quote, the client accepts from a link, and Prepare contract fills in the gig, the client and the date.</p><p>It comes out as a PDF with two signature lines. Quotes and contracts stay with the band’s admins: the other musicians never see them.</p><p>${more('/features/quotes-contracts/', 'How quotes and contracts work')}</p></div>`) +
  questions(QA) +
  nextPage('/templates/band-invoice/', 'Band invoice', 'What you played, what’s already paid, what’s left. It does the sums.');
