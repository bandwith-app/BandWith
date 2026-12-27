/**
 * A feature page (/features/<slug>/) in the new look: the same words and facts as
 * before (content/pages/<slug>.ts), every one of them in the static HTML.
 *   <!--@feature:songs-->
 * The try-it demos and the drawn fragments keep their own styles inside `.old`
 * (tools/oldCss.ts); the motion is look3d/features.ts.
 */
import { CHANNELS, MENU, bySlug } from './features';
import { PAGES } from './pages';
import { ANSWERS } from './answers';
import { DEMOS } from './demos';
import { FRAGMENTS } from './fragments';
import { academyArticle, signupUrl, viaWeb } from './site';
import type { FeatureUi } from './pages/types';
import REGIONS from './regions.json';
import TOPS from './tops.json';
import { answerHtml } from './store';

type Dev = 'phone' | 'tablet' | 'duoLaptop';
type Region = { shot: string; device: Dev; region: number[] };
const RG = REGIONS as Record<string, Region>;
const TOP = TOPS as Record<string, string>;
/** Where a whole screen says it better than a cut of one. */
const FULL: Record<string, [string, Dev]> = {
  'calendar-gigs/f0': ['calendar-month', 'tablet'], 'stage-plot-rider/f2': ['gig-workspace-admin', 'tablet'],
  'devices/f1': ['calendar-month', 'duoLaptop'], 'devices/f2': ['ipad-gig-composer', 'tablet'],
};
const SIZE: Record<Dev, [number, number]> = { phone: [780, 1688], tablet: [1600, 1112], duoLaptop: [1800, 1125] };

