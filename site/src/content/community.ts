/**
 * The community page (/community/). It is NOT open yet: every sentence says what will happen when it opens,
 * around New York first. Every section and every screen carries the "Opens next" label (owner's decision 12-11:
 * the page is published with its mockups, the labels in plain sight). The screens are design mockups
 * (public/shots/community), the moving parts are in look3d/community.ts. Facts: docs/plans/community.md §4-6.
 */

/** The label of everything on this page that is not in the app yet. */
export const NEXT = 'Opens next';
const pv = `<p class="pv">${NEXT}</p>`;

/** A window on each mockup: [top, bottom] as fractions of the screen, cut on empty rows, and the screen's own colour. */
const RG: Record<string, [number, number, string]> = {
  spot: [0.1327, 0.6507, '#d5fb46'], results: [0.1293, 0.6622, '#e5e3df'], player: [0.1293, 0.74, '#e5e3df'], ask: [0.412, 0.978, '#050505'],
  request: [0.1316, 0.7397, '#313131'], yes: [0.1293, 0.7048, '#313131'], index: [0.3707, 0.9145, '#050505'], write: [0.371, 0.8876, '#e5e3df'],
  chat: [0.0569, 0.5604, '#e5e3df'], quoted: [0.0569, 0.6748, '#e5e3df'], answer: [0.1699, 0.7709, '#e5e3df'], dates: [0.2346, 0.7583, '#313131'],
  report: [0.373, 0.8195, '#1c1c1c'], 'b-you': [0.625, 0.772, '#e5e3df'], pgset: [0.21, 0.435, '#e5e3df'], rank: [0.1293, 0.7403, '#e5e3df'],
};
const W = 804, H = 1748;
const shot = (id: string, alt: string) =>
  `<img src="/shots/community/${id}-p.webp" alt="${alt}" loading="lazy" decoding="async" width="${W}" height="${H}">`;
/** A mockup, cropped to the part that matters, with its label on it. */
function crop(id: string, alt: string) {
  const [t, b, bg] = RG[id];
  const h = (b - t) * H;
  return `<div class="c-crop" style="--ar:${(W / h).toFixed(4)};--bg:${bg}">${pv}<div><div style="aspect-ratio:${W}/${h.toFixed(0)}">` +
    `<span style="top:${((-t / (b - t)) * 100).toFixed(2)}%">${shot(id, alt)}</span></div></div></div>`;
}

const WHO: Record<string, string> = { VS: 'Velvet Static', NR: 'Nadia R.', GW: 'Grace W.' };
const who = (k: string) => `<p class="c-who"><i>${k}</i>${WHO[k]}</p>`;

type Step = [who: string, shot: string, title: string, text: string, alt: string];
export const SUB: Step[] = [
  ['VS', 'spot', 'Jonah can’t play', 'The gig will show the hole in the lineup. Your own list of deputies always comes first. This time nobody on it is free.', 'Design mockup: the gig with one player missing'],
  ['VS', 'results', 'Three are free', 'Bass players near Jersey City, free on December 19, already sorted by how many of your songs they know.', 'Design mockup: three bass players free that day'],
  ['VS', 'player', 'Hear her first', 'A video, a recording, the songs you have in common, what she usually asks and how far away she is.', 'Design mockup: a player’s page with her recordings'],
  ['VS', 'ask', 'Ask, with the fee', 'She will get the date, the town, the times and the fee. The venue and the setlist open after a yes.', 'Design mockup: the request with the fee'],
  ['NR', 'request', 'Nadia’s phone lights up', 'Everything she needs to decide is on one screen: yes, not sure yet, or no. On her phone or in a browser.', 'Design mockup: the request on the player’s phone'],
  ['NR', 'yes', 'She’s in', 'Nadia gets the address and the songs, and your lineup is five of five. After the gig you can keep her on your own list.', 'Design mockup: the player said yes'],
];
export const CLI: Step[] = [
  ['GW', 'index', 'Grace opens your page', 'From the link in your bio, by your name, or because she looked for a soul band free on May 15.', 'Design mockup: a band’s public page'],
  ['GW', 'write', 'She writes to you', 'From her browser, with nothing to install. She will sign in only when she presses Send.', 'Design mockup: the client writes to the band'],
  ['VS', 'chat', 'It lands in your chat', 'Only the band’s admins will see it. You read “Grace W.”, not her email, and the app has already checked that day.', 'Design mockup: the request in the band’s chat'],
  ['VS', 'quoted', 'You answer with a quote', 'The event is already filled in. Or say it’s not for you, and she gets a kind no with other bands that are free.', 'Design mockup: the band answers with a quote'],
  ['GW', 'answer', 'She reads it right there', 'One email tells her you answered. Nothing is booked until she accepts, and BandWith takes no commission.', 'Design mockup: the client reads the answer'],
];
const card = ([k, id, t, p, alt]: Step) =>
  `<li class="c-card ${k === 'VS' ? 'band' : 'them'}"><div class="c-wl">${who(k)}</div><div class="c-tx"><h3>${t}</h3><p>${p}</p></div>${crop(id, alt)}</li>`;

