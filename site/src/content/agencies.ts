/**
 * Agencies (/agencies/): the agency mode as a DESIGN PREVIEW. Nothing here is built yet: every section and
 * every screen carries the "Design preview" label (owner's decision 12-11: published with the mockups, the
 * labels in plain sight). Screens come from the agency mockups (public/shots/agencies), the moving parts are
 * in look3d/agencies.ts.
 */

/** The label of everything on this page: a design, not a product yet. */
export const PREVIEW = 'Design preview';
const pv = `<p class="pv">${PREVIEW}</p>`;

/** The mockups' sizes: a phone's height and where its long page may stop; a module's width and height. */
const META: Record<string, { h: number; stops?: number[]; w?: number }> = {
  bandchat: { h: 1809, stops: [0, 121] }, couple: { h: 1688, stops: [0] }, link: { h: 3884, stops: [0, 560, 1274, 2196] },
  linkpack: { h: 1906, stops: [0, 218] }, offer: { h: 3879, stops: [0, 1058, 2191] }, offline: { h: 1849, stops: [0, 161] },
  online: { h: 1923, stops: [0, 235] }, payout: { h: 3073, stops: [0, 1006, 1385] }, proposal: { h: 3488, stops: [0, 1150, 1800] },
  quick: { h: 1688, stops: [0] }, setlist: { h: 1688, stops: [0] }, todo: { h: 1691, stops: [0] },
  'agents1@mod': { w: 840, h: 566 }, 'client@mod': { w: 800, h: 736 }, 'need@mod': { w: 880, h: 984 }, 'owner@mod': { w: 840, h: 602 },
  'rider2@mod': { w: 880, h: 728 }, 'rider@mod': { w: 920, h: 752 }, 'thread@mod': { w: 880, h: 1140 },
};
const web = (n: string, alt: string) => `<img src="/shots/agencies/${n}@web.webp" alt="${alt}" loading="lazy" decoding="async" width="1800" height="1125">`;
const mob = (n: string, alt: string) => {
  const m = META[n];
  const stops = m.stops ?? [0];
  return `<img src="/shots/agencies/${n}@phone.webp" alt="${alt}" loading="lazy" decoding="async" width="780" height="${m.h}"` +
    `${stops.length > 1 ? ` data-stops="${stops.map((s) => ((s / m.h) * 100).toFixed(3)).join()}"` : ''}>`;
};
/** A phone with a mockup in it, under its label. */
const phone = (n: string, alt: string, id = '') =>
  `<div class="pv-w">${pv}<div class="dev dmob"${id ? ` id="${id}"` : ''} style="--top:#f7f6f4"><div class="dv">${mob(n, alt)}</div></div></div>`;

