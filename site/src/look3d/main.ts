// @ts-nocheck
// Home's motion: the 3D pads (stage.ts), the six questions, the patchbay, the page that builds itself, the map,
// the roster, the prices. Every word is already in the page (content/home.ts): this animates it and answers the buttons.
import gsap from 'gsap'; import { ScrollTrigger } from 'gsap/ScrollTrigger'; import { SplitText } from 'gsap/SplitText'; import Lenis from 'lenis';
import { createStage } from './stage'; import { SCREENS, COVER, ic } from './app-ui'; import { faces, forPhone } from './print'; import { faceTr } from './faces';
import { more } from './home-more';
import { t, th } from '../i18n/runtime';
import { ownScroll } from '../core/ownScroll';
import { setStart } from '../core/startDoor';
import { pause } from '../core/pause';
import { WORDS, SRC_ON, patchRows, ASK, SAT, BANDS, ST, AGENCY_DAY, freeOn, PLANS_HOME, priceSpans, planUnit } from '../content/homeData';
// Starts in short pieces with a pause between them (core/pause.ts): one long task kept a slow phone from answering for seconds.
export async function start(frame) {
await pause();
forPhone(innerWidth < 861);
gsap.registerPlugin(ScrollTrigger, SplitText); gsap.defaults({ ease: 'expo.out', duration: .9 });
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], root = document.documentElement;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches, mqS = matchMedia('(max-width:860px)'), small = () => mqS.matches, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
$$('[data-i]').forEach(e => { e.outerHTML = ic(e.dataset.i); }); if (still) root.classList.add('still');
let lenis = null; frame.onMenu(v => v ? lenis?.stop() : lenis?.start()); if (!still) { lenis = new Lenis({ lerp: .1, anchors: { offset: 0 } }); lenis.on('scroll', ScrollTrigger.update); gsap.ticker.add(t => lenis.raf(t * 1000)); gsap.ticker.lagSmoothing(0); }

/* ---------- hero: the sentence and the pads ---------- */
let stage = null; try { stage = await createStage($('#gl'), { faces, reduced: still, tr: faceTr }); } catch (e) { console.warn('3D off', e); $('#gl').remove(); }

const word = $('#word'), pick = $('#pick'); word.setAttribute('data-i18n-skip', ''); /* written whole through t(), letter by letter */ let cur = 0, auto = null;
const pb = $$('button', pick); $('#snd').hidden = false;
const chars = t => [...t].map(c => `<span class="ch" data-i18n-skip>${c}</span>`).join(''); /* each letter of a word already in the language */
function setWord(i, user) { const n = WORDS[i], old = $$('.ch', word); if (user) { clearInterval(auto); pick.classList.remove('auto'); } if (i === cur && word.firstChild?.className === 'ch') return; cur = i;
  pb.forEach((b, k) => b.setAttribute('aria-pressed', k === i)); stage && stage.words(n[5], still); setWord.sync && setWord.sync(i);
  const inn = () => { word.innerHTML = chars(t(n[0])); word.setAttribute('aria-label', t(n[0])); if (!still) gsap.from($$('.ch', word), { yPercent: 112, stagger: .028, duration: .75 }); };
  if (old.length && !still) gsap.to(old, { yPercent: -112, stagger: .016, duration: .3, ease: 'power3.in', onComplete: inn }); else inn();
  const s = $('#say'), put = () => { $('b', s).textContent = t(n[1]); $('span', s).textContent = t(n[2]); $('#cta span').textContent = t(n[3]); setStart($('#cta'), n[4]); $('.hero .viaweb').classList.toggle('off', !n[4].includes('start=signup')); }; still ? put() : gsap.to(s, { opacity: 0, y: -8, duration: .25, ease: 'power2.in', onComplete() { put(); gsap.fromTo(s, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: .6 }); } }); }
pb.forEach((b, i) => { b.setAttribute('aria-pressed', i === 0); b.onclick = () => setWord(i, true); });

