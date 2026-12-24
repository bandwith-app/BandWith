/** /setlist-maker/: the free tool right under the first lines (ui/setlistMaker/), then what goes on the sheet, how to order a set, and one added up. */
import { clock, fromTemplate, isSong, timeOf } from '../../ui/setlistMaker/model';
import { makerHtml } from '../../ui/setlistMaker/view';
import { running } from './math';
import { esc, hero, nextPage, questions, sheet, table } from './parts';

const same = (s: string) => s;
/** The list the page opens with; the one added up below is the same, so its numbers can't disagree with it. */
const SHOW = fromTemplate('original', same);
const SONGS = SHOW.sets[0].rows.filter(isSong), LENGTHS = SONGS.map((s) => s.len!);

const steps = (list: [string, string][], cls = 'g3') => `<ol class="gst ${cls}">${list.map(([t, x]) => `<li><h3>${esc(t)}</h3><p>${esc(x)}</p></li>`).join('')}</ol>`;

const ON_IT: [string, string][] = [
  ['The title, as big as it goes', 'Use the name the band uses. If everybody says “Montauk”, write “Montauk”.'],
  ['The key, next to it', 'For the guitarist who changes guitar, and for the sub who learned the songs this week.'],
  ['One short note, if it changes something', '“Capo 2”, “Maya starts”, “no gap”. What takes longer to explain belongs at rehearsal.'],
  ['Where the encore starts', 'A line across the page, so everybody knows when to walk off.'],
  ['One page for each set', 'Two pages on the floor slide apart. At the break, you swap one for the other.'],
  ['The lengths, on another sheet', 'On stage nobody reads them. They help whoever writes the list and whoever runs the sound: that’s the band sheet.'],
];

const ORDER: [string, string][] = [
  ['Open with one you can’t get wrong', 'The engineer is still setting levels during the first song. Pick one where everybody plays from the start.'],
  ['Go straight into the second', 'Say hello after that. The room is listening by then.'],
  ['Put the slow one in the middle', 'After three or four fast ones, when your singer needs a breath too.'],
  ['Keep the same guitar together', 'Every change of tuning is a gap. Put those songs side by side, or have the singer ready with a story.'],
  ['Watch for three in a row', 'Three songs in the same key, or at the same tempo, sound like one long song.'],
  ['Save two for the end', 'The one everybody waits for closes the set. The other one is your encore.'],
];

/** Every song with the time it starts, gaps included. */
let at = 0;
const LIST = table('A 45-minute set, added up', ['No.', 'Song', 'Length', 'Starts at'], SONGS.map((s, i) => {
  const start = at;
  at += s.len! + SHOW.gap;
  return { cells: [String(i + 1), s.title, clock(s.len!), clock(start)] };
}), 'gt-sl');
const TALK = 45, gaps = SONGS.length - 1, total = timeOf(SHOW.sets[0], SHOW.gap).secs, slow = running(LENGTHS, TALK), target = SHOW.sets[0].target! * 60;
const SUM = `<div class="gtx"><p class="big">${SONGS.length} songs make ${clock(running(LENGTHS, 0))} of music. ${gaps} gaps of ${SHOW.gap} seconds add ${clock(gaps * SHOW.gap)}. In all it’s ${clock(total)}, with ${target - total} seconds to spare.</p>` +
  `<p>Now talk for ${TALK} seconds between songs. The gaps become ${clock(gaps * TALK)} and the same list takes ${clock(slow)}: over by ${clock(slow - target)}, which is one song. That’s why the gap has its own box in the maker. Time yours at the next rehearsal.</p>` +
  `<p>Not sure how many songs you need? <a href="/guides/how-many-songs-in-a-setlist/">There’s a table, from 30 minutes to four hours</a>.</p></div>`;

const QA: [string, string][] = [
  ['Is this setlist maker really free?', 'Yes. There’s no account, no email to leave and no logo on your PDF. We make BandWith, an app for bands, and this is a piece of it anyone can use.'],
  ['Is there a blank setlist template?', 'Yes. Choose “Empty template, PDF”: it’s a US Letter page with lines for the title, key, BPM, length and notes, to print and fill in by hand.'],
  ['Can I paste a list I already have?', 'Yes, with one song on each line. A length like 3:42 at the end of a line goes in its own field. What the page can’t read stays in the title, so you see it and nothing gets lost.'],
  ['Where is my setlist saved?', 'In this browser, on this device: another browser doesn’t see it, and we don’t receive it. It goes if you clear the site’s data, and Safari clears it after about seven days of use without a visit here. Keep the PDF or the link.'],
  ['How do I share it with the band?', 'Copy the link: the whole list is written inside it. Whoever opens it can download it or change their own copy, without an account. If you change yours later, send a new link. For a chat there’s also Copy as text.'],
  ['How big should the letters be?', 'Big enough to read standing up, with the sheet on the floor. The page makes them as big as your songs allow: fewer songs, bigger letters. Past 20 songs, split the list into two sets.'],
  ['What’s the difference between a setlist and a repertoire?', 'The repertoire is every song you can play. The setlist is what you play tonight, in order.'],
  ['Can I keep more than one setlist?', 'Yes, up to 20 in each browser. Start a new one from Your setlists here.'],
];

export const setlistMaker = () => hero({
  lines: ['Free setlist', 'maker.'],
  lead: 'Type your songs or paste the list, drag them in order, print a page you can read from the floor. No account.',
  to: ['#maker', 'Write yours'],
}) +
  `<section class="gs gs-k pm-s" id="maker"><div class="in"><h2 class="vh">Write your setlist</h2>${makerHtml(SHOW, same)}<p class="pm-priv">Nothing you write is sent to us. It’s saved in this browser, and a link you copy holds the list inside it.</p></div></section>` +
  sheet('b', 'what', 'What goes on the sheet', 'You read it standing up, in bad light, with both hands busy. So it says little, in big letters.', steps(ON_IT)) +
  sheet('c', 'order', 'How to put a set in order', 'There’s no rule, but these work in most rooms.', `${steps(ORDER)}<p class="gmore"><a class="allq" href="/guides/how-to-start-a-band/">How to start a band<i data-i="right"></i></a></p>`) +
  sheet('b', 'example', '45 minutes, added up', 'It’s the list the maker opens with, by a band we made up. Watch when each song starts.', LIST + SUM) +
  sheet('k', 'app', 'Or keep it with the gig', '', `<div class="gtx"><p class="big">In BandWith you build the setlist from your band’s own songs, and it sits on the gig next to the times.</p><p>Every song has its key, BPM and length, so each set shows how long it runs. The gig gets its own copy: change it for one night and the original stays as it was. On stage, Live keeps every phone on the same song.</p><p><a class="allq" href="/features/songs/">How setlists work<i data-i="right"></i></a> <a class="allq" href="/pricing/">What’s free<i data-i="right"></i></a> <a class="allq" href="/bring-your-band/">Send us your list and we’ll type it, free<i data-i="right"></i></a></p></div>`) +
  questions(QA) +
  nextPage('/stage-plot-maker/', 'Stage plot maker', 'Draw the stage, and the input list fills itself in.');