/* one deal, six stages: what the board shows, what BandWith would do */
type Stage = [name: string, deals: string, sum: string, value: string, note: string, act: string, state: string, title: string, text: string, others: [string, string, string][]];
const STAGES: Stage[] = [
  ['Requests', '3', '$40,000', '$13–15k', 'client budget', 'No act yet', 'From the website form', 'The request becomes a deal.', 'Date, place, budget and wishes come in from your form. Nobody retypes them.', [['Kim bat mitzvah', 'Mar 21', '$8k'], ['Ashford School gala', 'Apr 24', '$12k']]],
  ['Offers out', '4', '$34,600', '$13,500', 'you keep $4,500', 'The Brightwater Band', 'Seen 2 h ago', 'The offer lands on the leader’s phone.', 'Fee, place, times, dress, who is free. They accept, counter or decline.', [['Marino retirement', 'Feb 19', '$5,200'], ['Hoboken Arts Gala', 'May 1', '$11,000']]],
  ['On hold', '5', '$50,100', '$13,500', 'you keep $4,500', 'The Brightwater Band', 'First hold, ends Thursday', 'The date is yours until Thursday.', 'You see every hold that is about to run out, with the reminder one tap away.', [['Pierce Foundation gala', 'Dec 19', '$4,600'], ['Ferris holiday party', 'Jan 16', '$12,000']]],
  ['Contracts out', '2', '$18,400', '$13,500', 'you keep $4,500', 'The Brightwater Band', 'Client signed, act to sign', 'Two contracts leave together.', 'One for the client, one for the act. Each side reads only its own numbers.', [['O’Neill anniversary', 'Apr 10', '$2,400'], ['Atlas summer party', 'Jun 24', '$16,000']]],
  ['Confirmed', '11', '$110,900', '$13,500', 'you keep $4,500', 'The Brightwater Band', 'Deposit received', 'It is a gig in the band’s calendar.', 'Load-in, schedule and dress arrive in their app. You see lineup ready, setlist ready.', [['Corbin & Lowe party', 'Dec 5', '$9,800'], ['Lumen Health party', 'Dec 12', '$16,000']]],
  ['Done', '11', '$59,600', '$13,500', 'you kept $4,500', 'The Brightwater Band', 'Act paid Dec 12', 'Paid in, paid out, closed.', 'The act gets its statement. The client gets a thank-you and a review request.', [['Sterling Partners party', 'Nov 21', '$15,500'], ['Gallo–Reyes wedding', 'Nov 14', '$14,000']]],
];
const esc = (s: string) => s.replace(/&/g, '&amp;');
const card = (s: Stage) =>
  `<div class="ag-dt"><span>DEC</span><b>5</b></div><div class="ag-dn"><b>Hartley–Nguyen wedding</b><span class="ag-da">${s[5]}</span></div>` +
  `<div class="ag-dv"><b>${s[3]}</b><span>${s[4]}</span></div><p class="ag-ds">${s[6]}</p>`;

const DESK: [string, string, string][] = [
  ['dash', 'Dashboard', 'What needs you today, and every open deal behind it.'],
  ['deals', 'Deals', 'From request to paid, by stage. The next step is on the card.'],
  ['avails', 'Avails', 'Who is free, how far they are, what you would keep.'],
  ['clients', 'Clients', 'Planners, venues, companies, couples. Who sends you the good ones.'],
  ['pack', 'Band pack', 'One list for the acts: contract, lineup, first dance, van plates.'],
  ['chat', 'Messages', 'One thread per deal. The band’s own chat stays theirs.'],
  ['money', 'Money', 'What clients owe you, what you owe the acts, in one look.'],
  ['settle', 'One gig’s money', 'Where each dollar goes, and which side sees what.'],
  ['agents', 'Agents', 'Who earned what. Every agent sees only their own line.'],
  ['tonight', 'Tonight', 'Every gig on stage right now.'],
];
const MODS: [string, string, string][] = [
  ['need', 'Needs you today', 'The five calls to make, with the button next to each.'], ['client', 'Clients', 'Who sends you work, and what they like.'],
  ['thread', 'Messages', 'One thread per deal, files and prices inside.'], ['rider', 'Venue rider', 'Saved on the venue. Reused for the next gig there.'], ['rider2', 'Stage plot', 'The band’s own plot, always the last version.'],
  ['owner', 'Your account', 'Money held for the acts, kept apart from yours.'], ['agents1', 'Agents', 'Offers won, money kept, best act.'],
];