/* ---------- sound: each pad plays, only when asked ---------- */
let ac = null, on = false; const PAT = [[1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0], [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0], [.7, 0, 0, .7, 0, 0, .7, 0, 0, 0, 0, .7, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, .8, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0, .7, 0, 0, 0, 0, .7, 0], [0, 0, 0, 0, 0, .6, 0, 0, 0, 0, 0, 0, 0, .6, 0, 0], [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]];
const play = i => { if (!on) return; ac ||= new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); const t = ac.currentTime, g = ac.createGain(); g.connect(ac.destination);
  const osc = (f, ty, v, d, f2) => { const o = ac.createOscillator(), k = ac.createGain(); o.type = ty; o.frequency.setValueAtTime(f, t); f2 && o.frequency.exponentialRampToValueAtTime(f2, t + d * .6); k.gain.setValueAtTime(v, t); k.gain.exponentialRampToValueAtTime(.001, t + d); o.connect(k).connect(g); o.start(t); o.stop(t + d); };
  const nz = (v, d, hp) => { const b = ac.createBuffer(1, ac.sampleRate * d, ac.sampleRate), c = b.getChannelData(0); for (let n = 0; n < c.length; n++) c[n] = (Math.random() * 2 - 1) * (1 - n / c.length) ** 2; const s = ac.createBufferSource(), f = ac.createBiquadFilter(), k = ac.createGain(); s.buffer = b; f.type = 'highpass'; f.frequency.value = hp; k.gain.value = v; s.connect(f).connect(k).connect(g); s.start(t); };
  [() => osc(150, 'sine', .8, .38, 42), () => { nz(.34, .19, 1400); osc(210, 'triangle', .3, .12, 140); }, () => nz(.2, .06, 7500), () => osc(73.400, 'triangle', .55, .55), () => [293.700, 349.200, 440].forEach(f => osc(f, 'triangle', .12, .7)), () => [261.600, 329.600, 392].forEach(f => osc(f, 'triangle', .12, .7)), () => nz(.26, .14, 2600), () => [587.300, 698.500, 880, 1174.700].forEach(f => osc(f, 'sine', .09, 1.100))][i](); };
const snd = $('#snd'); snd.onclick = () => { on = !on; snd.setAttribute('aria-pressed', on); $('span', snd).textContent = t(on ? 'Tap a pad' : 'Play the pads'); snd.setAttribute('aria-label', t(on ? 'Tap a pad' : 'Play the pads')); if (on) { play(7); stage && stage.hit(7); } };
if (stage) { const hero = $('#top'); addEventListener('pointermove', e => stage.pointer(e.clientX, e.clientY - (onScroll.d || 0), e.pointerType !== 'touch'), { passive: true }); document.addEventListener('pointerleave', () => stage.pointer(0, 0, false));
  hero.addEventListener('pointerdown', e => { if (e.target.closest('a,button')) return; const i = stage.tap(e.clientX, e.clientY); if (i >= 0) play(i); }); addEventListener('keydown', e => { const i = '12345678'.indexOf(e.key); if (i >= 0 && e.key && on && scrollY < innerHeight) { stage.hit(i); play(i); } }); }

/* ---------- headings ---------- */
function splitHeads() { $$('[data-split]').forEach(h => { if (still) return; SplitText.create(h, { type: 'lines', mask: 'lines', autoSplit: true, linesClass: 'ln', onSplit: s => gsap.from(s.lines, { yPercent: 105, stagger: .09, duration: 1.1, scrollTrigger: { trigger: h, start: 'top 84%' } }) }); }); }

/* ---------- six questions ---------- */
$('#phone').insertAdjacentHTML('afterbegin', COVER); const ol = $('#thread ol'), scr = $('#scr'), when = $('#when');
const li = $$('li', ol), wl = $$('li', when); let step = -1, live = null;
function show(i) { if (i === step) return; const dir = i > step ? 1 : -1, prev = scr.lastElementChild, first = step < 0; step = i; live && live.kill();
  li.forEach((l, k) => { const q = $('.q', l), a = $('.a', l), act = k === i; if (small()) { gsap.to(l, { autoAlpha: act ? 1 : 0, y: act ? 0 : k < i ? -40 : 40, duration: act ? .6 : .25, delay: act ? .12 : 0, overwrite: true }); gsap.fromTo(a, { scale: act ? .7 : 1, autoAlpha: act ? 0 : 1 }, { scale: 1, autoAlpha: 1, duration: .5, delay: act ? .6 : 0, ease: 'back.out(1.500)', overwrite: true }); } else { gsap.to(l, { opacity: act ? 1 : .3, marginTop: act ? 0 : q.offsetHeight * -.42, duration: .8, overwrite: true }); gsap.to(q, { scale: act ? 1 : .58, duration: .8, overwrite: true }); gsap.to(a, { height: act ? 'auto' : 0, marginTop: act ? 10 : 0, autoAlpha: act ? 1 : 0, scale: act ? 1 : .7, duration: act ? .7 : .4, delay: act ? .35 : 0, ease: act ? 'back.out(1.300)' : 'expo.out', overwrite: true }); } });
  if (i < 0) { prev && prev.remove(); return; }
  const n = document.createElement('div'); n.className = 's'; n.innerHTML = SCREENS[i].h; scr.append(n); const q = s => $(s, n); const tl = live = gsap.timeline({ defaults: { ease: 'power3.out' } }).timeScale(1.6);
  if (first) { gsap.fromTo(n, { clipPath: 'inset(100% 0% 0% 0% round 60px)' }, { clipPath: 'inset(0% 0% 0% 0% round 0px)', duration: .9 }); } else { gsap.fromTo(n, { yPercent: 100 * dir }, { yPercent: 0, duration: .75 }); prev && gsap.to(prev, { yPercent: -28 * dir, filter: 'brightness(.35)', duration: .75, onComplete: () => prev.remove() }); }
  const ctx = gsap.context(() => SCREENS[i].run(tl, q), n); tl.delay(first ? .35 : .15); n._c = ctx; while (scr.children.length > 2) scr.firstElementChild.remove(); }
