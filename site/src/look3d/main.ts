// @ts-nocheck
// Home's motion: the 3D pads (stage.ts), the six questions, the patchbay, the prices. Every word is already in the page (content/home.ts): this animates it and answers the buttons.
import gsap from 'gsap'; import { ScrollTrigger } from 'gsap/ScrollTrigger'; import { SplitText } from 'gsap/SplitText'; import Lenis from 'lenis';
import { createStage } from './stage'; import { SCREENS, COVER, ic } from './app-ui'; import { faces, forPhone } from './print'; import { faceTr } from './faces';
import { more } from './home-more';
import { t } from '../i18n/runtime';
import { ownScroll } from '../core/ownScroll';
import { pause } from '../core/pause';
import { HERO_FACES, SRC_ON, patchRows, PLANS_HOME, priceSpans, planUnit } from '../content/homeData';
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

const word = $('#word'); word.setAttribute('data-i18n-skip', ''); /* in the page's language already, split letter by letter */ $('#snd').hidden = false;
const chars = t => [...t].map(c => `<span class="ch" data-i18n-skip>${c}</span>`).join('');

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
function heroBox() { const n = $('.nav'), h = $('.hero h1'), top = n.offsetTop + n.offsetHeight, g = n.offsetLeft, w = innerWidth; if (w < vhPx * .95) return [g + 2, top + 12, w - g - 2, h.offsetTop - 14]; return [h.offsetLeft + longest(h, $$('.l>b', h).map(b => b.textContent)) + w * .035, top + 18, w - g * .8, vhPx - 34]; }
/* The pads at the end use only the free space: above the kicker on a tall screen, right of every line of text on a wide one (Duo pass 12-11). */
function endBox() { const n = $('.nav'), h = $('.end h2'), sb = $('.end .st'), top = n.offsetTop + n.offsetHeight, g = n.offsetLeft, w = innerWidth, st = sb.offsetHeight, kids = [...sb.children].filter(e => e.offsetWidth && !e.hidden);
  if (w < vhPx * .95) { const b = Math.min(...kids.map(e => e.offsetTop)) - 18; return b - (top + 12) < 90 ? [g + 2, -vhPx * .6, w - g - 2, -vhPx * .2] : [g + 2, top + 12, w - g - 2, b]; } // no room above the words: the pads wait above the screen
  const right = Math.max(h.offsetLeft + longest(h, ['Run the band.', 'Play the show.']), ...kids.filter(e => e !== h).map(e => e.offsetLeft + e.offsetWidth)); return [right + w * .04, vhPx < 520 ? 14 : top + 20, w - g, Math.max(st - 10, vhPx * .6)]; }
await pause();
const api = more({ gsap, ScrollTrigger, ic, still, small, $, $$, clamp, lenis: () => lenis, stage: () => stage, shift: () => onScroll.d || 0 });
/* the veil over the year ends under the words, however short the screen (phones inside a browser bar, the Duo closed) */
function veilTo() { const st = $('.date .st'), l = $('.date .lead'); if (st && l) st.style.setProperty('--dtb', l.offsetTop + l.offsetHeight + 22 + 'px'); }
function measure() { veilTo(); if (!stage) return; stage.box = heroBox(); stage.endBox = endBox(); const top = e => { let y = 0; while (e) { y += e.offsetTop; e = e.offsetParent; } return y; }, v = vhPx, d = top($('#date')), s = top($('#six')), sH = $('#six').offsetHeight, e = top($('#end')), k = top($('#all')), kH = $('#all').offsetHeight;
  keysT = still ? [[0, 0], [d - 1, 0], [d, 1], [s - 1, 1], [s, 3], [k - v - 1, 3], [k - v, 4], [e - v, 4], [e - v + 1, 7]] : [[0, 0], [v * .12, 0], [d + v * .12, 1], [s - v * 1.15, 1], [s - 2, 2], [s + v * .35, 3], [s + sH, 3], [k - v, 3], [k - v * .22, 4], [e - v * 1.02, 4], [e - v, 6], [e + v * .28, 7]];
  const p = $('#phone'), b = p.getBoundingClientRect(), st = $('#six .st').getBoundingClientRect(); stage.rect = { x: b.left, y: b.top - st.top, w: b.width, h: b.height, r: b.width * .142 };
  const kb = $('#pbox').getBoundingClientRect(), ka = $('#all').getBoundingClientRect(); stage.kitBox = [kb.left, kb.top - ka.top, kb.right, kb.bottom - ka.top];
  cover = [[top($('#new')) + 90, k - v], [top($('#patch')) + 90, e - v]]; glue = [k, k + kH + v]; }
