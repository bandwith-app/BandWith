/**
 * The channel hero's product (owner, 11-30: "B, campo lime"): one screen of
 * the app drawn in HTML at a size people can read, on a lime field, and three
 * notes beside it that say, in reading order, what to look at. A number on
 * the screen (1, 2, 3) marks the part each note is about.
 * Rendered by pageRender.ts (hero), styled by styles/fhero.css (the screen
 * is in em: the hero sets its size, never under 13px a unit).
 *
 * Drawn, not captured, so the hero is translated with the page (the
 * dictionaries hold the Italian and Spanish UI's words) and the examples are
 * the site's own (README, "The examples are American"): Velvet Static,
 * Hudson Valley Wedding at Glenwood Manor, Rhinebeck, NY, the demo's day (demoDates.ts),
 * the Rooftop Session at Aurora Rooftop, Brooklyn, 12-hour clock, dollars.
 * Each screen follows the Academy capture named in `from` (layout and the
 * app's labels, src/lib/i18n) and the page's own demo where it has one (the
 * rehearsal poll is the demo's poll, on next week's days: content/demoDates.ts;
 * the fees are the demo's fees).
 *
 * The notes go 1 lime, 2 paper, 3 ink: what the band does, what everyone
 * sees, what stays with an admin (or the server).
 */
import { dayLabel, dayOfMonth, DEMO, monthDay, monthOf, pollDays, weekdayOf } from './demoDates';

const WHEN = dayLabel(DEMO.gig), SENT = monthDay(DEMO.on(-8)), OPENED = monthDay(DEMO.on(-7)), MONTH = monthOf(DEMO.gig).name;
export type HeroTone = 'lime' | 'paper' | 'ink';
export type HeroNote = { tone: HeroTone; label: string; line: string };
export type HeroUi = {
  /** The Academy capture the drawing follows (academy/public/shots/<from>@phone.webp). */
  from: string;
  alt: string;
  screen: string;
  notes: [HeroNote, HeroNote, HeroNote];
};

const ico = (id: string) => `<svg class="ico" aria-hidden="true"><use href="#i-${id}"/></svg>`;
/** The tab bar's house: no page of the site has it in its sprite. */
const HOME = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M3 11 12 4l9 7M6 10v10M18 10v10M10 20v-5M14 20v-5"/></svg>';
/** The number on the screen that a note points to: on the screen's left edge, or its right (`r`). */
const mark = (n: 1 | 2 | 3, side: 'l' | 'r' = 'l') => `<i class="hs-n hs-n--${n}${side === 'r' ? ' hs-n--r' : ''}" aria-hidden="true">${n}</i>`;
/** Names, song titles and lyrics stay as written, in every language. */
const keep = (s: string) => `<span data-i18n-skip>${s}</span>`;
const notes = (a: [string, string], b: [string, string], c: [string, string]): HeroUi['notes'] => [
  { tone: 'lime', label: a[0], line: a[1] },
  { tone: 'paper', label: b[0], line: b[1] },
  { tone: 'ink', label: c[0], line: c[1] },
];
const head = (kicker: string, title: string, sub = '') =>
  `<div class="hs-head"><p class="hs-m hs-dim">${kicker}</p><p class="hs-t">${title}</p>${sub ? `<p class="hs-m hs-dim">${sub}</p>` : ''}</div>`;
const tick = (on: boolean) => `<i class="hs-tick${on ? ' is-on' : ''}" aria-hidden="true">${on ? ico('check') : ''}</i>`;
const avatar = (ini: string) => `<i class="hs-av" data-i18n-skip>${ini}</i>`;

/** A day of the poll: data-poll-* let the browser move it to the current week (ui/pollDays.ts). */
const pollDay = (i: number, iso: string, part: 'wd' | 'n' | 'label', text: string | number) =>
  `data-poll-day="${i}" data-poll-part="${part}" data-poll-iso="${iso}">${text}`;
