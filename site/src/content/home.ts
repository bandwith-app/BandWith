/**
 * Home (owner, 2026-12-11: "A, with B's app", v4 approved): the HTML of every
 * section, written into the page at build time (<!--@home-…--> in index.html,
 * content/render.ts), so search engines, AI assistants and readers without
 * JavaScript get every word. The scripts (look3d/main.ts, home-more.ts) only
 * animate what is there and change the few lines that react to a button; on
 * /it/ and /es/ those go through the same dictionaries (i18n/runtime.ts).
 * The words themselves: content/homeData.ts.
 */
import { CHANNELS, MENU, channelUrl } from './features';
import { DEFINITION, HOME_ANSWERS } from './answers';
import { PAGES } from './pages';
import { answerHtml, byIos } from './store';
import {
  AGENCY_DAY, ASK, BANDS, PADS, PAD_SHOT, PAGE_FEEDS, PAGE_MSG, PAGE_SONGS, PLANS_HOME, ROLE, SAT, SIX, SRC, SRC_ON, ST, WORDS,
  allAbout, freeOn, patchRows, planUnit, type Ask, type Tool,
} from './homeData';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** An icon (look3d/app-ui.ts swaps it in: decoration, aria-hidden). */
const i = (n: string) => `<i data-i="${n}"></i>`;

export const heroPick = () => WORDS.map((w, k) => `<button type="button" aria-pressed="${k === 0}">${esc(w[0])}</button>`).join('');

export const sixThread = () => SIX.map(([, who, q, a]) =>
  `<li><div class="q"><span class="av" aria-hidden="true">${esc(who[0])}</span><p><small><span>${esc(who)}</span> <span class="role">${esc(ROLE[who])}</span></small> <span>${esc(q)}</span></p></div><div class="a"><small class="ab">In BandWith</small><p>${esc(a)}</p></div></li>`,
).join('');
export const sixWhen = () => SIX.map(([w]) => `<li>${esc(w)}</li>`).join('');

/** The eleven tools, with their line and lead (the pads' panel). */
export const TOOLS: Tool[] = MENU.flatMap((g) => g.slugs).map((s) => {
  const c = CHANNELS.find((x) => x.slug === s)!;
  return { s, n: c.name, l: c.line, d: PAGES[s]?.hero.lead ?? c.line };
});

export function padsKit() {
  const [s0, n0] = PADS[0];
  const first = TOOLS.find((t) => t.s === s0)!;
  const pads = PADS.map(([s, n, ic], k) => `<button type="button" data-s="${s}" aria-pressed="${k === 0}">${i(ic)}<b>${esc(n)}</b></button>`).join('');
  return `<div class="pbox" id="pbox" aria-hidden="true"></div><div class="pads" id="pads" role="group" aria-label="The app">${pads}</div>` +
    `<div class="kd"><h3 id="kh">${esc(first.l)}</h3><p id="kp">${esc(first.d)}</p><a class="btn k" id="ka" href="${channelUrl(CHANNELS.find((c) => c.slug === s0)!)}"><span>${esc(allAbout(n0))}</span>${i('up')}</a><a class="kall" href="/app/">All 11 tools ${i('right')}</a></div>` +
    `<div class="ks"><div class="seg" id="kseg" role="group" aria-label="Screen size"><button type="button" aria-pressed="true">Phone</button><button type="button" aria-pressed="false">Tablet</button><button type="button" aria-pressed="false">Computer</button></div>` +
    `<div class="kv" id="kv" data-size="0"><div class="dev dmob" style="--top:#313131"><div class="dv"><div class="kw"><div class="sw1"><img src="/shots/${PAD_SHOT[s0]}@phone.webp" alt="${esc(first.n)} in the app" width="780" height="1688" loading="lazy" decoding="async"></div></div></div></div></div></div>`;
}

export function patchRig() {
  const src = SRC.map((s, k) => `<button type="button" aria-pressed="${!!SRC_ON[k]}"><span>${esc(s[0])}<small>${esc(s[1])}</small></span><i class="sw"></i><i class="jack"></i></button>`).join('');
  const dst = patchRows(SRC_ON).map((r) => `<li><i class="jack"></i><span>${esc(r[0])}</span><div class="sl"><b>${esc(r[1])}</b></div></li>`).join('');
  return `<svg id="cab" aria-hidden="true"></svg><div class="src" role="group" aria-label="In your app"><p class="col">You change</p>${src}</div><div class="dcol"><p class="col">Who finds out</p><ul class="dst" aria-live="polite">${dst}</ul></div>`;
}

