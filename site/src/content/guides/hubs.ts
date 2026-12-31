/** /free-tools/ and /guides/: the two lists behind "Free tools" and "Guides" in the menu. Each line says what you came for, then the page. */
import { esc, hero, nextPage, questions, sheet } from './parts';
import { more } from './templateParts';

type Item = [why: string, name: string, href: string];
const list = (items: Item[]) => `<ul class="gk${items.length % 3 ? ' g2' : ''}" data-hub>${items.map(([why, name, href]) => `<li><a href="${href}"><span>${esc(why)}</span><b>${esc(name)}</b><i data-i="right"></i></a></li>`).join('')}</ul>`;

const MAKE: Item[] = [
  ['The set has to fit the time they gave you', 'Setlist maker', '/setlist-maker/'],
  ['The sound engineer asks where you stand', 'Stage plot maker', '/stage-plot-maker/'],
  ['The venue asks what you need', 'Tech rider', '/templates/tech-rider/'],
  ['The date is agreed and you want it in writing', 'Band contract', '/templates/band-contract/'],
  ['The gig is over and there’s a balance to pay', 'Band invoice', '/templates/band-invoice/'],
];
const COUNT: Item[] = [
  ['The singer wants it lower', 'Chord transposer', '/guides/transpose-a-song/#calculator'],
  ['Five players, one fee, some costs', 'Band pay calculator', '/guides/split-band-pay/#calculator'],
  ['An hour on stage, how many songs?', 'Set length calculator', '/guides/how-many-songs-in-a-setlist/#calculator'],
];
const TOOLS_QA: [string, string][] = [
  ['Are they really free?', 'Yes. There’s no account, no email to leave and no logo on the PDFs. We make BandWith, an app for bands, and these are for anyone.'],
  ['Do they work on a phone?', 'Yes. They open in the browser, on a phone, a tablet or a computer. There’s nothing to install.'],
  ['Where is what I type saved?', 'The setlist, the stage plot and the three papers stay in this browser, on this device, and we don’t receive them. A browser can clear them, so keep the PDF. The calculators save nothing.'],
];
export const freeTools = () => hero({
  lines: ['Free tools', 'for bands.'],
  lead: 'Make a setlist, a stage plot, a rider, a contract or an invoice, and download the PDF. Change the key of a song, split the pay. No account.',
  to: ['#make', 'Pick one'],
}) +
  sheet('b', 'make', 'Make it, download it', 'Each one opens with an example. Write over it.', list(MAKE)) +
  sheet('c', 'count', 'Do the math', 'Type, and the answer is there.', list(COUNT)) +
  sheet('k', 'app', 'Or keep it all on the gig', '', `<div class="gtx"><p class="big">A tool makes one page. In BandWith the setlist, the stage plot, the contract and the pay sit on the same date.</p><p>${more('/app/', 'See what the app does')}</p></div>`) +
  questions(TOOLS_QA) +
  nextPage('/guides/', 'Guides', 'Short answers for bands that play out, with the numbers worked out.');

const ANSWERS: Item[] = [
  ['About 12 for an hour, 9 for 45 minutes, 18 for 90 minutes.', 'How many songs in a setlist', '/guides/how-many-songs-in-a-setlist/'],
  ['Costs and subs first. Then share what’s left, equally or with more for the leader or the gear.', 'How to split band pay', '/guides/split-band-pay/'],
  ['Three people with a free evening, three songs, then ten. The name can wait.', 'How to start a band', '/guides/how-to-start-a-band/'],
  ['Count the semitones between the two keys, then move every chord by that number.', 'How to transpose a song', '/guides/transpose-a-song/'],
];
const CHOOSE: Item[] = [
  ['What one does, and what BandWith doesn’t do.', 'Band management app', '/band-management-app/'],
  ['Ten of them: what each is best at, what it costs, where it falls short. One is ours.', 'Compare apps', '/compare/'],
  ['MIDI, lights and click tracks, or dates, clients and pay?', 'BandWith vs BandHelper', '/compare/bandhelper/'],
  ['Charts and tracks on a screen, or dates, subs and clients?', 'An alternative to OnSong', '/compare/onsong/'],
];
export const guidesHub = () => hero({
  lines: ['Guides', 'for bands.'],
  lead: 'How many songs, how to split the pay, how to start, how to change key. The answer is in the first line, the reasons are under it.',
  to: ['#answers', 'Pick a question'],
}) +
  sheet('b', 'answers', 'Start with the answer', 'The short one is here. Open the page for the numbers.', list(ANSWERS)) +
  sheet('c', 'choose', 'Choosing an app', 'What we found, and when you’re better off with another one.', list(CHOOSE)) +
  sheet('k', 'academy', 'Already using BandWith?', '', `<div class="gtx"><p class="big">The Academy shows every screen of the app, step by step, for admins, members and subs.</p><p>${more('/whats-new/', 'What’s new in 2.2')} ${more('https://app.bandwith.fun/academy/en/', 'Open the Academy')}</p></div>`) +
  nextPage('/free-tools/', 'Free tools', 'A setlist, a stage plot, a rider, a contract, an invoice. No account.');
