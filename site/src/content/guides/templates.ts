/** /templates/: the four papers of a gig, which one to send and when. */
import { hero, nextPage, questions, sheet } from './parts';
import { WORD, SAVED, more } from './templateParts';

const PAPERS: [need: string, name: string, href: string][] = [
  ['The date is agreed and you want it in writing', 'Band contract', '/templates/band-contract/'],
  ['The venue asks what you need', 'Tech rider', '/templates/tech-rider/'],
  ['The sound engineer asks where you stand', 'Stage plot', '/stage-plot-maker/'],
  ['The gig is over and there’s a balance to pay', 'Band invoice', '/templates/band-invoice/'],
];
const picks = `<ul class="gk g2">${PAPERS.map(([need, name, href]) => `<li><a href="${href}"><span>${need}</span><b>${name}</b><i data-i="right"></i></a></li>`).join('')}</ul>`;

const WHEN: [string, string][] = [
  ['When they say yes', 'The contract, with the deposit. Until both have signed, the date is only penciled in.'],
  ['Two weeks before', 'The rider and the stage plot, to the person who runs the sound. Not to the one who booked you.'],
  ['The week of the gig', 'A short message to say the times again. Riders get lost.'],
  ['The morning after', 'The invoice for the balance, with the deposit already taken off.'],
];
const when = `<ol class="gw">${WHEN.map(([t, x]) => `<li><h3>${t}</h3><p>${x}</p></li>`).join('')}</ol>`;

const QA: [string, string][] = [
  ['Are these templates really free?', 'Yes. There’s no account, no email to leave and no logo on your PDF. We make BandWith, an app for bands, and these are for anyone.'],
  ['Do I need all four?', 'No. For a bar with its own sound, the stage plot may be enough. For a wedding or a company party you’ll want them all.'],
  ['Can I print them and write by hand?', 'Yes. Each template has a blank PDF with lines to write on.'],
  WORD, SAVED,
];

export const templates = () => hero({
  lines: ['Free templates', 'for bands.'],
  lead: 'A contract, a tech rider, a stage plot and an invoice. Fill them in here, download the PDF, or copy them into your own document. No account.',
  to: ['#papers', 'Pick one'],
}) +
  sheet('b', 'papers', 'Which one do you need?', 'Each opens with an example already filled in. Write over it.', picks) +
  sheet('c', 'when', 'What to send, and when', 'The papers of one gig, in the order they leave your hands.', when) +
  sheet('k', 'app', 'Or fill in the gig once', '', `<div class="gtx"><p class="big">On paper you write the same date and the same address four times. In BandWith you write them on the gig.</p><p>The contract and the rider start from there, and the musicians see only their part.</p><p>${more('/band-management-app/', 'What a band management app does')}</p></div>`) +
  questions(QA) +
  nextPage('/guides/how-to-start-a-band/', 'How to start a band', 'From the first message to the first gig, in order.');