const RULES: [string, string, string][] = [
  ['A town, never an address', 'You pick a town from a list. The map lights up the area around it and distances are rounded, so nobody can work out where you live. There is no GPS.', '<div class="c-mini"><canvas id="cmini" aria-hidden="true"></canvas></div>'],
  ['Free or busy, never why', 'A gig in your BandWith calendar makes that day busy. Bands won’t see which gig, which band or where. Until you say something about your days, they read “hasn’t said yet”, never “free”.', crop('dates', 'Design mockup: a month with free and busy days')],
  ['You choose who finds you', 'A new page is off. A band turns on its link first, and then, only if it wants, the search for clients. Turn it off and it disappears at once.', crop('pgset', 'Design mockup: two switches, page on and clients can find you')],
  ['18 and over', 'We will ask for a date of birth to check, and nobody else ever sees it.', crop('b-you', 'Design mockup: date of birth, only we see it, to check you’re 18 or over')],
  ['Block and report, quietly', 'The other person isn’t told. You can stop only the messages, or leave the gig too. A person reads every report.', crop('report', 'Design mockup: what happened? Spam, rude, pretending, under 18, something else')],
  ['Nobody pays to rank higher', 'Songs in common first, then distance. There are no ads and no paid places, and an empty search says it’s empty.', crop('rank', 'Design mockup: results with the note that nobody can pay to rank higher')],
];
const NOW: [string, string, string[]][] = [
  ['In the app today', 'now', ['Your own list of deputies', 'Ask them with a link, by text or email', 'They answer from any browser', 'Quotes and contracts for your clients']],
  ['Opens around New York', '', ['Search for a player who’s free', 'Open spots for musicians', 'Clients look for a band by event']],
  ['Opens everywhere', '', ['Your band’s page and its link', 'Look up a band by name', 'Your own page as a musician']],
];