export const pageFeeds = () => PAGE_FEEDS.map((x) => `<li>${esc(x)}</li>`).join('');
export function pageSite() {
  const five = [['bass', 'Leo'], ['mic', 'Sara'], ['drum', 'Nico'], ['gtr', 'Tom'], ['keys', 'Lena']];
  return `<div class="win"><div class="bar">bandwith.fun/velvet-static</div><div class="roll"><div class="bh"><p class="bn"><span class="l"><b>Velvet</b></span><span class="l"><b>Static</b></span></p><div class="bl"><p>Soul, Motown and pop for weddings and parties.</p></div><div class="free"><i><small>May</small>29</i><span>Free that day</span></div></div>` +
    `<div class="bs"><h5>Songs they play</h5><ul>${PAGE_SONGS.map((s) => `<li${s === 'Valerie' ? ' class="hit"' : ''}>${esc(s)}${i('heart')}</li>`).join('')}</ul></div>` +
    `<div class="bm"><h5>Five on stage</h5><div class="five">${five.map(([ic, n]) => `<span>${i(ic)}${esc(n)}</span>`).join('')}</div></div>` +
    `<div class="bw"><h5>Write to the band</h5><p class="msg">${esc(PAGE_MSG)}</p></div></div></div>` +
    `<div class="toast">${i('chat')}<b>Velvet Static chat</b><span>New request for May 29. Free, all five.</span></div>`;
}

export const askSentence = (a: Ask) => a[1].map((t, k) => (k % 2 ? `<em><b>${esc(t)}</b></em>` : esc(t))).join('');
export const askPins = (a: Ask) => a[2].map((p) => `<span>${esc(p[0])}<small>${esc(p[1])}</small></span>`).join('');
export const subTabs = () => ASK.map((a, k) => `<button type="button" aria-pressed="${k === 0}">${esc(a[0])}</button>`).join('');

/** The agency grid, dates in order (on a phone the script moves the far ones out). */
export function agencyGrid() {
  const head = SAT.map((s, d) => `<button type="button" data-d="${d}" aria-pressed="${d === AGENCY_DAY}" aria-label="Sat, ${s}">${s.split(' ')[0]}<small>${s.split(' ')[1]}</small></button>`).join('');
  const rows = BANDS.map((b, r) => `<span class="n">${esc(b)}</span>` + SAT.map((_, d) => `<i data-d="${d}" data-r="${r}" class="${ST[r][d]}${d === AGENCY_DAY ? ' on' : ''}"></i>`).join('')).join('');
  return `<span></span>${head}${rows}`;
}
export const agencyQuestion = () => esc(freeOn(AGENCY_DAY));
/** What the grid shows, in words. */
export const agencySummary = () => `<ul class="vh">${SAT.map((_, d) => `<li>${esc(freeOn(d))}</li>`).join('')}</ul>`;

export const homePlans = () => PLANS_HOME.map((p, k) =>
  `<article class="plan ${p[1]}"><h3>${esc(p[0])}</h3><p class="pr">${esc(p[2])}</p><p class="u">${esc(planUnit(k, false))}</p><p>${esc(p[5])}</p></article>`,
).join('');

/** Footer: the eleven tools under their groups. */
export const footTools = () => MENU.map((g) => `<section><h2>${esc(g.name)}</h2>${g.slugs.map((s) => {
  const c = CHANNELS.find((x) => x.slug === s)!;
  return `<a href="${channelUrl(c)}">${esc(c.name)}</a>`;
}).join('')}</section>`).join('');

/**
 * The app itself, in pictures taken from it (public/shots/app, one per language; Spanish shows the English ones).
 * They are the store's own pictures without their words: a new set of those is a new set here.
 */
const shot20 = (name: string, alt: string) => `<img src="/shots/app/${name}.en.webp" alt="${esc(alt)}" width="780" height="1696" loading="lazy" decoding="async">`;

