/**
 * Short, quotable answers for people, search engines and AI assistants (AEO/GEO).
 *
 * - DEFINITION: what BandWith is, in one paragraph (home page, llms.txt, JSON-LD).
 * - HOME_ANSWERS: the home page FAQ. ANSWERS[slug]: the Q&A under each channel page.
 * - The /faq/ page gathers all of them and carries their FAQPage JSON-LD, built
 *   from the Q&A it shows (tools/seo.ts), so markup and page never disagree and
 *   no question is marked up on two URLs (the Get page marks up its own).
 *
 * Rules: the question as people ask it, ending in "?"; the answer stands alone
 * (names BandWith or the feature, no "see above"), 15–80 words, plain text,
 * facts the channel page and the Academy already state. No plan prices.
 * Every string needs its IT and ES key (src/i18n/dict), like the rest of the copy.
 */
import { LIMITS } from './limits';
import { SCORES_LIVE } from './site';

/** `aLive`: the answer once the Apple app is in the App Store; until then `a` is shown (content/store.ts). */
export type QA = { q: string; a: string; aLive?: string };

/** The stores' first line (store/texts/release, description.txt): the same sentence there, here, in llms.txt and in the schema. */
export const ONE_LINE = 'BandWith is the band manager app for working bands.';
export const DEFINITION =
  `${ONE_LINE} Gigs, rehearsals, setlists, quotes and fees live in one place, so nobody digs through chats for the load-in time. ` +
  'Each person sees only their part, and Live runs the show itself. It works on phones, tablets, computers and the web.';

export const HOME_ANSWERS: QA[] = [
  {
    q: 'Who is BandWith for?',
    a: 'Working bands that play gigs: wedding, party, cover and original bands, with one or more admins who run the band. Members see the gigs they play and their own fee. Subs, the musicians who cover for a member, get only the requests sent to them.',
  },
  {
    q: 'Is BandWith free?',
    a: `Yes. BandWith’s Free plan costs nothing, doesn’t expire and has everything you need to play, with no limit on members. From January 1, 2027 it includes ${LIMITS.free.clientEvents} new client event a month, ${LIMITS.free.admins} admin and ${LIMITS.free.storage} of storage per band. Pro and Bandleader are optional paid plans for bands that work with clients, or want the click apart from the backing track.`,
  },
  {
    q: 'Which devices does BandWith run on?',
    a: 'BandWith runs on Android phones and tablets, on iPhone and iPad, and in any web browser. Get it from Google Play or the App Store, or open it in the browser. It’s the same account and the same data everywhere; only the layout changes with the screen.',
  },
  {
    q: 'How does a band share one calendar?',
    a: 'In BandWith, gigs, rehearsals and quotes share one calendar for the whole band. An admin books a gig on one page, and every musician on the lineup gets the date, the venue, the call times and their own fee.',
  },
  {
    q: 'Can band members see each other’s fees?',
    a: 'No. In BandWith each member sees only their own fee, and whether it was paid. The client, the band fee and other people’s fees stay with the admins, and the server enforces it: a member’s phone never receives them.',
  },
  {
    q: 'Does BandWith work without internet at the venue?',
    a: 'Yes. BandWith keeps the bands, gigs and setlists you last loaded on the device, and the phone apps download the setlists of your next 7 days once you say yes. In Live the leader’s phone keeps the whole band on the same song and the same count-in over Bluetooth, with no pairing, when the venue has no signal.',
  },
  {
    q: 'Which languages is BandWith in?',
    a: 'The BandWith app and the BandWith Academy guide are in English, Italian, Spanish, French, German and Portuguese. Quotes, contracts and the client’s page can be sent in the client’s language.',
  },
];