const date = (i: number, iso: string, time: string, votes: number, on = false) =>
  `<div class="hs-date${on ? ' is-on' : ''}"><span class="hs-m" ${pollDay(i, iso, 'wd', weekdayOf(iso))}</span><b ${pollDay(i, iso, 'n', dayOfMonth(iso))}</b><span class="hs-m hs-date__t">${time}</span>` +
  `<span class="hs-dots">${[0, 1, 2, 3, 4].map((i) => `<i${i < votes ? ' class="is-on"' : ''}></i>`).join('')}</span></div>`;

/** The rehearsal poll's screen, on next week's days from `now` (the build; the browser moves them on). */
export function pollHeroScreen(now: Date = new Date()) {
  const { days } = pollDays(now);
  return (
    head('Rehearsal poll · Active', 'Extra rehearsal next week') +
    `<p class="hs-row">${mark(2)}<span>3 of 5 answered</span></p>` +
    `<p class="hs-m">Select the dates that work for you</p>` +
    `<div class="hs-dates">${mark(1)}${days.map((d, i) => date(i, d, '7:00 PM', [3, 1, 2][i], i !== 1)).join('')}</div>` +
    `<p class="hs-m hs-dim">Responses · Lock in a date</p>` +
    `<div class="hs-card hs-resp">${mark(3)}<div><p class="hs-resp__d"><b ${pollDay(0, days[0], 'label', dayLabel(days[0]))}</b><span class="hs-tag">Top pick</span></p><p class="hs-sub">7:00–10:00 PM · 3/5 available</p></div><span class="hs-btn hs-btn--lime">Lock in</span></div>` +
    `<div class="hs-bar"><span class="hs-btn">None of these dates</span><span class="hs-btn hs-btn--lime">${ico('check')}Done</span></div>`
  );
}