type Act = [name: string, size: string, price: string, text: string, plays: number, note: string, video: string, short: string];
const ACTS: Act[] = [
  ['Velvet Room Jazz', '5 piece', '$11,500', 'Jazz at dinner. Motown and disco after nine.', 10, '10 of 10 in their repertoire', 'Live in Manhattan, 2 min', 'Velvet Room'],
  ['Gold Coast Revue', '7 piece', '$12,000', 'The biggest dance floor of the three. A trio for dinner.', 8, '8 of 10, they can learn two', 'Wedding medley, 3 min', 'Gold Coast'],
  ['Sunday Standards', '4 piece + DJ', '$9,800', 'Acoustic at dinner, then a DJ who reads the room.', 10, '10 of 10 with the DJ', 'Acoustic set, 2 min', 'the Standards'],
];
const SONGS: [string, string][] = [['September', 'Earth, Wind & Fire'], ['Signed, Sealed, Delivered', 'Stevie Wonder'], ['Juice', 'Lizzo'], ['Mr. Brightside', 'The Killers'], ['Dancing in the Moonlight', 'King Harvest']];
const SIZES = ['1–5', '6–15', '16–40', '41+'];
const ROW: [string, string, string, number][] = [
  ['offer', 'The offer', 'Fee, place, who is free. Accept, counter or decline.', 0], ['bandchat', 'Your thread', 'One place to talk about the gig with the leader.', 0],
  ['todo', 'The to-do', 'Your tasks next to the band’s own.', 0], ['setlist', 'The setlist', 'The couple’s songs, already placed.', 0],
  ['payout', 'The payout', 'What came in, split between the players.', 0], ['link', 'An offer by link', 'No account, no password. They answer on the page.', 1],
  ['linkpack', 'The gig by link', 'To-do, rider and stage plot for that one date.', 1], ['couple', 'The couple’s page', 'First dance, must play, please don’t.', 1],
];