export const ANSWERS: Record<string, QA[]> = {
  'calendar-gigs': [
    {
      q: 'What is a good gig management app for a band?',
      a: 'BandWith keeps every gig on one page: the times, the venue, the lineup, the setlist, the gear and the pay, on a calendar the whole band shares. An admin books it once and every musician gets the gig’s call times and their own fee. The Free plan includes it, on phones, tablets and computers.',
    },
    {
      q: 'How do I book a gig for the whole band?',
      a: 'In BandWith, tap Create, then New gig. It’s one page: pick the day, then the times, the place and who plays, with each musician’s fee. Only the day is needed now; the rest can wait. Tap Create gig and every musician gets an invitation with the date, the call times and their own fee.',
    },
    {
      q: 'How do I find a date when every member is free?',
      a: 'When you pick a date for a gig or a rehearsal, BandWith tints each day by how many members are free, from all their calendars. It shows counts only: never who is busy, or why.',
    },
    {
      q: 'What happens when a gig’s date or venue changes?',
      a: 'The lineup gets one Gig updated notice for a new date, time, call time or venue. A changed fee reaches only that musician. Everyone’s calendar in BandWith shows the change at once.',
    },
  ],
  'quotes-contracts': [
    {
      q: 'Is there an app for band quotes, contracts and invoices?',
      a: 'Yes. In BandWith a band prices a show on one page and sends the client a private link. The client accepts it in the browser, with no account. The contract starts from the same quote, and the final balance goes out as a numbered invoice. BandWith keeps track; it doesn’t move the money.',
    },
    {
      q: 'How do I send a quote for a gig?',
      a: 'In BandWith, tap Create, then New quote. One page takes the client, the date and times, the place and the lineup from your pricing sheet. Look over the PDF, page by page, and send a personal link by email, WhatsApp or text message.',
    },
    {
      q: 'Does the client need an account to accept a quote?',
      a: 'No. The client opens a personal link in any browser and accepts with their name, declines, or writes to you. BandWith notifies you of each answer, and an accepted quote becomes the gig with one tap.',
    },
    {
      q: 'Can I invoice the client for a gig?',
      a: 'Yes, for the final balance. When you send it, BandWith gives it the next number of your band’s own series and a PDF, and once you mark it paid the same document is the receipt. It is not a tax invoice: where the law asks for one, issue it the way you do today.',
    },
    {
      q: 'Does the client see what each musician earns?',
      a: 'No. On the quote the client sees the lineup as one line and the total, never each musician’s fee. Quotes and contracts stay with the band’s admins in BandWith.',
    },
    {
      q: 'Do band members know about a gig before the client confirms?',
      a: 'They see a hold, not the quote. When an admin saves a quote in BandWith, every member gets a Possible gig row under Your turn on Home, with I’m free and I can’t right on it. Tap the row for the day, the time and the place. No client and no fee. If the quote falls through, they’re told the date is free again.',
    },
    {
      q: 'What if I change a quote after the client accepted it?',
      a: 'From version 2.0, BandWith keeps what the client accepted and shows you what is different now. You can keep the accepted version, or ask the client about the change with the same link. Until they answer, the PDF and the contract carry what they said yes to.',
    },
  ],
  money: [
    {
      q: 'Can I track a gig’s expenses and mileage?',
      a: 'Yes. On the gig, open Money and tap Add expense: mileage, rental, commission, parking and tolls, food or gear. For a US band BandWith fills in the IRS rate per mile for the gig’s date, and you can change it. Every expense comes off the band fund. Only admins see them.',
    },
    {
      q: 'What does BandWith give our accountant at the end of the year?',
      a: 'Three CSV files by payment date, for income, expenses and payouts, and one with the year’s totals per musician. US bands can tick W-9 on file and see who reached the 1099-NEC threshold. It is a bookkeeping helper, not tax advice, and it is complete on the Free plan.',
    },
    {
      q: 'How do I keep track of what the band owes each musician?',
      a: 'In BandWith you set each musician’s fee on the gig, or Fee to be discussed until it’s agreed. After the show, once the client has paid in full, Home lists Payouts due: the admin taps Mark as sent, and the payout reads Sent until the musician taps Received.',
    },
    {
      q: 'Can a gig be confirmed before the fee is agreed?',
      a: 'Yes. On the new gig, under Who plays, tap Fee to be discussed (TBD): the date is confirmed now and the money later. Invitations say the fee is to be discussed until an admin sets it.',
    },
    {
      q: 'Which currencies does BandWith support?',
      a: 'BandWith works in euros, US dollars, British pounds and Swiss francs, with VAT or sales tax at the rate you set. Each quote keeps the currency it was made in.',
    },
  ],
  'rehearsals-polls': [
    {
      q: 'What app can a band use to schedule rehearsals?',
      a: 'BandWith has rehearsal polls. Offer a few dates, everyone taps the ones they can make, and an admin locks in the best. The rehearsal lands on the whole band’s calendar with the room, each person’s share of the cost and the songs to work on. It’s in the Free plan, on phones, tablets and computers.',
    },
    {
      q: 'How do I schedule a band rehearsal everyone can make?',
      a: 'In BandWith, send an availability poll with a few dates and a vote-by time. Everyone taps the dates they can make, votes update live, and an admin locks in the top pick: the rehearsal is created and the poll closes.',
    },
    {
      q: 'How is the rehearsal room cost split?',
      a: 'Enter the room cost on the rehearsal or the poll and BandWith works out each person’s share. Members see only their share; the total stays with the admins.',
    },
    {
      q: 'Can rehearsals repeat every week?',
      a: 'Yes. A BandWith rehearsal can repeat weekly, every two weeks or monthly, with one roster and one answer for the whole series, and every date on the calendar. An admin can delete one date or the whole series.',
    },
  ],
  chat: [
    {
      q: 'Is there a separate chat for each gig?',
      a: 'Yes. Every gig and rehearsal in BandWith has its own chat with the lineup and the admins. The day, the load-in or start time and the place stay pinned on top, one tap from the event.',
    },
    {
      q: 'Who can message whom in the band chat?',
      a: 'In BandWith, admins can message anyone in their bands. Members message the admins directly and talk to each other in the band chat or the gig chat. Subs are in no chat.',
    },
    {
      q: 'Does the gig chat show fees?',
      a: 'No. The strip on top of a BandWith event chat shows the times, the place and the status of the gig, never the fee or the client.',
    },
  ],
  songs: [
    {
      q: 'Is there a setlist app that works offline?',
      a: 'Yes. BandWith keeps the setlists, lyrics and chords you’ve opened on your device, so they still open with no signal. In the phone and tablet apps, say yes once and the setlists of your next 7 days download by themselves. What you change offline waits, and is sent when you’re back online.',
    },
    {
      q: 'How do I build a setlist for a gig?',
      a: 'In BandWith, open Setlists in the Repertoire, name a new one and tap Add songs. Filter by genre, tap songs in, drag them into order and save. Load the setlist into a gig and the gig gets its own copy, which admins can change on the night.',
    },
    {
      q: 'Can each musician transpose a song for themselves?',
      a: 'Yes. In BandWith each player moves My key up or down on their own screen. Only that screen changes: the band’s copy of the song stays in its key.',
    },
    {
      q: 'Can a song have a different key in one setlist?',
      a: 'Yes, since version 2.0. In a BandWith setlist an admin taps a song’s key and moves it for that setlist only. The setlist, Live, the rehearsals and the PDF show the new key and how far it is from the usual one, such as D +2. The song and the other setlists stay as they are.',
    },
    {
      q: 'Can I keep my own version of a band’s song?',
      a: 'Yes, since version 2.0. In BandWith, Make my version copies the song into My songs, where only you see it. Change its key, words or chords: the band’s song stays as it is. An admin can then update the band’s, and a member can suggest it. If you leave the band, your version stays with you.',
    },
    {
      q: 'Can I add PDF sheet music to a song?',
      a: 'Yes, since version 2.0. A song in BandWith can hold PDFs or photos, up to 40 pages in the order you choose. You can write on them, and only you see your marks; since version 2.2 an admin can also write for the whole band. If the song’s words or chart are in BandWith too, show once where each part starts and the pages follow when you tap Play. A PDF on its own stays still, and you scroll it.',
    },
    ...(SCORES_LIVE ? [{
      q: 'Can each player have their own part of a score?',
      a: 'Yes, since version 2.0. An admin adds a MusicXML file to the song in BandWith and says who plays what, and each player opens the song on their own part. While you play, the bar being played lights up, and whoever leads can take everyone to a letter or a bar number.',
    }] : []),
    {
      q: 'Can I import chord charts from iReal Pro?',
      a: 'Yes. Tap a song or a playlist on the iReal Pro forum and BandWith imports the chords, form, key, style and tempo. iReal Pro charts carry no lyrics or melody. ChordPro and MusicXML files work too, and those bring their lyrics.',
    },
    {
      q: 'Where do the band’s lyrics and chords live?',
      a: 'In the BandWith repertoire: one library with each song’s key, tempo, lyrics with chords and recordings. Every active member can read it, and changes to the band’s songs go through the admins.',
    },
    {
      q: 'Can the lyrics show who sings which line?',
      a: 'Yes. In BandWith an admin marks a line, or a few words, as Lead, 2nd voice, Backing, All or Spoken, and says who sings what: each singer gets a color, and their name shows next to their lines. Each part looks different in the lyrics, and with My part every singer sees their own lines bright and the rest dimmed, on the song’s page and on stage. Everyone shows every line.',
    },
  ],
  stage: [
    {
      q: 'Is there an app that shows lyrics and chords to the whole band on stage?',
      a: 'Yes. In BandWith, Live opens the same song on every phone and tablet in the band, with its lyrics, chords, chart or score. The leader taps Play, everyone is counted in and the screens follow line by line. With no internet, the phone and tablet apps stay together over Bluetooth, once each has opened the gig online.',
    },
    {
      q: 'What is Live in BandWith?',
      a: 'Live is the BandWith gig-day screen: it opens on the song, with its lyrics, chords, chart or score, on every phone in the band. The leader moves to the next song or taps Play, and every phone follows.',
    },
    {
      q: 'Does Live work without internet?',
      a: 'Yes. Say yes once and the BandWith phone apps keep the setlists of your next 7 days on the phone, with lyrics, chords and your notes. With no signal, the leader’s phone keeps the band on the same song, the same count-in and the same beat light over Bluetooth, with no pairing. The web app has no Bluetooth and no automatic download: a browser keeps a gig you opened readable, and the band’s sync needs the internet.',
    },
    {
      q: 'What does the Playback screen do?',
      a: 'Playback is for one device, an admin’s or a named member’s, the one that plays the songs’ audio into the mixer. In BandWith it shows the setlist, the song that’s playing and the next one, with Prev, Play, Stop and Next. Open another song to check it while the band plays: the band’s phones stay where they are.',
    },
    {
      q: 'Is there a metronome?',
      a: 'It has one you see and one you hear. The beat light in BandWith is a glow around the edge of every phone on the beat, brighter on one. It isn’t meant for in-ear monitors. It lives in Options, for rehearsals; a member also has it in the bar. On Pro and Bandleader, a backing track plays with a click: the track on the left, the click on the right. The count-in can add a click in headphones too.',
    },
    {
      q: 'How does the band count in a song?',
      a: 'In BandWith the leader taps Play and every phone counts 1 2 3 4 on the same beat. You come in after 4. If your drummer counts, press Play on the one and the song starts right away. Stop ends it on every phone: held while the song plays, a tap during the count-in. With no internet it reaches the phone and tablet apps over Bluetooth, if the gig was opened once online; in a browser it needs the internet.',
    },
    {
      q: 'How do I stop calls and notifications during a gig?',
      // The steps for Apple devices are in the Apple app only: until it is in the App Store, those readers have the web app.
      a: 'From version 2.0, BandWith’s own notifications wait in the inbox while you play. In the Android app, allow it once and Do Not Disturb turns on when you play and off after. On Android 10 to 14, an app you let through still rings. On Apple phones and tablets and on a computer, turn on Do Not Disturb yourself. Alarms still ring.',
      aLive: 'From version 2.0, BandWith’s own notifications wait in the inbox while you play. In the Android app, allow it once and Do Not Disturb turns on when you play and off after. On Android 10 to 14, an app you let through still rings. On Apple phones and tablets, BandWith shows how to make a Focus just for it, once: your Do Not Disturb stays as it is. On a computer, turn on Do Not Disturb yourself. Alarms still ring.',
    },
    {
      q: 'Can every phone follow the song bar by bar?',
      a: 'Yes. When the leader taps Play in BandWith, the chord to play lights up on its beat and the line being sung is tinted on every phone that follows, and Up next names the next song. Each player can turn Moving highlight off in Options. The leader can repeat a section or stop. The song needs a BPM.',
    },
  ],
  'stage-plot-rider': [
    {
      q: 'Is there a stage plot app for bands?',
      a: 'Yes. In BandWith every gig has a stage plot you draw with a finger, and the input list fills itself in from it. The plot, the rider and who brings what go to the venue as one link that opens with no account. To make just one plot, our free stage plot maker works in the browser.',
    },
    {
      q: 'How do I make a stage plot on my phone?',
      a: 'In BandWith, open the gig, then Rider & stage, and tap Edit under Stage plot. Add the musicians and the gear, hold an item and drag it into place. The input list fills itself in from the plot, in desk order.',
    },
    {
      q: 'How do I send our rider to the venue?',
      a: 'Open the gig’s Rider & stage and tap Share link, or Share rider PDF for a file. The venue opens the rider in a browser with no account: the gig’s times, the stage plot, the input list and who brings what, never the client or any fee. It can answer right there: Looks good or Needs changes.',
    },
    {
      q: 'What if the rider changes after we sent it?',
      a: 'Tap New version: the rider goes back to Draft as the next version. Share it again and the venue’s link shows the new one. Show readiness in BandWith notes which version was sent.',
    },
  ],
  people: [
    {
      q: 'How do I find a sub when a member can’t play?',
      a: 'When a member declines a gig, open the lineup in BandWith and tap Find a sub. Subs on the same instrument come first. Ask in the app, or by WhatsApp, SMS or email with a reply link.',
    },
    {
      q: 'Does a sub need to install the app?',
      a: 'No. A sub can answer I’m in, Not sure yet or I can’t on a web page with no account, or in Sub gigs if they use BandWith. The street address reaches them only after a yes.',
    },
    {
      q: 'How do I invite musicians to the band?',
      a: 'From version 2.2, open Members in BandWith, tap Invite the band and share the link in the band’s chat. It works for 30 days, and you can turn it off. Each person signs up with any email and asks to join, and an admin lets them in. You can also invite one person by email. Nobody joins without saying yes.',
    },
    {
      q: 'Can BandWith track the band’s gear?',
      a: 'Yes. Each piece of gear in BandWith has an owner, a status (Available, In use, In repair or Missing) and who has it. Bundle items into kits, then pick a kit on the gig and tick it off as you load the van.',
    },
  ],
  privacy: [
    {
      q: 'What can a band member see in BandWith?',
      a: 'A member sees the gig’s times, the venue and address, the lineup, the setlist and rider to read, and their own fee. Never the client, the band fee, quote totals or anyone else’s fee.',
    },
    {
      q: 'What does a sub see?',
      a: 'A BandWith sub sees only the request: date, times, venue, city, role and the fee offered. After they say yes, they also get the street address, that gig’s setlist and the rehearsals made for it. Nothing else of the band.',
    },
    {
      q: 'Can I export or delete my data?',
      a: 'Yes. In Privacy & account, Export my data saves a JSON copy of your profile, bands, personal gigs and gig answers, and Delete account removes your profile, personal gigs and direct messages for good. Your messages in band, gig and group chats stay, shown as from a Former member.',
    },
    {
      q: 'Does BandWith send crash reports?',
      a: 'Yes, unless you switch it off. When something breaks, BandWith sends the error message, its trace, the screen, the app version and the platform, with no name, email or account id, and deletes it after 14 days. Turn it off on each device in Band › You & settings › Privacy & account › Send crash reports. Crash details from the phone apps go to Firebase Crashlytics only if you accepted Anonymous usage statistics.',
    },
  ],
  devices: [
    {
      q: 'Is there a BandWith app for phones and tablets?',
      a: 'Yes. BandWith has an app for Android phones and tablets, on Google Play. The Apple app is on its way to the App Store: until it arrives, Apple phones and tablets use BandWith in the browser, with the same account.',
      aLive: 'Yes. BandWith has apps for Android phones and tablets, on Google Play, and for Apple ones, in the App Store. The same account also works in any web browser.',
    },
    {
      q: 'Does BandWith work on tablets and dual-screen phones?',
      a: 'Yes. On a tablet held sideways, as on a computer, BandWith shows two panes: the list on the left, what you open on the right. On a dual-screen phone it fits every posture: closed, open like a book, and half folded like a laptop.',
    },
    {
      q: 'What can the phone apps do that the web can’t?',
      a: 'The BandWith phone apps add push notifications, Face ID or fingerprint, app lock, a lock for Live left on a stand, setlists downloaded by themselves for gigs with no signal, and Bluetooth sync between phones. The web app has the same data and roles, without those: it keeps a gig you opened readable offline.',
    },
  ],
};

/** Every Q&A on the site, in /faq/ order: the home questions, then each channel's. */
export const ALL_ANSWERS = (): QA[] => [...HOME_ANSWERS, ...Object.values(ANSWERS).flat()];
