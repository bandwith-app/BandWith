/** /stage-plot-maker/: the free tool right under the first lines (ui/plotMaker/), then what a stage plot is, one worked out, and how to send it. */
import { fromTemplate } from '../../ui/plotMaker/model';
import { makerHtml } from '../../ui/plotMaker/view';
import { esc, hero, nextPage, questions, sheet, table } from './parts';

const same = (s: string) => s;
/** The plot the page opens with; the example below is the same one, so its table can't disagree with it. */
const ROCK = fromTemplate('rock4', same, false);

const steps = (list: [string, string][]) => `<ol class="gst g3">${list.map(([t, x]) => `<li><h3>${esc(t)}</h3><p>${esc(x)}</p></li>`).join('')}</ol>`;

const ON_IT: [string, string][] = [
  ['Everyone, where they stand', 'Seen from above, with the audience at the bottom. Write what each person plays, and who sings.'],
  ['What needs a cable', 'Amps, DI boxes, keyboards, a laptop for tracks. This is what the crew runs lines to.'],
  ['Monitors, with a number', 'One number for each mix, and who hears it. “Wedge 2, guitar” saves a lot of shouting.'],
  ['Risers and power', 'If the drums go on a riser, draw it. Mark where you need an outlet that isn’t at the back wall.'],
  ['The size of your stage', 'You drew it for 24 × 16 feet and the venue has 16 × 12. Better to find out by email.'],
  ['One name and one phone', 'The person who picks up at 3 PM on the day of the show, not the band’s general inbox.'],
];

const WHY: Record<string, string> = {
  Kick: 'The desk starts from the drums', Snare: 'One microphone on top is enough for a club', 'OH L': 'Cymbals and the whole kit, from above', 'OH R': 'The other side',
  Bass: 'Straight from the DI, no microphone', Guitar: 'In front of the amp', 'Lead vox': 'Voices come last, so they sit together', 'Vox (Guitar)': 'The guitarist sings too',
};
const example = table('The input list of a four-piece', ['Channel', 'Source', 'Mic / DI', 'Why'], ROCK.inputs.map((c, i) => ({ cells: [String(i + 1), c.source, c.mic, WHY[c.source]] })), 'gt-x') +
  `<div class="gtx"><p>Four people, eight channels, four mixes. The singer has wedge 1 in front, the guitarist 2, the bass player 3, the drummer 4 beside the kit.</p><p>In a big room the engineer will add microphones: toms, hi-hat, a second one on the snare. That’s their call. Your list says the minimum you need to play.</p></div>`;

const PAPERS = table('Stage plot, input list and tech rider', ['Paper', 'What it says', 'Who reads it'], [
  { cells: ['Stage plot', 'Where people and gear go, in one drawing.', 'The crew that sets the stage, before you arrive'] },
  { cells: ['Input list', 'What gets plugged into each channel, in order, and with what.', 'The sound engineer, while patching the desk'] },
  { cells: ['Tech rider', 'Everything you need and who brings it: PA, backline, times, contacts. The other two go inside it.', 'Whoever books and runs the show, when you agree on it'] },
], 'gt-3');

const SEND: [string, string][] = [
  ['With the first confirmation', 'Send it as soon as the date is agreed. Send it again a week before, because the person at the desk may not be the one who booked you.'],
  ['One page, as a PDF', 'It opens on any phone and prints in black and white. That’s why the names are written next to the circles.'],
  ['The version you’ll really play', 'Playing as a trio on Friday? Change the plot, then send that one. An old plot is worse than none.'],
];

const QA: [string, string][] = [
  ['Is this stage plot maker really free?', 'Yes. There’s no account, no email to leave and no logo on your PDF. We make BandWith, an app for bands, and this is a piece of it anyone can use.'],
  ['Where is my plot saved?', 'In this browser, on this device: another browser doesn’t see it, and we don’t receive it. It goes if you clear the site’s data, and Safari clears it after about seven days of use without a visit here. Keep the PDF or the link.'],
  ['How does the link work?', 'The whole plot is written inside the link. Anyone who has it can open the plot, with the contact you wrote on it, and download it. If you change something later, copy a new link.'],
  ['Can I make a stage plot on my phone?', 'Yes. Drag with your finger, tap an item to rename it, and download the PDF.'],
  ['Does a small band need a stage plot?', 'For a bar with one speaker on a pole, a text is enough. As soon as somebody else runs the sound, send one: even a duo has channels and monitors.'],
  ['What order should an input list follow?', 'Drums first, starting from the kick, then bass, guitars, keys, horns, and voices last. The list here fills in that way, and you can change any source or microphone.'],
  ['Can I keep more than one plot?', 'Yes, up to 20 in each browser. Start a new one from Your plots here.'],
];

export const stagePlotMaker = () => hero({
  lines: ['Free stage', 'plot maker.'],
  lead: 'Pick a band, drag everyone into place, download the PDF. The input list fills itself in. No account.',
  to: ['#maker', 'Draw yours'],
}) +
  `<section class="gs gs-k pm-s" id="maker"><div class="in"><h2 class="vh">Draw your stage</h2>${makerHtml(ROCK, same)}<p class="pm-priv">Nothing you draw is sent to us. It’s saved in this browser, and a link you copy holds the plot inside it.</p></div></section>` +
  sheet('b', 'what', 'What goes on a stage plot', 'A stage plot is a drawing of your stage from above. It tells people you’ve never met how to set it up.', steps(ON_IT)) +
  sheet('c', 'example', 'A four-piece, worked out', 'It’s the plot the maker opens with: drums, bass, a guitarist who sings, and a lead singer.', example) +
  sheet('l', 'papers', 'Plot, input list or rider?', 'Venues ask for all three, often with the wrong name.', PAPERS) +
  sheet('b', 'send', 'How to send it', '', steps(SEND)) +
  sheet('k', 'app', 'Or keep it with the gig', '', `<div class="gtx"><p class="big">In BandWith the stage plot sits on the gig, next to the times and the setlist.</p><p>The input list and who brings what are there too. You send the venue one link: they open it without an account, and they never see the client or a fee. When something changes, share the new version and the same page shows it.</p><p><a class="allq" href="/features/stage-plot-rider/">See the rider in the app<i data-i="right"></i></a> <a class="allq" href="/pricing/">What’s free<i data-i="right"></i></a></p></div>`) +
  questions(QA) +
  nextPage('/guides/how-many-songs-in-a-setlist/', 'How many songs in a setlist', 'A table from 30 minutes to four hours, and a calculator.');