/** Right under the title: the app as it opens on the day of a gig. */
export const homePeek = () => `<section class="peek" id="peek"><div class="in"><div class="s20">${shot20('home', 'The app’s Home on the day of a gig: load-in at 5:00 PM, soundcheck and show times, the address, who is coming, and what waits for you')}</div>` +
  `<div class="pkt"><h2 data-split>Open it on gig day.</h2><p class="lead">When you load in, where to go, who’s coming, what’s still missing. And under it, what waits for you.</p></div></div></section>`;

type Story = { shot: string; alt: string; title: string; line: string; href: string; fine?: [soon: string, live: string] };
/** New in 2.0: the same gig from the yes to the last payment, each step with its screen and the page that explains it. */
const STORIES: Story[] = [
  { shot: 'quote', title: 'The client says yes from a link.', line: 'No account, no app to install. Your list says whose turn it is: yours or the client’s.', href: '/features/quotes-contracts/',
    alt: 'An accepted quote in the app: $3,200, deposit received, gig confirmed' },
  { shot: 'gig', title: 'The whole gig on one page.', line: 'Times, setlist, lineup, what you bring. Its admin sees the money too, and the one next step.', href: '/features/calendar-gigs/',
    alt: 'A gig in the app: the date, the venue, load-in, soundcheck and show times, 18 songs in three sets, five of five going' },
  { shot: 'song', title: 'Your key. Your version.', line: 'Copy a song into My songs and change the key, the words or the chords. Only you see it.', href: '/features/songs/',
    alt: 'A song in the app with its chords, in My key: A, two semitones up' },
  { shot: 'live', title: 'Every screen on the same line.', line: 'One phone leads, everybody’s follows.', href: '/features/stage/',
    alt: 'Live in the app: the line being sung is lit, the next song is named at the top',
    fine: ['In the Android app, allow it once and Do Not Disturb turns on with Live. Alarms still ring and, on Android 10 to 14, so do the apps you let through.',
      // Once the Apple app is in the App Store: it is the one that shows the steps on Apple devices.
      'Set your phone up once and it goes quiet in Live. The app shows you how. Alarms still ring and, on Android 10 to 14, so do the apps you let through.'] },
  { shot: 'money', title: 'See who’s been paid.', line: 'Mark each player’s pay as sent, and they tap Received. Each one sees only their own.', href: '/features/money/',
    alt: 'The money of a gig in the app: the client has paid, and three of five players have received their pay' },
];
export const homeNew = () => `<section class="newin" id="new" aria-labelledby="new-h"><div class="in"><p class="endk">New in 2.0</p><h2 id="new-h" data-split>One gig, start to finish.</h2>` +
  `<ol class="st20">${STORIES.map((s) => `<li class="st-${s.shot}"><a href="${s.href}"><div class="stx"><b>${esc(s.title)}</b><span>${esc(s.line)}</span>${i('right')}</div><div class="stp"><div class="s20">${shot20(s.shot, s.alt)}</div></div></a>${s.fine ? `<div class="stf">${byIos(...s.fine)}</div>` : ''}</li>`).join('')}</ol>` +
  `<p class="also">Also new: <a href="/sheet-music-app/">Sheet music on the song</a> <a href="/guides/transpose-a-song/">A key for Saturday’s singer</a></p></div></section>`;

/**
 * "What is BandWith?": the definition (seo.test: one short paragraph) and the home's
 * questions, plain <details> in .faq__list so people, search engines and AI
 * assistants read the same answers (content/answers.ts).
 */
export function homeWhat() {
  return `<section class="qa what" id="what" aria-labelledby="what-h"><div class="in"><div><h2 id="what-h" data-split>What is<br>BandWith?</h2><p class="lead" data-definition>${esc(DEFINITION)}</p><a class="allq" href="/band-management-app/">What a band management app does<i data-i="right"></i></a><br><a class="allq" href="/faq/">All questions<i data-i="right"></i></a></div>` +
    `<div class="ask faq__list">${HOME_ANSWERS.map((q) => `<details><summary>${esc(q.q)}<i></i></summary>${answerHtml(q)}</details>`).join('')}</div></div></section>`;
}