/** <main> of /community/. */
export function communityMain(): string {
  const dots = (list: Step[]) => list.map((s, i) => `<button type="button" aria-label="Step ${i + 1}: ${s[2]}"></button>`).join('');
  return `
<section class="hero fh" id="top" data-gap="62"><canvas id="gl" aria-hidden="true"></canvas><div class="ht"><p class="soon c-soon">Opens next, New York first</p>
  <h1><span class="l"><b>Find a player.</b></span> <span class="l w"><b>Get found.</b></span></h1></div>
  <div class="say"><p>Bands will find the player they’re missing. Musicians will find gigs. People planning a party will find a band. All of it free. It is not open yet: this page shows what is coming.</p><div class="cta"><a class="btn big" href="#search"><span>Try the search</span><i data-i="down"></i></a><a class="btn big g" href="/app/"><span>See the app today</span></a></div></div></section>

<section class="c-s" id="search"><div class="in"><div class="c-sh"><div>${pv}<h2 data-split>One sentence finds them</h2></div><p class="lead">Press any lime word and change it. A preview: the people, bands and dates here are examples.</p></div>
  <div class="c-tool"><div class="c-q"><div class="seg" id="cseg" role="group" aria-label="What are you looking for?"></div><p class="c-sen" id="csen" data-i18n-skip></p></div>
    <div class="c-r" id="clist" aria-live="polite"></div><div class="c-map" id="cmap"><canvas aria-hidden="true"></canvas><div class="c-lb" aria-hidden="true"></div></div></div></div>
  <div class="c-pop" id="cpop" role="dialog" aria-modal="false" aria-labelledby="cpopt" hidden><h3 id="cpopt"></h3><div></div></div></section>

<section class="c-a" id="sub"><div class="in c-hd"><div>${pv}<h2 data-split>Someone can’t make it</h2></div><p class="lead">A wedding on December 19 and no bass player. Two phones, one evening.</p></div>
  <div class="c-pin" id="apin"><div class="st"><div class="c-ph" id="pa"><div class="c-wl">${who('VS')}${pv}</div><div class="dev dmob"><div class="dv"></div></div></div>
    <div class="c-mid"><div class="c-cap" id="acap" aria-live="polite"></div><div class="c-sig" id="sig" aria-hidden="true">${'<i></i>'.repeat(9)}</div><div class="c-go" id="ago">${dots(SUB)}</div></div>
    <div class="c-ph" id="pb"><div class="c-wl">${who('NR')}${pv}</div><div class="dev dmob"><div class="dv"></div></div></div></div></div>
  <ol class="c-cards c-swp" id="acards" tabindex="0" aria-label="The story, step by step">${SUB.map(card).join('')}</ol><div class="c-prog" id="aprog" aria-hidden="true">${SUB.map(() => '<i></i>').join('')}</div></section>

<section class="c-c" id="client"><div class="c-pin" id="cpin"><div class="st"><div class="c-ch"><div>${pv}<h2>They want your band</h2></div><div class="c-cap" id="ccap" aria-live="polite"></div></div>
    <div class="c-desk" id="desk"><div class="c-win" id="wa"><div class="c-tag"><i>GW</i><b>Grace, in her browser</b>${pv}</div><div class="dev dweb"><div class="dv"><div class="db"><i></i><i></i><i></i><span>bandwith.fun/velvet-static</span></div><div class="c-scr"></div></div></div></div><div class="c-win" id="wb"><div class="c-tag">${pv}<i>VS</i><b>Velvet Static, in the app</b></div><div class="dev dweb"><div class="dv"><div class="db"><i></i><i></i><i></i><span>app.bandwith.fun</span></div><div class="c-scr"></div></div></div></div><p class="c-fly" id="fly" aria-hidden="true" data-i18n-skip></p></div>
    <div class="c-go k" id="cgo">${dots(CLI)}</div></div></div>
  <div class="in c-mh">${pv}<h2 data-split>They want your band</h2></div><ol class="c-cards c-stk" id="ccards">${CLI.map(card).join('')}</ol></section>

<section class="c-y" id="yours"><div class="in">${pv}<h2 data-split>Your page in four answers</h2><p class="lead">You won’t have to answer an ad to be found. Try it: nothing here is saved, and no page is made.</p>
  <div class="c-yy"><form id="yf" autocomplete="off"><label class="c-f"><span>Your name</span><input id="yn" type="text" value="Omar Reyes" maxlength="28" autocomplete="off" spellcheck="false"><small id="yns"></small></label>
    <fieldset class="c-f"><legend>You play</legend><div class="c-ins" id="yi"></div></fieldset>
    <fieldset class="c-f"><legend>Your town</legend><div class="c-chips" id="yt"></div></fieldset>
    <label class="c-f"><span>Born in</span><select id="yb"></select><small id="ybs">Only we see it, to check you’re 18 or over.</small></label><div class="c-bar" id="ybar" aria-hidden="true"></div></form>
   <div class="c-page" id="yp"><div class="c-pt"><p class="soon" id="yst">Only you see it</p><div class="c-mk" id="ymk" aria-hidden="true"></div></div><p class="c-nm" id="ynm" aria-live="polite" data-i18n-skip></p><dl><div><dt>Plays</dt><dd id="yd1"></dd></div><div><dt>Near</dt><dd id="yd2"></dd></div><div><dt>Days</dt><dd>Add them, so bands know</dd></div></dl>
     <button class="c-show" id="ysw" type="button" aria-pressed="false"><b>Show me to bands</b><i class="c-tg"></i></button><div class="c-seen" id="yse" aria-live="polite"></div></div></div></div></section>

<section class="c-p" id="rules"><div class="in">${pv}<h2 data-split>You decide what shows</h2><p class="lead">The same page, seen by three people. Press one.</p>
  <div class="seg" id="vseg" role="group" aria-label="Who is looking"></div><div class="c-view" id="vw"></div><p class="c-vn" id="vn" aria-live="polite"></p>
  <div class="c-rules" id="rl">${RULES.map((r, i) => `<div class="c-rule"><h3><button type="button" aria-expanded="false" aria-controls="r${i}"><span>${r[0]}</span><i></i></button></h3><div class="c-rb" id="r${i}" role="region" aria-label="${r[0]}"><div><div class="c-ri"><p>${r[1]}</p>${r[2]}</div></div></div></div>`).join('')}</div></div></section>

<section class="c-o" id="opens"><div class="in">${pv}<h2 class="c-wh">Where are you?</h2><div class="c-oo"><div class="c-ct" id="ct" role="group" aria-label="Where are you?"></div><div class="c-an" id="an" aria-live="polite"></div></div>
  <div class="c-now">${NOW.map((n) => `<section class="${n[1]}"><h3>${n[0]}</h3><ul>${n[2].map((x) => `<li>${x}</li>`).join('')}</ul></section>`).join('')}</div></div></section>

<section class="c-e" id="start"><div class="in"><div>${pv}<h2 data-split>Be ready when it opens</h2></div><div><p class="lead">Put your songs, your calendar and your lineup in BandWith now. Your page will fill itself from there.</p><div class="cta"><a class="btn big k" href="/pricing/"><span>See the plans</span></a><a class="btn big c-ol" href="/app/"><span>See the app</span></a></div></div></div></section>`;
}