function thread() { if (small() || step < -1) return; const i = Math.max(0, step); let y = 0; li.forEach((l, k) => { const q = $('.q', l).offsetHeight; if (k < i) y += q * .58 + 26; if (k === i) y += q * .5 + 34; }); gsap.to(ol, { y: -y, duration: 1, overwrite: 'auto' }); }

await pause();
/* ---------- patchbay ---------- */
const E = [...SRC_ON], LINK = [[0, 0], [0, 1], [0, 3], [1, 2], [2, 3], [2, 4]];
const rows = () => patchRows(E);
const src = $('.src'), dst = $('.dst'), cab = $('#cab');
$$('.src .sw').forEach(s => { s.style.marginRight = '0'; });
const sb = $$('button', src), dl = $$('li', dst); let was = rows().map(r => r[1]);
// each cable keeps its own sag, so it can swing when the current arrives
const SAG = {}, cabD = {}, lane = (s, d) => LINK.findIndex(l => l[0] === s && l[1] === d);
const cabPath = k => { const [x1, y1, x2, y2, d, n] = cabD[k], g = SAG[k] ?? 1; if (small()) { const X = 4 + n * 6 + (1 - g) * 5; return `M${x1} ${y1}C${x1 - 26} ${y1} ${X} ${y1 + 4} ${X} ${y1 + 44}L${X} ${y2 - 44}C${X} ${y2 - 4} ${x2 - 26} ${y2} ${x2} ${y2}`; } return `M${x1} ${y1}C${x1 + (x2 - x1) * .45} ${y1 + (70 + d * 10) * g} ${x2 - (x2 - x1) * .5} ${y2 + (80 - d * 6) * g} ${x2} ${y2}`; };
const cabDraw = k => { const d = cabPath(k); $$(`[data-k="${k}"] path`, cab).forEach(p => p.setAttribute('d', d)); };
const cabLit = () => dl.forEach((l, d) => { const on = LINK.some(([s, e]) => e === d && E[s]); $('.jack', l).classList.toggle('on', on); });
function cables() { const b = cab.getBoundingClientRect(), c = e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2 - b.left, r.top + r.height / 2 - b.top]; }, r = small() ? 6 : 8;
  cab.innerHTML = LINK.map(([s, d]) => { const k = `${s}${d}`, a = c($('.jack', sb[s])), z = c($('.jack', dl[d])); cabD[k] = [...a, ...z, d, lane(s, d)]; const p = cabPath(k); return `<g data-k="${k}" class="${E[s] ? 'on' : ''}"><path class="c0" d="${p}"/><path class="c2" pathLength="1" d="${p}" style="stroke-dashoffset:${E[s] ? 0 : 1}"/><path class="c1" d="${p}"/><circle cx="${a[0]}" cy="${a[1]}" r="${r}"/><circle cx="${z[0]}" cy="${z[1]}" r="${r}"/></g>`; }).join(''); cabLit(); }
function land(d) { const r = rows()[d][1], l = dl[d], sl = $('.sl', l); if (was[d] === r) return; was[d] = r; if (still) { $('b', sl).textContent = t(r); return; } const b = $('b', sl); gsap.killTweensOf(b); gsap.to(b, { yPercent: -110, duration: .22, ease: 'power3.in', onComplete() { b.textContent = t(r); gsap.fromTo(b, { yPercent: 110 }, { yPercent: 0, duration: .6 }); } }); gsap.fromTo(l, { x: 12, backgroundColor: '#d5fb46' }, { x: 0, duration: .9, ease: 'elastic.out(1,.45)' }); gsap.to(l, { backgroundColor: '#f2f0ed', duration: 1.4, delay: .7, ease: 'power1.out' }); }
function flip(i) { E[i] = E[i] ? 0 : 1; const on = E[i]; sb[i].setAttribute('aria-pressed', !!on); LINK.filter(l => l[0] === i).concat(i === 0 && E[1] ? [[0, 2]] : []).forEach(([s, d], n) => { const k = `${s}${d}`, g = $(`[data-k="${k}"]`, cab), p = g && $('.c2', g); if (!p) return gsap.delayedCall(still ? 0 : .5, land, [d]); g.classList.toggle('on', !!on); g.parentNode.append(g);
    const done = () => { land(d); cabLit(); }; if (still) { p.style.strokeDashoffset = on ? 0 : 1; return done(); }
    SAG[k] ??= 1; const o = { g: SAG[k] }; gsap.killTweensOf(p); gsap.to(p, { strokeDashoffset: on ? 0 : 1, duration: on ? .75 : .4, delay: n * .09, ease: on ? 'power2.inOut' : 'power2.out', onComplete: done });
    gsap.timeline({ onUpdate: () => { SAG[k] = o.g; cabDraw(k); } }).to(o, { g: on ? .55 : 1.25, duration: .22, delay: n * .09, ease: 'power2.out' }).to(o, { g: 1, duration: 1.3, ease: 'elastic.out(1.1,.32)' }); }); }