const Tat = y => { for (let i = 1; i < keysT.length; i++) if (y < keysT[i][0]) { const [a, p] = keysT[i - 1], [b, q] = keysT[i]; return p + (q - p) * clamp((y - a) / (b - a || 1)); } return keysT[keysT.length - 1][1]; };
function onScroll() { const y = scrollY; if (!stage || !keysT.length) return; const t = Tat(y); Math.abs(t - stage.T) > 1.2 ? stage.jump(t) : stage.T = t; stage.live = !cover.some(([a, b]) => y > a && y < b);
  // the tools ride with their section the whole way: the pads stay inside their box while the page scrolls
  if (glue) { const [a, b] = glue, d = y > a - vhPx && y < b ? a - y : 0; if (d !== onScroll.d) { onScroll.d = d; stage.canvas.style.transform = d ? `translateY(${d}px)` : ''; } } }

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
  if (!still) {
    gsap.from('.plan', { rotateX: -55, y: 160, opacity: 0, transformOrigin: '50% 100%', stagger: .12, duration: 1.2, scrollTrigger: { trigger: '#plans', start: 'top 82%' } });
    ScrollTrigger.create({ trigger: '.two', start: 'top 60%', once: true, onEnter: () => { [0, 2, 4, 7, 9, 11, 9, 7, 4].forEach((k, i) => gsap.delayedCall(.4 + i * .13, () => press(k))); sv.forEach((_, i) => gsap.delayedCall(1.6 + i * .07, () => pluck(i, 380))); } });
    gsap.from('.end .l>b', { yPercent: 105, stagger: .12, duration: 1.2, scrollTrigger: { trigger: '#end', start: 'top 40%' } }); gsap.from('.end .btn', { scale: .6, opacity: 0, duration: .8, ease: 'back.out(1.700)', scrollTrigger: { trigger: '#end', start: 'top 25%' } }); }
}

/* ---------- start ---------- */
async function run() {
  await Promise.all(['400', '500', '700'].map(w => document.fonts.load(w + ' 40px neue-haas-grotesk-display', 'Ab'))).catch(() => { }); document.fonts.addEventListener?.('loadingdone', () => { if (!stage) return; stage.numbers(); HERO_FACES.forEach((d, i) => stage.print(i, d)); measure(); });
  stage && stage.numbers(); const size = () => { if (small() && Math.abs(innerHeight - vhPx) < 130 && size.w === innerWidth) return; size.w = innerWidth; vhPx = innerHeight; root.style.setProperty('--vh', small() ? vhPx + 'px' : '100svh'); stage && stage.resize(innerWidth, small() ? $('#gl').clientHeight : innerHeight); cables(); measure(); };
  size(); await pause(); splitHeads(); await pause(); await scenes(); api.scenes(); await pause(); ScrollTrigger.addEventListener('refresh', () => { measure(); cables(); onScroll(); }); let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { size(); ScrollTrigger.refresh(); }, 160); });
  word.innerHTML = chars(word.textContent); if (stage) { stage.words(HERO_FACES, true); stage.groove = PAT;
    // over "Tap a pad" the pads show the tools (home-more.ts): away from it, the hero's words again
    let tools = false; stage.onStep = T => { api.kitT && api.kitT(T); if (T > 3.3 && T < 4.7) tools = true; else if (tools && (T > .5 || T < .02)) { tools = false; HERO_FACES.forEach((d, i) => stage.print(i, d)); } }; }
  let seen = false; gsap.ticker.add((t) => { stage && stage.frame(performance.now()); if (sv.some(s => s.a > .15)) { strs(t); seen = true; } else if (seen) { strs(0); seen = false; } });
  await pause(); addEventListener('scroll', onScroll, { passive: true }); ScrollTrigger.refresh(); onScroll();
  window.__bw = { stage, lenis, ScrollTrigger };
}
await run();
}
