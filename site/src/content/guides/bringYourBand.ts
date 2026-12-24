/** /bring-your-band/: a band sends its song list, we type it and send back a file the app loads. Nothing is taken in here: an email, or the address copied (ui/copyAddress.ts). */
import { byIos } from '../store';
import { esc, hero, nextPage, questions, sheet } from './parts';
import { steps } from './templateParts';

export const LIST_EMAIL = 'ciao@bandwith.fun';
/** How long a list and its files are kept after the file is sent back. The privacy pages (public/legal/privacy*.html, #song-lists) say the same number. */
export const LIST_KEEP_DAYS = 30;
/** The email's words. Its link is written again in each language (tools/i18n.ts). */
const SUBJECT = 'Our song list';
const BODY = ['Band name:', 'What we use now:', 'Language we prefer:', '', 'Attach your song list to this email.'];
export const listMailto = (say: (s: string) => string = (s) => s) =>
  `mailto:${LIST_EMAIL}?subject=${encodeURIComponent(say(SUBJECT))}&body=${encodeURIComponent(BODY.map((l) => (l ? say(l) : l)).join('\r\n'))}`;

const address = `<p class="gaddr"><span data-address data-i18n-skip>${LIST_EMAIL}</span><button type="button" data-copy-address hidden><i data-i="copy"></i><span>Copy address</span></button><span role="status" data-copy-say></span></p>`;

/** The app's own words: Repertoire, Songs, Options, "Import song list" (src/lib/i18n/locales). */
const HOW: [string, string][] = [
  ['You send the list.', 'Any order, any format. Titles are enough. Add keys, tempos and lengths if you have them.'],
  ['We type it up.', 'Usually within two working days. If we can’t read a line, we ask you instead of guessing.'],
  ['You load it.', 'Create your account and your band, then open Repertoire, then Songs. Tap the three dots (Options), choose “Import song list” and pick our file. You see every song before it’s added, and you can undo it right after.'],
  ['You bring the others in.', 'If you like, we spend 15 minutes on a call: your next rehearsal on the calendar, a first setlist, and the invite for the band.'],
];
const SEND: [title: string, icon: string, items: string[]][] = [
  ['Send', 'ck', ['Titles', 'Artist', 'Key', 'Tempo', 'Length', 'The order of a set, for your first setlist']],
  ['Keep', 'x', ['Lyrics and sheet music: they belong to whoever wrote them, and you can add your own later in the app', 'Fees, clients and phone numbers: we don’t need them']],
];
const send = `<div class="gck">${SEND.map(([t, icon, items]) => `<div><h3>${esc(t)}</h3><ul>${items.map((x) => `<li><i data-i="${icon}"></i><span>${esc(x)}</span></li>`).join('')}</ul></div>`).join('')}</div>`;

const QA: [string, string][] = [
  ['Is it really free?', 'Yes. The list is free, and the Free plan has no limit on members, songs or setlists.'],
  ['Do I need an account first?', 'No. Send the list, look at the file, then decide.'],
  ['We already use another app.', 'If it exports a list, send the export. If not, a few screenshots will do.'],
  ['Can you add our gigs too?', 'Not from the outside: gigs hold clients and fees. On the call we can add the first one together.'],
  ['Does it work on my phone?', byIos(
    'Yes. BandWith runs in the browser and on Android. On Apple phones and tablets, use the browser for now.',
    'Yes. BandWith is on Google Play for Android and in the App Store for Apple phones and tablets, and it runs in any web browser.', 'p')],
  ['Why do you do this?', 'Because typing in every song is where a lot of bands get stuck. We’re two musicians and we’ve done it too.'],
];

export const bringYourBand = () => hero({
  lines: ['Bring your band.', 'We’ll do', 'the typing.'],
  lead: 'Send us your song list the way it is: a spreadsheet, a PDF, a note, a photo of the page. We type it up and send you a file that BandWith loads in one go. It’s free.',
  to: [esc(listMailto()), 'Send your list'],
  icon: 'up',
  attrs: ' data-list-mail',
  under: address,
}) +
  sheet('b', 'how', 'How it works', '', steps(HOW)) +
  sheet('c', 'send', 'What to send, and what to keep', '', send) +
  sheet('l', 'yours', 'Your band stays yours', '', `<div class="gtx"><p class="big">We never join your band and never ask for your password.</p><p>You create the account and the band. We use the list only to make your file, and delete it within ${LIST_KEEP_DAYS} days, or sooner if you ask. An AI assistant helps us read it, so leave out people’s names, fees and phone numbers.</p><p><a class="allq" href="https://app.bandwith.fun/legal/privacy.html#song-lists">How we handle your list<i data-i="right"></i></a></p></div>`) +
  questions(QA) +
  nextPage('/guides/how-to-start-a-band/', 'How to start a band', 'People, first rehearsal, ten songs, a name, money, first gig.');