const rig = $('#rig'); let hlT = 0;
function focus(i) { const ds = LINK.filter(l => l[0] === i).map(l => l[1]); sb.forEach((b, k) => b.classList.toggle('hl', k === i)); dl.forEach((l, d) => l.classList.toggle('hl', ds.includes(d))); $$('g', cab).forEach(g => g.classList.toggle('hl', g.dataset.k[0] === String(i))); rig.classList.add('focus'); clearTimeout(hlT); hlT = setTimeout(() => rig.classList.remove('focus'), 2800); }
let touched = false; sb.forEach((b, i) => b.onclick = () => { touched = true; focus(i); flip(i); });

/* ---------- the page that builds itself ---------- */
$('.toast .ic').style.color = '#000';

/* ---------- sub: the map of players ---------- */
/* A name tag never sits on the words: on a narrow or short screen the pad it points at can be under the sentence, the tabs or the bottom line (Duo pass 12-11). */
const pinHits = (s) => { const r = s.getBoundingClientRect(), pad = 6; const rg = document.createRange(); rg.selectNodeContents(sen); const boxes = [...rg.getClientRects(), ...[tabs, $('.sub .bt')].filter(Boolean).map(e => e.getBoundingClientRect())]; return boxes.some(a => a.width && r.left < a.right + pad && r.right > a.left - pad && r.top < a.bottom + pad && r.bottom > a.top - pad); };
const tabs = $('#tabs'), sen = $('#sen'), pins = $('#pins');
/* translated here, whole (th): the motion that follows adds inline styles the page's observer would not recognise */
if (sen) sen.setAttribute('data-i18n-skip', ''); if (pins) pins.setAttribute('data-i18n-skip', ''); let ids = [], atab = -1;
function ask(i) { if (i === atab) return; atab = i; $$('button', tabs).forEach((b, k) => b.setAttribute('aria-pressed', k === i)); const a = ASK[i]; if (i || sen.dataset.n) { sen.innerHTML = th(a[1].map((w, k) => k % 2 ? `<em><b>${w}</b></em>` : w).join('')); pins.innerHTML = a[2].map(p => `<span>${th(`${p[0]}<small>${p[1]}</small>`)}</span>`).join(''); } sen.dataset.n = '1';
  if (stage) { const pt = stage.portrait; ids = stage.match(a[2].map((p, k) => pt ? (innerWidth > 600 ? [[-3, 2, -2][k], [-1, -3, -5][k]] : [[-3, 2, -2][k], [-3, -4, -6][k]]) : innerHeight < 520 ? [[2, 6, 4][k], [0, -2, -4][k]] : [p[2], p[3]])); } if (!still) { gsap.from($$('em b', sen), { yPercent: 115, stagger: .12, duration: .8 }); gsap.fromTo($$('span', pins), { opacity: 0, scale: .6 }, { opacity: 1, scale: 1, transformOrigin: '0 100%', stagger: .12, delay: .45, duration: .6, ease: 'back.out(1.800)' }); } else gsap.set($$('span', pins), { opacity: 1 }); }
$$('button', tabs).forEach((b, i) => b.onclick = () => ask(i));

/* ---------- agency: the roster ---------- */
const ORD = [2, 3, 4, 5, 6, 0, 1, 7, 8, 9];
const grid = $('#grid'), rq = $('#rq'); if (small()) grid.innerHTML = '<span></span>' + ORD.map((d, k) => `<button data-d="${d}" class="${k > 4 ? 'far' : ''}" aria-label="Sat, ${SAT[d]}">${SAT[d].split(' ')[0]}<small>${SAT[d].split(' ')[1]}</small></button>`).join('') + BANDS.map((b, r) => `<span class="n">${b}</span>` + ORD.map((d, k) => `<i data-d="${d}" data-r="${r}" class="${ST[r][d]}${k > 4 ? ' far' : ''}"></i>`).join('')).join('');
/* wide screens keep the page's grid, the dates in order */
let day = -1; const dayTo = d => { if (d === day) return; day = d; rq.textContent = t(freeOn(d)); $$('button', grid).forEach(b => b.setAttribute('aria-pressed', +b.dataset.d === d)); $$('i', grid).forEach(c => { const a = +c.dataset.d === d; c.style.transitionDelay = a ? c.dataset.r * 38 + 'ms' : '0ms'; c.classList.toggle('on', a); }); };
grid.addEventListener('click', e => { const b = e.target.closest('[data-d]'); if (b) { scan && scan.kill(); dayTo(+b.dataset.d); } }); grid.addEventListener('pointerover', e => { const b = e.target.closest('[data-d]'); if (b && e.pointerType === 'mouse') { scan && scan.kill(); dayTo(+b.dataset.d); } }); let scan = null; dayTo(AGENCY_DAY);

