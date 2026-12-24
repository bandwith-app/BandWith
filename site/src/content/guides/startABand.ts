/** /guides/how-to-start-a-band/: six steps in the order they happen, with a checklist to download (ui/checklist.ts). */
import { CHECKLIST } from './startABandList';
import { esc, hero, nextPage, questions, sheet } from './parts';
import { more, steps } from './templateParts';

const PEOPLE: [string, string][] = [
  ['Write it in four lines', 'What you play, which songs, which part of town, how often. “Bass and drums in Astoria, soul and Motown, two evenings a month, looking for a singer” finds people. “Serious musicians only” finds nobody.'],
  ['Leave it where musicians go', 'Open mics, jam nights, the board in the rehearsal room, music schools, local groups online. Tell the friend who knows everyone, too.'],
  ['Have a coffee before you play', 'Ask three things: which evenings are free, what they want from a band, how they get to rehearsal. A great guitarist with no free evenings is not in your band.'],
  ['Start with three or four', 'Drums, bass, one instrument with chords, a voice. It’s easier to add a horn section than to find a date for eight people.'],
];
const HOURS: [string, string][] = [
  ['The week before', 'Three songs, chosen together, with a link to the same recording. Say the key. Everyone arrives knowing them.'],
  ['First 20 minutes', 'Set up and turn down. If you can’t hear the voice, everyone else is too loud.'],
  ['The next hour', 'One song at a time. Play it to the end even if it falls apart, then fix one thing and play it again.'],
  ['The half hour after', 'Something nobody prepared. You’ll learn more about each other than in the three songs.'],
  ['The last ten minutes', 'Pay for the room, split it, and choose the next date with everyone still there. It’s the hardest thing to do by message.'],
];
const NAME: [string, string][] = [
  ['Search it', 'With the word “band” and with your city. If three bands have it already, keep looking.'],
  ['Say it on the phone', 'To somebody who has never heard it. If they ask you to spell it, so will every bar that calls you.'],
  ['Take the handles the same day', 'The same one everywhere, even where you don’t post yet.'],
  ['Give yourselves a date', 'Two weeks and a vote. No band ever broke up over an average name.'],
];
const RULES: [string, string][] = [
  ['Who pays for rehearsals?', 'Equal parts, usually, even when somebody misses one. Say it before the first time it happens.'],
  ['How do we split a gig?', 'Equal shares are the simplest. If someone brings the PA or does the booking, decide now if that counts.'],
  ['What comes out first?', 'Gas, parking, the sound engineer. Then you split what’s left.'],
  ['How early do you say no?', 'A week for a rehearsal is fair. For a gig you’ve said yes to, you find the sub yourself.'],
  ['Who can say yes to a gig?', 'One person answers the venue, but only after everyone has checked the date.'],
  ['What if someone leaves?', 'They play the gigs already booked, or help find who does. The name stays with the ones who go on.'],
];
const GIG: [string, string][] = [
  ['Pick an easy room', 'A small bar that already has live music, on a weeknight. Go and hear another band there first.'],
  ['Ask five questions', 'What time do we start and finish? How much does it pay? Is there a PA? Where do we unload? Who do we ask for?'],
  ['Get it in writing', 'A message with the date, the times and the fee is enough for a bar. For a wedding or a company, <a href="/templates/band-contract/">use a contract</a>.'],
  ['Send the stage plot', 'If somebody else does the sound, <a href="/stage-plot-maker/">draw your stage</a> and send it a week before.'],
  ['Choose the order of the songs', 'Open with one you can’t get wrong. Put the new one in the middle and the one people sing at the end.'],
  ['Talk the next day', 'One thing that worked, one to fix. Then write to the bar, say thank you and ask for another date.'],
];
const check = `<div class="gck">${CHECKLIST.map(([t, items]) => `<div><h3>${esc(t)}</h3><ul>${items.map((x) => `<li><i data-i="ck"></i><span>${esc(x)}</span></li>`).join('')}</ul></div>`).join('')}</div><p class="gck-b"><button type="button" class="btn big k" data-checklist><span>Download the checklist</span><i data-i="down"></i></button><span role="status" data-checklist-say></span></p>`;

const QA: [string, string][] = [
  ['How many people do you need to start a band?', 'Two are enough to begin. Three or four cover most songs: drums, bass, an instrument with chords and a voice.'],
  ['How long before the first gig?', 'With ten songs and a rehearsal every week or two, count on two or three months. Book the date when you’re nearly ready: it makes everyone practice.'],
  ['Covers or our own songs?', 'Covers get you into bars and weddings sooner, and you learn to play together. If you write, put two of yours in the middle of the set and watch the room.'],
  ['Do we need to register the band?', 'It depends on where you live and on how much you earn. To play a few evenings with friends, start with clear rules between you. When money comes in regularly, ask an accountant.'],
  ['What does it cost to start?', 'If everyone has an instrument, the rehearsal room is the main cost. Find out the price per hour and split it before you go.'],
];

export const startABand = () => hero({
  lines: ['How to start', 'a band.'],
  lead: 'Find three people with a free evening, play three songs, then go for ten. The name comes later, and money you talk about before there is any.',
  to: ['#people', 'Start here'],
}) +
  sheet('b', 'people', 'First, the people', 'You don’t need the finest player in town. You need someone who shows up.', steps(PEOPLE)) +
  sheet('c', 'rehearsal', 'The first rehearsal', 'Two hours, three songs.', `<ol class="gw">${HOURS.map(([t, x]) => `<li><h3>${esc(t)}</h3><p>${esc(x)}</p></li>`).join('')}</ol>`) +
  sheet('l', 'songs', 'Ten songs, not thirty', '', `<div class="gtx"><p class="big">Ten songs you can play without looking at each other are nearly an hour of music. That’s a gig.</p><p>Let everyone bring three and keep the ones nobody groans at. For each one write down the key, who starts it and how it ends: endings are where new bands fall over.</p><p>Then play all ten in a row, without stopping to talk, and time it.</p><p>${more('/setlist-maker/', 'Free setlist maker')} ${more('/guides/how-many-songs-in-a-setlist/', 'How many songs in a setlist')} ${more('/bring-your-band/', 'Send us your list and we’ll type it, free')}</p></div>`) +
  sheet('b', 'name', 'Then the name', 'Wait until you’ve rehearsed twice. It’s easier to name something that exists.', steps(NAME)) +
  sheet('k', 'rules', 'Money and absences', 'Six questions. Answer them together in one evening, write down the answers and send them to everyone.', steps(RULES, 'gst g3 gst-k') + `<p class="gmore"><a href="/guides/split-band-pay/">Four fair ways to split band pay</a></p>`) +
  sheet('c', 'gig', 'The first gig', 'Friends in front, nerves on stage, a set you know by heart.', steps(GIG, 'gst g3')) +
  sheet('l', 'checklist', 'The checklist', 'One page to print and hang in the rehearsal room.', check) +
  sheet('b', 'app', 'One place for all of it', '', `<div class="gtx"><p class="big">BandWith has a Free plan with no time limit. Make the band, invite the others, and put the next rehearsal in the calendar.</p><p>When the dates don’t match, send a poll. The songs, with keys and lyrics, are on everyone’s phone. When the first gig comes, each of you sees the times and their own fee.</p><p>${more('/band-management-app/', 'What a band management app does')}</p></div>`) +
  questions(QA) +
  nextPage('/templates/', 'Free templates', 'A contract, a tech rider, a stage plot and an invoice, ready to fill in.');