export const HERO_UI: Record<string, HeroUi> = {
  'calendar-gigs': {
    from: 'gig-workspace-admin',
    alt: `A gig on a phone: Hudson Valley Wedding at Glenwood Manor, ${WHEN}, load-in 3:00 PM, soundcheck 4:30 PM, show 8:30 PM, and Show readiness 5/6 with lyrics and charts to do`,
    screen:
      `<div class="hs-gig">${mark(1)}<p class="hs-tags"><span class="hs-tag hs-tag--ink">Gig</span><span class="hs-tag hs-tag--ink">Confirmed</span><span class="hs-tag hs-tag--ink">You’re in</span></p>` +
        `<p class="hs-t">Hudson Valley Wedding</p><p class="hs-m" data-i18n-skip>Glenwood Manor · 14 Orchard Rd</p><p class="hs-m hs-gig__when">${WHEN} · 8:30 PM–12:30 AM</p></div>` +
      `<div class="hs-times hs-times--3">${mark(2)}<div><span class="hs-m">Load-in</span><b>3:00 PM</b></div><div><span class="hs-m">Soundcheck</span><b>4:30 PM</b></div><div><span class="hs-m">Show</span><b>8:30 PM</b></div></div>` +
      `<p class="hs-h">Show readiness · 5/6</p>` +
      `<ul class="hs-list hs-card">${mark(3)}` +
        `<li>${tick(true)}<span>Setlist · 8 songs</span></li>` +
        `<li>${tick(false)}<span><span class="hs-check">Lyrics &amp; charts · 0 of 8 songs</span><span class="hs-tag">To do</span></span><span class="hs-tag hs-tag--line">Skip</span></li>` +
        `<li>${tick(true)}<span>Lineup · 5 of 5 confirmed</span></li>` +
      `</ul>`,
    notes: notes(
      ['Book it on one page', 'Lineup, date and venue: the gig lands on everyone’s calendar.'],
      ['Call times for all', 'Load-in, soundcheck and show reach every phone in the lineup.'],
      ['What’s still to do', 'Show readiness ticks what’s settled and marks the rest To do.'],
    ),
  },
  'quotes-contracts': {
    from: 'quote-client-confirmation',
    alt: `A quote on a phone: the Northwind spring gala, Discussing, the client asking to add a DJ set after the band, Reply, and What happened: opened by the client on ${OPENED}, sent on ${SENT}`,
    screen:
      `<div class="hs-head">${mark(3, 'r')}<p class="hs-tags"><span class="hs-tag hs-tag--quote">Quote</span><span class="hs-tag hs-tag--quote">Discussing</span></p>` +
        `<p class="hs-t">Spring gala</p><p class="hs-m hs-dim" data-i18n-skip>Northwind Conferences · $4,700</p></div>` +
      `<div class="hs-card hs-convo"><p class="hs-m hs-dim">Conversation</p>` +
        `<div class="hs-bubble">${mark(2)}<p>Could you add a DJ set after the band? We would like music until 1 AM.</p><p class="hs-m hs-dim">${keep('Northwind Conferences')} · ${monthDay(DEMO.on(-5))}, 5:00 PM</p></div>` +
        `<span class="hs-btn hs-btn--lime hs-btn--wide">${ico('message-circle')}Reply</span>` +
      `</div>` +
      `<div class="hs-card hs-log">${mark(1)}<p class="hs-m hs-dim">What happened</p>` +
        [['Opened by the client', OPENED], ['Sent via WhatsApp', SENT]].map(([w, d]) => `<p><span>${w}</span><span class="hs-m hs-dim">${d}</span></p>`).join('') +
      `</div>`,
    notes: notes(
      ['A link, sent your way', 'WhatsApp, text or email: the client opens it with no account.'],
      ['The client answers', 'Accept with a name, decline, or ask. You get a notification.'],
      ['The yes becomes the gig', 'Create gig, then prepare the contract.'],
    ),
  },
  money: {
    from: 'basics-home-admin',
    alt: 'Fees and payouts on a phone after Hudson Valley Wedding: five musicians with their fees, Leo M. and Sara marked Received, three still owed, and Mark as sent',
    screen:
      head('Hudson Valley Wedding', 'Money', `${WHEN} · Payouts due $1,020`) +
      `<ul class="hs-pay">${mark(1)}` +
        [['LM', 'Leo M.', 'Bass', '$480', true], ['SA', 'Sara', 'Vocals', '$400', true], ['NI', 'Nico', 'Drums', '$420', false], ['TO', 'Tom', 'Guitar', '$420', false], ['LP', 'Lena P.', 'Keys', '$180', false]]
          .map(([ini, n, r, fee, paid], i) => `<li${i === 1 ? ' class="is-you"' : ''}>${i === 1 ? mark(2, 'r') : ''}${avatar(ini as string)}<span><b data-i18n-skip>${n}</b><small>${r}</small></span><b class="hs-fee">${fee}</b><span class="hs-m${paid ? ' hs-dim' : ' hs-pay__go'}">${paid ? 'Received' : 'To pay'}</span></li>`).join('') +
      `</ul>` +
      `<div class="hs-one">${mark(3)}<span class="hs-btn hs-btn--lime hs-btn--wide">Mark as sent</span></div>`,
    notes: notes(
      ['A fee per musician', 'Set on the gig, from each person’s default or the band’s rates.'],
      ['Only your own fee', 'Sara sees her $400 and whether it was sent. Nobody else’s.'],
      ['Paid after the show', 'Mark as sent: each one reads Received when the musician says so.'],
    ),
  },
  'rehearsals-polls': {
    from: 'shot-poll-card',
    alt: 'A rehearsal poll on a phone: Extra rehearsal next week, 3 of 5 answered, three dates to tap, and the top pick with Lock in',
    screen: pollHeroScreen(),
    notes: notes(
      ['Members tap the days', 'Each one taps every date that works, or None of these dates.'],
      ['Answers come in live', 'Until the vote-by time an admin sets.'],
      ['An admin locks it in', 'The top pick becomes the rehearsal, on the calendar.'],
    ),
  },
  chat: {
    from: 'shot-event-chat',
    alt: 'The event chat of Rooftop Session on a phone: Today, load-in 5:00 PM at Aurora Rooftop, Brooklyn, a message read by everyone, and a reply that mentions Sara',
    screen:
      `<div class="hs-chathead"><i class="hs-ev" aria-hidden="true">${ico('music')}</i><div><p class="hs-t hs-t--sm">Rooftop Session</p><p class="hs-sub">5 members</p></div></div>` +
      `<div class="hs-strip">${mark(1)}<i class="hs-ev" aria-hidden="true">${ico('music')}</i><div><p class="hs-m">Today · Load-in 5:00 PM</p><p class="hs-sub">Aurora Rooftop, Brooklyn</p></div>${ico('arrow-up-right')}</div>` +
      `<p class="hs-day"><span class="hs-m">Today</span></p>` +
      `<div class="hs-msg hs-msg--me">${mark(2, 'r')}<p>Setlist is attached to the event, check the second set order.</p><p class="hs-m hs-msg__t">8:56 AM <span class="hs-ticks" role="img" aria-label="Read">${ico('check-check')}</span></p></div>` +
      `<div class="hs-msg">${mark(3)}<p class="hs-m hs-msg__who">${keep('Nico')}</p><p>${keep('@Sara')} on it. Can we open the second set with ${keep('September')}?</p></div>` +
      `<div class="hs-input"><span>Write a message…</span><i class="hs-send" aria-hidden="true">${ico('arrow-right')}</i></div>`,
    notes: notes(
      ['A chat for each gig', 'The day, the load-in and the place stay on top, one tap from the gig.'],
      ['Read by everyone', 'Two colored ticks: the whole chat has read it.'],
      ['Reply and mention', 'Swipe to reply, type @ and a name to tell someone.'],
    ),
  },
  songs: {
    from: 'music-reader',
    alt: 'A song on a phone: Harbor Lights at 88 BPM, moved from A up to B on this phone, the first verse with chords above the words, My key with minus and plus, and the tabs Lyrics and Chart with Chords on',
    screen:
      head('Velvet Static', keep('Harbor Lights')) +
      `<p class="hs-pills">${mark(3)}<span>B (+2)</span><span>88 BPM</span><span>4/4</span><span>3:21</span></p>` +
      `<div class="hs-lyr" data-i18n-skip><p class="hs-m hs-dim">Verse 1</p>` +
        `<p><b>B</b><b>F♯</b></p><p>Harbor lights are burning low</p>` +
        `<p><b>G♯m</b><b>E</b></p><p>Every boat is coming home</p></div>` +
      `<div class="hs-key">${mark(2)}<span class="hs-m">My key</span><span class="hs-round">−</span><b>B<small class="hs-m">+2</small></b><span class="hs-round">+</span></div>` +
      `<div class="hs-foot">${mark(1)}<span class="hs-tag hs-tag--on">Lyrics</span><span class="hs-m hs-dim">Chart</span><span class="hs-tag hs-tag--line">${ico('check')}Chords</span><span class="hs-btn hs-btn--lime">${ico('play')}Play</span></div>`,
    notes: notes(
      ['Read it your way', 'Lyrics for the singer, chords for guitar, keys and bass.'],
      ['Your key, your screen', 'My key moves with − and +. The band’s copy stays put.'],
      ['One library, kept by admins', 'Members suggest a change; an admin accepts it or not.'],
    ),
  },
  stage: {
    from: 'live-v2-screen',
    alt: 'Live on a phone: song 1 of 11, Superstition, with September next, the chords of the verse and the chorus, the count-in at 100 BPM, and the buttons Prev, Play, Stop and Next',
    screen:
      `<div class="hs-head"><p class="hs-m"><span data-i18n-skip>01/11</span></p><p class="hs-t">${keep('Superstition')}</p><p class="hs-m"><span data-i18n-skip>E♭m</span> · <span>Count-in · 100 BPM</span></p><p class="hs-m hs-dim">Next · ${keep('September')}</p></div>` +
      `<p class="hs-row hs-row--set"><span class="hs-m">Chord chart</span>${mark(3, 'r')}<span class="hs-m hs-live"><i class="hs-led"></i>Leading</span></p>` +
      `<ol class="hs-songs">` +
        `<li class="is-on"><span class="hs-m">Verse</span><b data-i18n-skip>E♭m · E♭m</b></li>` +
        `<li><span class="hs-m">Chorus</span><b data-i18n-skip>B♭7 · A♭7</b></li>` +
      `</ol>` +
      `<div class="hs-bar hs-bar--live"><span class="hs-btn hs-btn--dim">${ico('chevron-left')}</span><span class="hs-btn hs-btn--lime">${mark(2)}${ico('play')}<b data-i18n-skip>Play</b></span><span class="hs-btn hs-btn--dim"><i></i></span><span class="hs-btn hs-btn--ink">${mark(1, 'r')}${ico('chevron-right')}</span></div>`,
    notes: notes(
      ['The leader taps Next', 'Every phone in the band moves to the same song.'],
      ['Play counts the band in', 'The same countdown on every phone, then the song starts.'],
      ['No signal, still live', 'The leader’s phone keeps the band together over Bluetooth.'],
    ),
  },
  'stage-plot-rider': {
    from: 'gig-workspace-admin',
    alt: `Rider & stage on a phone: the stage plot with drums, bass, guitar, keys and vocals, the input list filled in desk order, and Sent to the venue ${monthDay(DEMO.riderSent)}`,
    screen:
      head('Hudson Valley Wedding', 'Rider &amp; stage') +
      `<div class="hs-plot">${mark(1)}<span class="hs-m hs-plot__k">Stage plot</span>` +
        `<i style="left:41%;top:20%" class="is-dr">Drums</i><i style="left:12%;top:46%">Bass</i><i style="left:70%;top:46%">Keys</i><i style="left:24%;top:72%">Guitar</i><i style="left:52%;top:72%" class="is-vx">Vocals</i>` +
        `<span class="hs-plot__f hs-m">AUDIENCE</span></div>` +
      `<div class="hs-card hs-inputs">${mark(2)}<p class="hs-m hs-dim">Input list · 9</p>` +
        [['1', 'Kick', 'Beta 52'], ['2', 'Snare', 'SM57'], ['3', 'OH L', 'C414'], ['4', 'OH R', 'C414']].map(([n, s, m]) => `<p class="hs-in"><span class="hs-m">${n}</span><span>${s}</span><span class="hs-m hs-dim" data-i18n-skip>${m}</span></p>`).join('') +
      `</div>` +
      `<div class="hs-sent">${mark(3)}<span class="hs-tag">Sent to the venue ${monthDay(DEMO.riderSent)}</span><span class="hs-btn">${ico('globe')}Share link</span></div>`,
    notes: notes(
      ['Draw the stage', 'Drag the band on stage with a finger: drums, bass, keys, vocals.'],
      ['The input list fills in', 'Each player brings their channels, in desk order.'],
      ['One link for the venue', 'Times, plot and lists. Never the client or a fee.'],
    ),
  },
  people: {
    from: 'people-find-deputy',
    alt: 'Find a sub on a phone: replacing Lena P. on keys for Hudson Valley Wedding, Ivo M. on BandWith with Ask in the app, and Luca T. by WhatsApp, SMS or email',
    screen:
      `<div class="hs-head">${mark(3)}<p class="hs-m hs-dim">Replacing Lena P. · Keys</p><p class="hs-t">Find a sub</p></div>` +
      `<p class="hs-sub hs-lead">Send a request for Hudson Valley Wedding · ${WHEN}. The sub answers in one tap, no app needed.</p>` +
      `<div class="hs-card hs-dep">${mark(1)}<p class="hs-dep__n"><b class="hs-m" data-i18n-skip>Ivo M.</b><span class="hs-tag">On BandWith</span></p><p class="hs-sub">Keys · usual fee $180</p>` +
        `<span class="hs-btn hs-btn--lime">${ico('bell')}Ask in the app</span></div>` +
      `<div class="hs-card hs-dep">${mark(2)}<p class="hs-dep__n"><b class="hs-m" data-i18n-skip>Luca T.</b></p><p class="hs-sub">Bass · usual fee $180</p>` +
        `<p class="hs-btns"><span class="hs-btn hs-btn--paper">${ico('message-circle')}WhatsApp</span><span class="hs-btn hs-btn--paper">SMS</span><span class="hs-btn hs-btn--paper">${ico('mail')}Email</span></p></div>`,
    notes: notes(
      ['Ask in one tap', 'In the app, or by WhatsApp, SMS or email with a reply link.'],
      ['The sub answers', 'I’m in, Not sure yet or I can’t, on a web page with no account.'],
      ['Same instrument first', 'Keys subs for a keys player, with their usual fee.'],
    ),
  },
  privacy: {
    from: 'gig-workspace-member',
    alt: 'Hudson Valley Wedding on Sara’s phone, a member: the call times, her own fee of $400 and the lineup, with no client, band fee or contract',
    screen:
      `<div class="hs-head">${mark(3, 'r')}<p class="hs-m hs-dim">Member · ${keep('Sara')}</p><p class="hs-t">Hudson Valley Wedding</p><p class="hs-m hs-dim" data-i18n-skip>Glenwood Manor · 14 Orchard Rd</p></div>` +
      `<div class="hs-times hs-times--3"><div><span class="hs-m">Load-in</span><b>3:00 PM</b></div><div><span class="hs-m">Soundcheck</span><b>4:30 PM</b></div><div><span class="hs-m">Show</span><b>8:30 PM</b></div></div>` +
      `<div class="hs-fee-card">${mark(1)}<p class="hs-m">Your fee</p><b>$400</b><span class="hs-btn hs-btn--lime hs-btn--wide">Payout details${ico('arrow-up-right')}</span></div>` +
      `<p class="hs-h">Lineup · 5/5</p>` +
      `<ul class="hs-list hs-card hs-lineup">${mark(2)}` +
        [['LM', 'Leo M.', 'Bass'], ['SA', 'Sara', 'Vocals'], ['NI', 'Nico', 'Drums']].map(([i, n, r]) => `<li>${avatar(i)}<span><b class="hs-m" data-i18n-skip>${n}</b><small>${r}</small></span><span class="hs-m hs-ok"><i class="hs-led"></i>Confirmed</span></li>`).join('') +
      `</ul>`,
    notes: notes(
      ['Your own fee', 'Each musician sees their fee and whether it’s paid. Nobody else’s.'],
      ['What you need to play', 'Times, the venue, the lineup, the setlist and the rider.'],
      ['Enforced by the server', 'The client, the band fee and the contract never reach a member’s phone.'],
    ),
  },
  devices: {
    from: 'calendar-month',
    alt: `The calendar on a phone: ${MONTH} with the Rooftop Session, a rehearsal and Hudson Valley Wedding, the buttons One week and Who’s free, and the tab bar`,
    screen:
      `<div class="hs-head hs-head--row">${mark(1)}<div><p class="hs-m hs-dim"><i class="hs-led hs-led--red"></i>Velvet Static</p><p class="hs-t">Calendar</p></div></div>` +
      `<p class="hs-h hs-h--sm" data-month>${MONTH}</p>` +
      `<div class="hs-month">${mark(2)}${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => `<span class="hs-m hs-dim">${d}</span>`).join('')}` +
        Array.from({ length: 21 }, (_, i) => {
          // Three weeks, Monday first, with the gig in the middle one.
          const day = DEMO.on(i - 12);
          const kind = day === DEMO.gig || day === DEMO.roof ? ' is-gig' : day === DEMO.rehearsal ? ' is-reh' : '';
          return `<i class="hs-m${kind}">${dayOfMonth(day)}</i>`;
        }).join('') +
      `</div>` +
      `<p class="hs-filters"><span>${ico('chevron-up')}One week</span><span>${ico('users')}Who’s free</span></p>` +
      `<p class="hs-tabbar">${mark(3)}<span>${HOME}Home</span><span class="is-on">${ico('calendar')}Calendar</span><span>${ico('message-circle')}Chat</span><span>${ico('sliders')}Band</span></p>`,
    notes: notes(
      ['One account, any screen', 'Phone, tablet or browser: the same bands, gigs and rules.'],
      ['The layout fits the screen', 'One screen on a phone, two panes on a computer, a tablet held sideways or an open dual-screen phone.'],
      ['Still there with no signal', 'Offline, the app shows what it last loaded.'],
    ),
  },
};