/* ---------- pricing ---------- */
const PL = PLANS_HOME, plans = $('#plans'), price = a => priceSpans(t(a));
$$('.plan .pr', plans).forEach(p => { p.setAttribute('aria-label', p.textContent); p.innerHTML = priceSpans(p.textContent); }); const unit = y => $$('.plan .u').forEach((u, i) => { u.textContent = t(planUnit(i, !!y)); });
$$('.per button').forEach((b, y) => b.onclick = () => { $$('.per button').forEach((x, k) => x.setAttribute('aria-pressed', k === y)); unit(y); $$('.plan .pr').forEach((p, i) => { if (!i) return; p.setAttribute('aria-label', t(PL[i][2 + y])); if (still) { p.innerHTML = price(PL[i][2 + y]); return; } gsap.to(p.children, { yPercent: -110, stagger: .025, duration: .25, ease: 'power3.in', onComplete() { p.innerHTML = price(PL[i][2 + y]); gsap.from(p.children, { yPercent: 110, stagger: .04, duration: .7 }); } }); }); });

/* ---------- the two who play ---------- */
$('.keys').innerHTML = Array.from({ length: 14 }, (_, i) => `<i class="${[0, 1, 3, 4, 5, 7, 8, 10, 11, 12].includes(i) ? 'b' : ''}"></i>`).join(''); const kk = $$('.keys i'), press = i => { const k = kk[i]; if (!k) return; k.classList.add('on'); setTimeout(() => k.classList.remove('on'), 260); }; kk.forEach((k, i) => k.addEventListener('pointerenter', () => press(i)));
$('.str').innerHTML = `<svg viewBox="0 0 600 200" preserveAspectRatio="none">${[0, 1, 2, 3, 4, 5].map(i => `<path stroke-width="${5 - i * .65}"/>`).join('')}</svg>`; const sp = $$('.str path'), sv = sp.map((_, i) => ({ a: 0, x: 300, y: 22 + i * 31 })); const pluck = (i, x = 300) => { sv[i].a = 17; sv[i].x = x; };
const strs = t => sv.forEach((s, i) => { s.a *= .955; const o = s.a < .15 ? 0 : Math.sin(t * (46 + i * 7)) * s.a; sp[i].setAttribute('d', `M-10 ${s.y}Q${s.x} ${s.y + o * 2} 610 ${s.y}`); }); strs(0); $('.str').addEventListener('pointermove', e => { const b = $('.str').getBoundingClientRect(), y = (e.clientY - b.top) / b.height * 200; sv.forEach((s, i) => { if (Math.abs(s.y - y) < 9) pluck(i, (e.clientX - b.left) / b.width * 600); }); });

/* ---------- scroll ---------- */
let glue = null, keysT = [], cover = [], vhPx = innerHeight;
// where the pads may go: never under the sentence, the bar or the buttons, at any width
const ruler = document.createElement('b'); ruler.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;font-weight:inherit;pointer-events:none'; ruler.setAttribute('aria-hidden', 'true');
const longest = (h, list) => { h.append(ruler); let w = 0; for (const t of list) { ruler.textContent = t; w = Math.max(w, ruler.offsetWidth); } ruler.textContent = ''; return w; };
function heroBox() { const n = $('.nav'), h = $('.hero h1'), top = n.offsetTop + n.offsetHeight, g = n.offsetLeft, w = innerWidth; if (w < vhPx * .95) return [g + 2, top + 12, w - g - 2, h.offsetTop - 14]; return [h.offsetLeft + longest(h, [$('.l>b', h).textContent, ...pb.map(b => b.textContent)]) + w * .035, top + 18, w - g * .8, vhPx - 34]; }
/* The pads at the end use only the free space: above the kicker on a tall screen, right of every line of text on a wide one (Duo pass 12-11). */
function endBox() { const n = $('.nav'), h = $('.end h2'), sb = $('.end .st'), top = n.offsetTop + n.offsetHeight, g = n.offsetLeft, w = innerWidth, st = sb.offsetHeight, kids = [...sb.children].filter(e => e.offsetWidth && !e.hidden);
  if (w < vhPx * .95) { const b = Math.min(...kids.map(e => e.offsetTop)) - 18; return b - (top + 12) < 90 ? [g + 2, -vhPx * .6, w - g - 2, -vhPx * .2] : [g + 2, top + 12, w - g - 2, b]; } // no room above the words: the pads wait above the screen
  const right = Math.max(h.offsetLeft + longest(h, ['Run the band.', 'Play the show.']), ...kids.filter(e => e !== h).map(e => e.offsetLeft + e.offsetWidth)); return [right + w * .04, vhPx < 520 ? 14 : top + 20, w - g, Math.max(st - 10, vhPx * .6)]; }
