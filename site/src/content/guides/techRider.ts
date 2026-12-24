/** /templates/tech-rider/: the rider to fill in (ui/paper/rider.ts), then what goes in one and where they go wrong. */
import { hero, nextPage, questions, sheet } from './parts';
import { more, SAVED, steps, tool, WORD } from './templateParts';

const IN_IT: [string, string][] = [
  ['Somebody to call', 'One name for the band and one for the venue’s sound, with a phone that gets answered on the day.'],
  ['The times', 'When you load in, how long you need to set up, when you soundcheck. Say how long, not only when.'],
  ['The input list', 'One line per channel, in the order of the desk. Drums first, voices last.'],
  ['The monitors', 'Who gets a mix and what they want to hear in it. It saves twenty minutes of pointing up and down.'],
  ['The backline', 'Two lists: what you bring and what the venue provides. If it’s on neither, nobody brings it.'],
  ['The power', 'How many circuits and where the outlets go. The keys player will thank you.'],
];
const WRONG: [string, string][] = [
  ['It asks for everything', 'Write what you need to play well. Put the rest under “if you have it”, and people will read the part that matters.'],
  ['It’s from last year', 'You changed drummer and the rider still has two kicks. Read it again before every season, and put the gig’s date on it.'],
  ['It says “standard backline”', 'There’s no such thing. Write the amp, the size of the kit, the number of keys.'],
  ['It arrives with the van', 'Send it as soon as the date is agreed, and again a week before.'],
];
const QA: [string, string][] = [
  ['What’s the difference between a rider and a stage plot?', 'The stage plot is the drawing: who stands where. The rider is the page of words around it: people, times, channels, gear and power. Send both.'],
  ['How long should a tech rider be?', 'One or two pages. The person who reads it has three bands that week.'],
  ['Does a small band need one?', 'If you bring your own PA, a message is enough. As soon as somebody else runs the sound, a rider saves both of you a phone call.'],
  ['Do I have to fill in every field?', 'No. An empty part is left out of the PDF. Only the band, who to call, load-in and soundcheck stay on the page, with a line to write on.'],
  WORD, SAVED,
];

export const techRider = () => hero({
  lines: ['Free tech', 'rider template.'],
  lead: 'Change the example to your band, watch the sheet fill in, download the PDF. There’s a blank one to print too. No account.',
  to: ['#template', 'Fill it in'],
}) +
  tool('rider', 'Fill in your tech rider') +
  sheet('b', 'what', 'What goes in a tech rider', 'The venue reads it to know what to plug in, what to rent and when to open the door.', steps(IN_IT, 'gst g3')) +
  sheet('c', 'plot', 'The drawing goes with it', '', `<div class="gtx"><p class="big">Words say what you need. A stage plot shows where it goes.</p><p>Draw yours in the free stage plot maker: pick a band, drag everyone into place, download the PDF. Then send the two files together.</p><p>${more('/stage-plot-maker/', 'Open the stage plot maker')}</p></div>`) +
  sheet('l', 'wrong', 'Where riders go wrong', '', steps(WRONG)) +
  sheet('k', 'app', 'Or keep it with the gig', '', `<div class="gtx"><p class="big">In BandWith the rider sits on the gig, with its stage plot and its input list.</p><p>You send the venue one link. They open it without an account, and they never see the client or a fee. When something changes, share the new version and the same link shows it.</p><p>${more('/features/stage-plot-rider/', 'See the rider in the app')}</p></div>`) +
  questions(QA) +
  nextPage('/templates/band-contract/', 'Band contract', 'Who, when, where, how much, and what happens if it’s called off.');