const esc = (s: string) => s.replace(/&(?!\w+;)/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const top = (shot: string, d: string) => TOP[`${shot}@${d}`] || '#313131';
const img = (shot: string, d: Dev = 'phone', alt = '') =>
  `<img src="/shots/${shot}@${d}.webp" alt="${esc(alt)}" loading="lazy" decoding="async" width="${SIZE[d][0]}" height="${SIZE[d][1]}">`;
/** A window cut exactly on a part of a capture: [top, bottom, left, right] in fractions. */
const crop = (shot: string, r: number[], d: Dev = 'phone', alt = '') => {
  const [t, b, l = 0, e = 1] = r, [W, H] = SIZE[d], w = (e - l) * W, h = (b - t) * H;
  return `<div class="crop" style="aspect-ratio:${w.toFixed(0)}/${h.toFixed(0)}"><div style="width:${(100 / (e - l)).toFixed(2)}%;left:${(-l / (e - l) * 100).toFixed(2)}%;top:${(-t / (b - t) * 100).toFixed(2)}%">${img(shot, d, alt)}</div></div>`;
};
const cell = (v: unknown) => v === true ? '<b class="y">Yes</b>' : v === false ? '<b class="no">Never sent</b>'
  : typeof v === 'string' ? `<b>${esc(v)}</b>` : `<b class="na">${esc((v as { dash: string }).dash)}</b>`;
const lines = (h: { lines: string[] }) => h.lines.map(esc).join('<br>');

/** The pages outside the tools that answer the next question (content/guides/). */
const READ: Record<string, [href: string, name: string][]> = {
  money: [['/guides/split-band-pay/', 'How to split band pay']], songs: [['/sheet-music-app/', 'PDFs and sheet music'], ['/guides/transpose-a-song/', 'How to transpose a song'], ['/setlist-maker/', 'Free setlist maker'], ['/guides/how-many-songs-in-a-setlist/', 'How many songs in a setlist'], ['/bring-your-band/', 'Send us your list and we’ll type it, free']],
  'calendar-gigs': [['/band-management-app/', 'What a band management app does']], 'quotes-contracts': [['/templates/band-contract/', 'Free band contract template']],
  stage: [['/sheet-music-app/', 'Your sheet music on stage']], devices: [['/sheet-music-app/', 'Sheet music on a tablet']],
  'stage-plot-rider': [['/stage-plot-maker/', 'Free stage plot maker']],
};

export const FEATURE_ORDER = MENU.flatMap((g) => g.slugs);

export function featurePage(slug: string) {
  const P = PAGES[slug], C = bySlug(slug);
  if (!P || !C) throw new Error(`No feature page "${slug}"`);
  const n = FEATURE_ORDER.indexOf(slug);
  const next = bySlug(FEATURE_ORDER[(n + 1) % FEATURE_ORDER.length])!;
  const qa = ANSWERS[slug] ?? [];
  const full = ([s, d]: [string, Dev], alt: string) => d === 'tablet'
    ? `<div class="dev dtab" style="--top:${top(s, 'tablet')}"><div class="dv">${img(s, 'tablet', alt)}</div></div>`
    : `<div class="duo">${img(s, d, alt)}</div>`;
  const ui = (u: FeatureUi, k: string) => {
    if (FULL[k]) return full(FULL[k], 'alt' in u ? u.alt : '');
    if ('fragment' in u) return `<div class="old fragw" role="img" aria-label="${esc(FRAGMENTS[u.fragment].alt)}"><div class="frs">${FRAGMENTS[u.fragment].html}</div></div>`;
    const r = RG[k];
    return r ? crop(r.shot, r.region, r.device, u.alt) : crop(u.shot, u.region, (u.device as Dev) || 'phone', u.alt);
  };
  const steps = P.flow.steps.map((s, i) => ({ ...s, ...(RG[`${slug}/${i}`] ?? {}) }));
  const demo = P.demo ? DEMOS[P.demo.kind]?.() : '';
  return `
<section class="hero fh" id="top"><canvas id="gl" aria-hidden="true"></canvas><div class="ht"><a class="back" href="/app/"><i data-i="left"></i>Features</a>
  <h1>${P.hero.heading.lines.map((l, i) => `<span class="l${i ? ' w' : ''}"><b>${esc(l)}</b></span>`).join(' ')}</h1></div>
  <div class="say"><p>${esc(P.hero.lead)}</p><div class="cta">${demo ? `<a class="btn big" href="#try"><span>Try it here</span><i data-i="down"></i></a>` : `<a class="btn big" href="#how"><span>See how it works</span><i data-i="down"></i></a>`}<a class="btn big g" href="${signupUrl('site-hero')}" data-web-cta><span>Start free</span></a></div>${viaWeb('site-hero')}</div>
</section>
<section class="flow" id="how"><div class="st"><div class="ftx"><h2>${lines(P.flow.heading)}</h2><ol>${steps.map((s) => `<li data-shot="${s.shot}" data-r="${s.region}" data-top="${top(s.shot, 'phone')}"><button type="button" class="stp">${esc(s.title)}</button><div class="bd"><p>${esc(s.body)}</p></div><div class="mcrop">${crop(s.shot, s.region, 'phone', s.title)}</div></li>`).join('')}</ol></div>
  <div class="fph" aria-hidden="true"><div class="dev dmob" id="fdev"><div class="dv"></div></div><div class="lens" id="lens"></div></div></div></section>
${demo ? `<section class="try" id="try"><div class="in"><h2 data-split>${lines(P.demo!.heading)}</h2><p class="lead">${esc(P.demo!.lead)}</p><div class="old" id="try-demo">${demo}</div></div></section>` : ''}
<section class="more" id="more"><div class="in"><h2 data-split>${lines(P.details.heading)}</h2>
  ${P.details.featured.map((f, i) => `<article class="feat${i % 2 ? ' r' : ''}"><div class="fx"><h3>${esc(f.title)}</h3><p>${esc(f.body)}</p></div><div class="fu${FULL[`${slug}/f${i}`] ? ' wide' : ''}">${ui(f.ui, `${slug}/f${i}`)}</div></article>`).join('')}
  <div class="spec">${P.details.groups.map((g) => `<section><h3>${esc(g.label)}</h3><dl>${g.items.map((it) => `<div><dt>${esc(it.title)}</dt><dd>${esc(it.line)}</dd></div>`).join('')}</dl></section>`).join('')}</div></div></section>
<section class="rol" id="who"><div class="in"><h2 data-split>${lines(P.roles.heading)}</h2><p class="lead">${esc(P.roles.lead)}</p>
  <div class="seg" role="group" aria-label="Role">${['Admin', 'Member', 'Sub'].map((r, i) => `<button type="button" aria-pressed="${!i}">${r}</button>`).join('')}</div>
  <table data-role="0"><caption class="vh">What each role can do</caption><thead class="vh"><tr><th>What</th><th>Admin</th><th>Member</th><th>Sub</th></tr></thead><tbody>${P.roles.rows.map((r) => `<tr><th scope="row">${esc(r.what)}</th>${[r.admin, r.member, r.deputy].map((c, i) => `<td data-k="${i}">${cell(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>
<section class="qa" id="guide"><div class="in"><div><h2 data-split>Learn it in the Academy</h2><ul class="learn">${P.learn.map((l) => `<li><a href="${academyArticle(l.id)}"><b>${esc(l.title)}</b><span>${esc(l.line)}</span><i data-i="up"></i></a></li>`).join('')}</ul>${(READ[slug] ?? []).map(([href, name]) => `<a class="allq" href="${href}">${esc(name)}<i data-i="right"></i></a>`).join(' ')}</div>
  ${qa.length ? `<div class="ask faq__list"><h2 data-split>People ask</h2>${qa.map((q) => `<details><summary>${esc(q.q)}<i></i></summary>${answerHtml(q)}</details>`).join('')}<a class="allq" href="/faq/">All questions<i data-i="right"></i></a></div>` : ''}</div></section>
<a class="nextf" href="/features/${next.slug}/"><div class="in"><span>Next</span><b>${esc(next.name)}</b><p>${esc(next.line)}</p><i data-i="right"></i></div></a>`;
}

/** /app/: the eleven tools in four acts, one device that changes screen as you go. */
const APP_SHOT: Record<string, [string, 'phone' | 'tablet']> = {
  'calendar-gigs': ['calendar-month', 'phone'], 'quotes-contracts': ['quote-client-confirmation', 'tablet'], money: ['money-overview', 'phone'],
  'rehearsals-polls': ['shot-poll-card', 'phone'], people: ['people-band-members', 'phone'], chat: ['shot-event-chat', 'tablet'],
  songs: ['live-v2-chords-lit', 'phone'], stage: ['live-v2-screen', 'tablet'], 'stage-plot-rider': ['band-rider', 'phone'],
  privacy: ['my-money', 'phone'], devices: ['basics-home-admin', 'tablet'],
};
const ACT = [['Get the gig,', 'get paid.'], ['Get everyone', 'in the room.'], ['Play', 'the show.'], ['Safe hands,', 'any screen.']];

export function appActs() {
  const dev = (slug: string, alt: string) => {
    const [s, d] = APP_SHOT[slug];
    return `<div class="dev d${d === 'phone' ? 'mob' : 'tab'}" style="--top:${top(s, d)}"><div class="dv">${img(s, d, alt)}</div></div>`;
  };
  return MENU.map((g, gi) => `<section class="act a${gi}" id="act${gi}"><div class="in"><div class="acx"><h2 data-split>${ACT[gi].join('<br>')}</h2>
  ${g.slugs.map((s) => { const c = CHANNELS.find((x) => x.slug === s)!, p = PAGES[s]; return `<article class="tool" data-s="${s}"><h3>${esc(c.name)}</h3><p class="tl">${esc(c.line)}</p><div class="tdv">${dev(s, `${c.name} in the app`)}</div><p>${esc(p.hero.lead)}</p><ul>${p.flow.steps.map((x) => `<li>${esc(x.title)}</li>`).join('')}</ul><a class="btn" href="/features/${s}/"><span>See it and try it</span><i data-i="up"></i></a></article>`; }).join('')}</div>
  <div class="acd" aria-hidden="true"><div class="acs">${g.slugs.map((s) => `<div class="scn" data-s="${s}">${dev(s, '')}</div>`).join('')}</div></div></div></section>${g.slugs.includes('stage') ? '<!--#live-->' : ''}`).join('\n');
}