await pause();
const api = more({ gsap, ScrollTrigger, ic, still, small, $, $$, clamp, lenis: () => lenis, stage: () => stage, shift: () => onScroll.d || 0 });
/* the veil over the year ends under the words, however short the screen (phones inside a browser bar, the Duo closed) */
function veilTo() { const st = $('.date .st'), l = $('.date .lead'); if (st && l) st.style.setProperty('--dtb', l.offsetTop + l.offsetHeight + 22 + 'px'); }
function measure() { veilTo(); if (!stage) return; stage.box = heroBox(); stage.endBox = endBox(); const top = e => { let y = 0; while (e) { y += e.offsetTop; e = e.offsetParent; } return y; }, v = vhPx, d = top($('#date')), s = top($('#six')), sH = $('#six').offsetHeight, u = top($('#sub')), uH = $('#sub').offsetHeight, e = top($('#end')), k = top($('#all')), kH = $('#all').offsetHeight;
  keysT = still ? [[0, 0], [d - 1, 0], [d, 1], [s - 1, 1], [s, 3], [k - v - 1, 3], [k - v, 4], [u - v - 1, 4], [u - v, 5], [e - v, 5], [e - v + 1, 7]] : [[0, 0], [v * .12, 0], [d + v * .12, 1], [s - v * 1.15, 1], [s - 2, 2], [s + v * .35, 3], [s + sH, 3], [k - v, 3], [k - v * .22, 4], [u - v - 1, 4], [u - v, 5], [u + uH, 5], [e - v * 1.02, 5], [e - v, 6], [e + v * .28, 7]];
  const p = $('#phone'), b = p.getBoundingClientRect(), st = $('#six .st').getBoundingClientRect(); stage.rect = { x: b.left, y: b.top - st.top, w: b.width, h: b.height, r: b.width * .142 };
  const kb = $('#pbox').getBoundingClientRect(), ka = $('#all').getBoundingClientRect(); stage.kitBox = [kb.left, kb.top - ka.top, kb.right, kb.bottom - ka.top];
  cover = [[top($('#film')) + $('#film').offsetHeight - v * 1.6, k - v], [top($('#patch')) + 90, u - v], [top($('#agency')) + 4, e - v]]; glue = [still ? [-1e9, -1e9, v] : [u, u + uH - v, v], [k, k + kH + v, v]]; }
const Tat = y => { for (let i = 1; i < keysT.length; i++) if (y < keysT[i][0]) { const [a, p] = keysT[i - 1], [b, q] = keysT[i]; return p + (q - p) * clamp((y - a) / (b - a || 1)); } return keysT[keysT.length - 1][1]; };
function onScroll() { const y = scrollY; if (!stage || !keysT.length) return; const t = Tat(y); Math.abs(t - stage.T) > 1.2 ? stage.jump(t) : stage.T = t; stage.live = !cover.some(([a, b]) => y > a && y < b);
  // the map of players belongs to its section: it arrives and leaves with it, so the names stay on their pads
  // the tools ride with their section the whole way: the pads stay inside their box while the page scrolls
  if (glue) { let d = 0; const [[a, b, v], [ka, kb]] = glue; if (y > ka - v && y < kb) d = ka - y; else d = y > a - v && y < a ? a - y : y > b && y < b + v ? b - y : 0; if (d !== onScroll.d) { onScroll.d = d; stage.canvas.style.transform = d ? `translateY(${d}px)` : ''; } } }