/** <main> of /agencies/. */
export function agenciesMain(): string {
  return `
<section class="hero fh" id="top" data-gap="62"><canvas id="gl" aria-hidden="true"></canvas><div class="ht"><p class="soon c-soon">Design preview, not in the app yet</p>
  <h1><span class="l"><b>Every act.</b></span> <span class="l w"><b>One board.</b></span></h1></div>
  <div class="say"><p>For agencies that book many bands. Ask who is free, send the offer, follow the night, pay the act. You are looking at a design preview: none of it is in the app yet.</p><div class="cta"><a class="btn big" href="#talk"><span>Talk to us</span><i data-i="down"></i></a><a class="btn big g" href="#avails"><span>See the preview</span></a></div></div></section>

<section class="ag-start" id="start"><div class="in">${pv}<h2>How many acts do you book?</h2><div class="ag-sb" role="group" aria-label="How many acts do you book?">${SIZES.map((n) => `<button type="button" data-acts="${n}"><b>${n}</b><i data-i="down"></i></button>`).join('')}</div><p>Tap your size. It goes straight into the form below, and we shape the preview around agencies like yours.</p></div></section>

<section class="ag-av ag-bone ag-r" id="avails"><div class="in"><div class="ag-hd"><div>${pv}<h2 data-split>Who’s free <br>that Saturday?</h2></div><p class="lead">Ask every act at once. Bands on BandWith would answer from their own calendars. The others get one link and one tap.</p></div>
  <div class="ag-avg"><div class="ag-board"><div class="ag-bt"><div class="seg" role="group" aria-label="Date">${['Jun 12', 'Jun 19', 'Jun 26'].map((d, i) => `<button type="button" aria-pressed="${i === 1}">${d}</button>`).join('')}</div>${pv}</div><ul id="avl"></ul></div>
    <div class="ag-side"><div class="ag-cnt"><b id="avn">3</b><span>free</span></div><p id="avp"></p><button type="button" class="btn big ag-hold" id="avh"><span>Send the hold</span><i data-i="right"></i></button></div></div></div></section>

<section class="ag-deal" id="deals"><div class="ag-dst"><div class="ag-hd in"><div>${pv}<h2 data-split>One deal, start to paid.</h2></div><p class="lead ag-dtx" id="dtx"><b>${STAGES[0][7]}</b> <span>${STAGES[0][8]}</span></p></div>
  <div class="ag-win"><div class="ag-track" id="track">${STAGES.map((s, i) => `<article class="ag-lane"><header><h3>${s[0]}</h3><p><span>${s[1]} deals</span><span>${s[2]}</span></p></header><div class="ag-slot"><div class="ag-card${i === 5 ? ' dn' : ''}">${card(s)}</div></div><div class="ag-lt"><b>${s[7]}</b><p>${s[8]}</p></div>${s[9].map((o) => `<div class="ag-o"><b>${esc(o[0])}</b><span>${o[1]}</span><span>${o[2]}</span></div>`).join('')}</article>`).join('')}</div><div class="ag-card ag-fly" id="fly" aria-hidden="true">${card(STAGES[0])}</div></div>
  <div class="ag-prog" aria-hidden="true">${STAGES.map(() => '<i></i>').join('')}</div></div></section>

<section class="ag-desk ag-bone ag-r" id="desk"><div class="in"><div class="ag-hd"><div>${pv}<h2 data-split>The whole office, <br>on one login.</h2></div><p class="lead" id="dkl" aria-live="polite">${DESK[0][2]}</p></div>
  <div class="ag-tabs" role="group" aria-label="Screens">${DESK.map((d, i) => `<button type="button" data-n="${d[0]}" data-t="${d[2]}" aria-pressed="${!i}">${d[1]}</button>`).join('')}</div></div>
  <div class="ag-dkw"><div class="pv-w">${pv}<div class="dev dweb" id="dkd" style="--top:#e5e3e0"><div class="dv"><div class="db"><i></i><i></i><i></i><span>app.bandwith.fun</span></div><div class="ag-scr">${web('dash', 'Design preview: the agency dashboard with the pipeline of open deals')}</div></div></div></div></div>
  <div class="ag-mods">${MODS.map((m) => `<figure><figcaption>${pv}<b>${m[1]}</b><span>${m[2]}</span></figcaption><img src="/shots/agencies/${m[0]}@mod.webp" alt="Design preview: ${m[1]}" loading="lazy" decoding="async" width="${META[m[0] + '@mod'].w}" height="${META[m[0] + '@mod'].h}"></figure>`).join('')}</div></section>

<section class="ag-prop ag-r" id="proposal"><div class="in"><div class="ag-hd"><div>${pv}<h2 data-split>Three acts. <br>The client picks.</h2></div><p class="lead">Send one page instead of five emails. Videos, prices and their must-play songs side by side. Be the client: pick one.</p></div>
  <div class="ag-pg"><div class="ag-pp">${phone('proposal', 'Design preview: the proposal page as the client sees it on a phone')}</div>
  <div class="ag-acts" id="acts">${ACTS.map((a, i) => `<article class="ag-act${i ? '' : ' on'}"><button type="button" class="ag-ab" aria-expanded="${!i}"><span class="ag-vid"><i data-i="play"></i><small>${a[6]}</small></span><span class="ag-an"><b>${a[0]}</b><small>${a[1]}</small></span><span class="ag-ap">${a[2]}</span></button><div class="ag-ax"><div><p>${a[3]}</p><div class="ag-mp"><span>Their ten must-play songs</span><div>${Array.from({ length: 10 }, (_, k) => `<i${k < a[4] ? ' class="y"' : ''}></i>`).join('')}</div><span>${a[5]}</span></div><button type="button" class="btn big ag-pick" data-n="${a[7]}"><span>Hold April 24</span><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5 10 17.5 19.5 7"/></svg></button></div></div></article>`).join('')}</div></div></div></section>

<section class="ag-mus" id="music"><div class="in">${pv}<h2 data-split>Their songs land in the set.</h2><p class="lead">The couple picks on a page with your name on it. The band finds the songs already in the setlist.</p>
  <div class="ag-mg"><div class="ag-ask"><h3>Emma and Ben, must play</h3><ul id="want">${SONGS.map((s, i) => `<li><button type="button" data-k="${i}" aria-pressed="false"><span><b>${s[0]}</b><small>${esc(s[1])}</small></span><i data-i="right"></i></button></li>`).join('')}</ul><button type="button" class="ag-no" id="nope" aria-pressed="false"><span class="sw"></span><span>Please don’t play the <b>Chicken Dance</b></span></button></div>
  <div class="ag-set"><header><div><b>Hartley–Nguyen, Set 2</b><span>The Brightwater Band, 9:00 PM</span></div><em id="setn">1 song</em></header><ol id="set"><li class="own"><span><b>Uptown Funk</b><small>Bruno Mars</small></span><em>Eb</em></li></ol><p id="setx"><i data-i="x"></i><span>Chicken Dance is blocked for this gig</span></p></div></div></div></section>

<section class="ag-mon ag-bone ag-r" id="money"><div class="in"><div class="ag-hd"><div>${pv}<h2 data-split>Who collects? <br>You choose.</h2></div><p class="lead">A $13,500 wedding. Nine thousand for the band, the rest is yours. The road there changes with each deal.</p></div>
  <div class="seg ag-who" role="group" aria-label="Who collects">${['You collect', 'The act collects', 'Split it'].map((t, i) => `<button type="button" aria-pressed="${!i}">${t}</button>`).join('')}</div>
  <div class="ag-tanks" id="tanks">${[['The couple', 'tc'], ['Your agency', 'ta'], ['The band', 'tb']].map((t) => `<div class="ag-tank ${t[1]}"><div class="ag-tb"><i></i><b>$0</b></div><h3>${t[0]}</h3></div>`).join('')}<span class="ag-chip" id="chip" aria-hidden="true"></span></div>
  <ol class="ag-steps" id="steps" aria-live="polite"><li></li><li></li><li></li></ol><p class="ag-mn">BandWith would keep the record and send the reminders. It never holds the money.</p></div></section>

<section class="ag-ton" id="tonight"><div class="ag-tst"><div class="in">${pv}<div class="ag-th"><h2 data-split>Saturday, live.</h2><p class="ag-clk" id="clk"><b>8:47</b><span>PM</span></p></div>
  <div class="ag-gigs">${[['Hartley–Nguyen wedding', 'The Brightwater Band, Garden City'], ['Corbin &amp; Lowe holiday party', 'Velvet Room Jazz, Hudson Yards']].map((g, i) => `<article class="ag-gig" data-g="${i}"><div class="ag-gh"><div><h3>${g[0]}</h3><p>${g[1]}</p></div><b class="ag-now"></b></div><div class="ag-line"><i class="ag-fill"></i></div></article>`).join('')}</div>
  <div class="ag-tf"><p class="ag-log" id="log" aria-live="off"></p><label class="ag-rng"><span class="vh">Time of the evening</span><input type="range" id="rng" min="960" max="1440" step="1" value="1247"></label><div class="ag-hrs" aria-hidden="true"><span>4 PM</span><span>6</span><span>8</span><span>10</span><span>Midnight</span></div></div></div></div></section>

<section class="ag-bands ag-bone ag-r" id="bands"><div class="in">${pv}<h2 data-split>The band decides what you see.</h2><p class="lead">That is why they would say yes to linking up. Every switch belongs to them. Try it as the band.</p>
  <div class="ag-bg"><div class="ag-ctl"><h3>The Brightwater Band shares</h3><div class="seg" role="group" aria-label="Availability">${['Nothing', 'Free or busy', 'Your holds too'].map((t, i) => `<button type="button" aria-pressed="${i === 1}">${t}</button>`).join('')}</div>${([['Repertoire check', 'Only the titles you ask about', 1], ['Ready for the gig', 'Lineup full, setlist ready', 1], ['Stage plot', 'Read only, for your gigs', 0], ['Live on the night', 'Arrived, set and song number', 0]] as [string, string, number][]).map((s, i) => `<button type="button" class="ag-sw" data-s="${i}" aria-pressed="${!!s[2]}"><span><b>${s[0]}</b><small>${s[1]}</small></span><span class="sw"></span></button>`).join('')}</div>
  <div class="ag-see"><h3>Your agency sees</h3><ul id="see"></ul><p>Never shared: players’ names and fees, their chats, their other gigs and clients.</p></div></div></div>
  <div class="in ag-rh"><h3>What lands on their side</h3><div class="seg" id="rside" role="group" aria-label="Kind of act"><button type="button" aria-pressed="true">On BandWith</button><button type="button" aria-pressed="false">Just a link</button></div></div>
  <div class="ag-row" id="row" tabindex="0" aria-label="Screens the acts and clients would see">${ROW.map((p) => `<figure data-k="${p[3]}"${p[3] ? ' hidden' : ''}>${phone(p[0], `Design preview: ${p[1].toLowerCase()}`)}<figcaption><b>${p[1]}</b><span>${p[2]}</span></figcaption></figure>`).join('')}</div></section>

<section class="ag-poc" id="pocket"><div class="in ag-pk"><div class="ag-pt">${pv}<h2 data-split>Book from the parking lot.</h2><p class="lead">Ask for avails in three taps at a wedding fair. Take notes in a ballroom with no signal. They leave when the bars come back.</p>
  <button type="button" class="ag-sig" id="sig" aria-pressed="false"><span class="sw"></span><span><b>No signal</b><small>Tap to walk back to the car</small></span></button></div>
  <div class="ag-pd"><div class="ag-d1">${phone('quick', 'Design preview: quick avails on the phone, nine acts asked and six answers in 38 seconds')}</div><div class="ag-d2">${phone('offline', 'Design preview: walkthrough notes saved on the phone without signal', 'offd')}</div></div></div></section>

<section class="ag-talk ag-r" id="talk"><div class="in"><div id="tform">${pv}<h2 data-split>Tell us how you book.</h2><p class="lead">We are designing agency mode with the people who would use it. Say hello and help shape it.</p>
  <form id="form" novalidate><div class="ag-f"><label for="f-name">Your name</label><input id="f-name" name="name" type="text" autocomplete="name" required><p class="ag-er" id="e-name"></p></div>
  <div class="ag-f"><label for="f-agency">Agency</label><input id="f-agency" name="agency" type="text" autocomplete="organization" required><p class="ag-er" id="e-agency"></p></div>
  <div class="ag-f w"><label for="f-email">Work email</label><input id="f-email" name="email" type="email" inputmode="email" autocomplete="email" required><p class="ag-er" id="e-email"></p></div>
  <fieldset class="ag-f w" id="f-acts"><legend>How many acts?</legend><div class="ag-ch big">${SIZES.map((n) => `<label><input type="radio" name="acts" value="${n}"><span>${n}</span></label>`).join('')}</div><p class="ag-er" id="e-acts"></p></fieldset>
  <fieldset class="ag-f w"><legend>What kind of events? <small>Tap all that fit</small></legend><div class="ag-ch">${['Weddings', 'Corporate', 'Private parties', 'Galas', 'Clubs and bars', 'Festivals', 'Something else'].map((n, i) => `<label><input type="checkbox" name="events" value="${i}"><span>${n}</span></label>`).join('')}</div></fieldset>
  <div class="ag-f w"><label for="f-msg">What eats your week? <small>Optional</small></label><textarea id="f-msg" name="message" rows="4"></textarea></div>
  <button class="ag-go" type="submit"><span>Talk to us</span><i data-i="right"></i></button><p class="ag-pv">Preview: nothing you type here is sent from this page. The next step lets you send it from your own email.</p></form></div>
  <div class="ag-ty" id="thanks" hidden tabindex="-1"><h2 id="tyh">Thank you.</h2><p class="lead" id="tyt"></p><dl id="tyd"></dl><div class="ag-tyb"><a class="btn big k" id="mailit" href="mailto:ciao@bandwith.fun?subject=BandWith%20for%20agencies"><span>Send it by email</span><i data-i="right"></i></a><button type="button" class="btn big ag-ol" id="again"><span>Change something</span></button></div><p class="ag-pv">Nothing was sent yet. The button opens your email app with these answers, addressed to ciao@bandwith.fun.</p></div></div></section>
<a class="ag-float" id="float" href="#talk"><span>Talk to us</span><i data-i="down"></i></a>`;
}