async function scenes() {
  if (!still) {
    const h1 = $('.hero h1'), tall = innerWidth < innerHeight * .95;
    // on a tall screen the words sit under the pads: they stay put and fade, they never slide over them
    if (tall) gsap.to([h1, '.hero .say'], { y: () => vhPx * .2, autoAlpha: 0, ease: 'none', scrollTrigger: { trigger: '#top', start: 'top top', end: '20% top', scrub: true } }); else { gsap.to(h1, { y: -130, ease: 'none', scrollTrigger: { trigger: '#top', start: 'top top', end: 'bottom top', scrub: true } }); gsap.to('.hero .say', { autoAlpha: 0, y: -50, ease: 'none', scrollTrigger: { trigger: '#top', start: '8% top', end: '55% top', scrub: true } }); }
    const dt = { trigger: '#date', scrub: true }; gsap.fromTo('.date h2,.date .lead', { autoAlpha: 1, y: 0 }, { autoAlpha: 0, y: -60, stagger: .02, ease: 'none', scrollTrigger: { ...dt, start: () => `bottom ${vhPx * .95}px`, end: () => `bottom ${vhPx * .7}px` } }); gsap.fromTo('.date .st', { '--veil': 0 }, { '--veil': 1, ease: 'none', scrollTrigger: { trigger: '#date', start: 'top 92%', end: 'top 45%', scrub: true } }); gsap.fromTo('.date .veil', { autoAlpha: 1 }, { autoAlpha: 0, ease: 'none', scrollTrigger: { ...dt, start: () => `bottom ${vhPx * .7}px`, end: () => `bottom ${vhPx * .4}px` } });
    let last = 0; ScrollTrigger.create({ start: 0, end: 'max', onUpdate(s) { const y = s.scroll(); if (Math.abs(y - last) > 8) { $('.nav').classList.toggle('up', ownScroll() && y > last && y > 140 && !$('.nav').classList.contains('open')); last = y; } } });
  } else gsap.set('.sh', { display: 'none' });
  /* six */
  const ph = $('#phone'), sh = $('.sh'), th = $('#thread'); gsap.set(when, { autoAlpha: 0 }); let shown = false;
  ScrollTrigger.create({ trigger: '#six', start: 'top top', end: 'bottom bottom', onUpdate: s => six(s.progress), onRefresh: s => six(s.progress), onLeaveBack: () => six(-1), onEnter: () => six(0) });
  function six(p) { const inn = p >= 0 && scrollY >= $('#six').offsetTop - 2; ph.style.visibility = inn || p >= 1 ? 'visible' : 'hidden'; const a = .13, i = p < a ? -1 : Math.min(5, Math.floor((p - a) / (1 - a) * 6)); if ((i >= 0) !== shown) { shown = i >= 0; gsap.to(sh, { autoAlpha: shown ? 0 : 1, yPercent: small() ? 0 : -50, x: shown ? -60 : 0, duration: .5, overwrite: true }); gsap.to([th, when], { autoAlpha: shown ? 1 : 0, duration: .5, overwrite: true }); }
    if (i !== step) { show(i); thread(); if (i < 0) step = -1; } wl.forEach((w, k) => { const q = clamp((p - a) / (1 - a) * 6 - k); w.style.setProperty('--p', q); w.classList.toggle('on', k === i); }); }
  if (!still) gsap.from(sh, { opacity: 0, y: 60, duration: 1, scrollTrigger: { trigger: '#six', start: 'top 22%' } });
  /* patch */
  if (!still) { gsap.from('#patch', { borderRadius: '50vw 50vw 0 0', ease: 'none', scrollTrigger: { trigger: '#patch', start: 'top bottom', end: 'top 30%', scrub: true } }); gsap.from(sb.concat(dl), { y: small() ? 26 : 90, opacity: 0, stagger: .05, duration: 1, clearProps: 'transform,opacity', scrollTrigger: { trigger: '#rig', start: 'top 78%' }, onComplete() { gsap.delayedCall(.6, () => { cables(); gsap.to('#cab', { opacity: 1, duration: .4 }); }); } }); gsap.set('#cab', { opacity: 0 });
    ScrollTrigger.create({ trigger: '#rig', start: 'top 45%', once: true, onEnter: () => [1, 2].forEach((k, n) => gsap.delayedCall(1 + n * 3, () => { if (!touched) { focus(k); flip(k); } })) }); }
  await pause();
  /* page */
  const fd = $$('#feeds li'), roll = $('.roll'), mg = $('.msg'); const off = s => () => { const e = $(s), h = $('.win').offsetHeight; return -clamp(e.offsetTop + e.offsetHeight - h + 40, 0, 1e5); };
  if (!still) { mg.setAttribute('data-i18n-skip', ''); mg.innerHTML = [...mg.textContent].map(c => `<span>${c}</span>`).join(''); /* typed letter by letter: the message is in the page's language already */ const tl = gsap.timeline({ defaults: { ease: 'power2.out' }, scrollTrigger: { trigger: '#page', start: 'top top', end: 'bottom bottom', scrub: .6, invalidateOnRefresh: true, onUpdate: s => { const p = s.progress; fd.forEach((f, i) => f.classList.toggle('on', p > .02 + i * .235)); } } });
    tl.from('.bs li', { x: -220, opacity: 0, stagger: .12, duration: .5 }, .2).from('.bs .hit .ic', { scale: 0, transformOrigin: '50% 50%', duration: .3, ease: 'back.out(3)' }, 1.15)
      .from('.free', { scale: .4, opacity: 0, duration: .45, transformOrigin: '0 50%', ease: 'back.out(1.600)' }, 1.4)
      .to(roll, { y: off('.bm'), duration: .9, ease: 'power2.inOut' }, 2.05).from('.five span', { yPercent: 130, opacity: 0, stagger: .1, duration: .5, ease: 'back.out(1.300)' }, 2.45)
      .to(roll, { y: off('.bw'), duration: .8, ease: 'power2.inOut' }, 3.3).from('.msg span', { opacity: 0, duration: .01, stagger: .010, ease: 'none' }, 3.75).fromTo('.toast', { autoAlpha: 0, y: 130, scale: .8 }, { autoAlpha: 1, y: 0, scale: 1, duration: .4, ease: 'back.out(1.500)' }, 4.75).to({}, { duration: .45 });
    gsap.from('.win', { yPercent: 60, ease: 'none', scrollTrigger: { trigger: '#page', start: 'top 90%', end: 'top top', scrub: true } }); gsap.from('.bn .l>b', { yPercent: 105, stagger: .1, duration: 1.1, scrollTrigger: { trigger: '#page', start: 'top 35%' } });
  } else { fd.forEach(f => f.classList.add('on')); gsap.set('.toast', { autoAlpha: 1 }); }
  /* sub */
  ScrollTrigger.create({ trigger: '#sub', start: 'top 70%', once: true, onEnter: () => ask(0) });
  let subK = -1;
  if (!still) ScrollTrigger.create({ trigger: '#sub', start: 'top top', end: 'bottom bottom', onUpdate(s) { const i = Math.min(2, Math.floor(s.progress * 3)); if (s.direction && i !== subK) { subK = i; ask(i); } } });
  await pause();
  /* agency */
  if (!still) { gsap.from('#grid i', { scale: 0, duration: .6, ease: 'back.out(1.400)', stagger: { grid: 'auto', from: 'start', amount: .7 }, clearProps: 'transform', scrollTrigger: { trigger: '#ros', start: 'top 72%' } }); ScrollTrigger.create({ trigger: '#ros', start: 'top 50%', once: true, onEnter() { const o = small() ? [2, 3, 4, 5, 6, 3] : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 3], v = { i: 0 }; scan = gsap.to(v, { i: o.length - 1, duration: 2.6, delay: .8, ease: 'power1.inOut', onUpdate: () => dayTo(o[Math.round(v.i)]) }); } });
    gsap.from('.plan', { rotateX: -55, y: 160, opacity: 0, transformOrigin: '50% 100%', stagger: .12, duration: 1.2, scrollTrigger: { trigger: '#plans', start: 'top 82%' } });
    ScrollTrigger.create({ trigger: '.two', start: 'top 60%', once: true, onEnter: () => { [0, 2, 4, 7, 9, 11, 9, 7, 4].forEach((k, i) => gsap.delayedCall(.4 + i * .13, () => press(k))); sv.forEach((_, i) => gsap.delayedCall(1.6 + i * .07, () => pluck(i, 380))); } });
    gsap.from('.end .l>b', { yPercent: 105, stagger: .12, duration: 1.2, scrollTrigger: { trigger: '#end', start: 'top 40%' } }); gsap.from('.end .btn', { scale: .6, opacity: 0, duration: .8, ease: 'back.out(1.700)', scrollTrigger: { trigger: '#end', start: 'top 25%' } }); }
}

/* ---------- start ---------- */
async function run() {
  await Promise.all(['400', '500', '700'].map(w => document.fonts.load(w + ' 40px neue-haas-grotesk-display', 'Ab'))).catch(() => { }); document.fonts.addEventListener?.('loadingdone', () => { if (!stage) return; stage.numbers(); WORDS[Math.max(0, cur)][5].forEach((d, i) => stage.print(i, d)); measure(); });
  stage && stage.numbers(); const size = () => { if (small() && Math.abs(innerHeight - vhPx) < 130 && size.w === innerWidth) return; size.w = innerWidth; vhPx = innerHeight; root.style.setProperty('--vh', small() ? vhPx + 'px' : '100svh'); stage && stage.resize(innerWidth, small() ? $('#gl').clientHeight : innerHeight); cables(); measure(); };
  size(); await pause(); splitHeads(); await pause(); await scenes(); api.scenes(); await pause(); ScrollTrigger.addEventListener('refresh', () => { measure(); cables(); onScroll(); }); let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { size(); ScrollTrigger.refresh(); atab >= 0 && (atab = -1, ask(0)); }, 160); });
  word.innerHTML = chars(word.textContent); if (stage) { stage.words(WORDS[0][5], true); stage.groove = PAT; let face = 0; const faceTo = n => { if (n === face) return; face = n; WORDS[n][5].forEach((d, i) => stage.print(i, d)); }; setWord.sync = i => { face = i; }; stage.onStep = T => { api.kitT && api.kitT(T); if (T > .04) { if (T > 3.3 && T < 4.7) { face = 9; } else if (T > .5) faceTo(0); else if (face && face === cur) stage.print(7, WORDS[0][5][7]), face = -1; } else if (face !== cur && T < .02) { face = cur; WORDS[cur][5].forEach((d, i) => stage.print(i, d)); }  if (T > 4.9 && T < 5.1) $$('span', pins).forEach((s, i) => { if (ids[i] === undefined) return; const [x, y] = stage.project(ids[i]), w = innerWidth; s.style.left = clamp(x - 14, 10, w - s.offsetWidth - 10) + 'px'; s.style.top = y - 62 + 'px'; s.style.visibility = pinHits(s) ? 'hidden' : ''; }); }; }
  let seen = false; gsap.ticker.add((t) => { stage && stage.frame(performance.now()); if (sv.some(s => s.a > .15)) { strs(t); seen = true; } else if (seen) { strs(0); seen = false; } });
  await pause(); addEventListener('scroll', onScroll, { passive: true }); ScrollTrigger.refresh(); onScroll();
  // 12-17 (BetaBloom review): no auto-rotation. The hero stays on "a plan", what works today; "a page", "a sub" and
  // "an agency" (coming soon) show only when a visitor taps them.
  window.__bw = { stage, lenis, ScrollTrigger };
}
await run();
}
