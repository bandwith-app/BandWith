// @ts-nocheck
// What every page shares: smooth scroll, menu, headings, the pads in the hero, device frames.
import gsap from 'gsap'; import { ScrollTrigger } from 'gsap/ScrollTrigger'; import { SplitText } from 'gsap/SplitText'; import Lenis from 'lenis';
import { createStage } from './stage'; import { ic } from './app-ui'; import { faces, forPhone } from './print'; import { faceTr } from './faces'; import { padsLeft } from './padsLeft';
gsap.registerPlugin(ScrollTrigger, SplitText); gsap.defaults({ ease: 'expo.out', duration: .9 }); ScrollTrigger.config({ ignoreMobileResize: true });
export { gsap, ScrollTrigger, SplitText, ic };
export const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], root = document.documentElement;
export const still = matchMedia('(prefers-reduced-motion: reduce)').matches, mqS = matchMedia('(max-width:860px)'), small = () => mqS.matches, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
forPhone(innerWidth < 861); if (still) root.classList.add('still');
export let lenis = null;
if (!still) { lenis = new Lenis({ lerp: .1, anchors: { offset: 0 } }); lenis.on('scroll', ScrollTrigger.update); gsap.ticker.add(t => lenis.raf(t * 1000)); gsap.ticker.lagSmoothing(0); }

export function splitHeads() { $$('[data-split]').forEach(h => { if (still) return; SplitText.create(h, { type: 'lines', mask: 'lines', autoSplit: true, linesClass: 'ln', onSplit: s => gsap.from(s.lines, { yPercent: 105, stagger: .09, duration: 1.1, scrollTrigger: { trigger: h, start: 'top 84%' } }) }); }); }

// the burger is the frame's (core/frame.ts): here only smooth scrolling stops while the menu is open
export function menu(frame) { frame?.onMenu(v => v ? lenis?.stop() : lenis?.start()); }

export const fonts = () => Promise.all(['400', '500', '700'].map(w => document.fonts.load(w + ' 40px neue-haas-grotesk-display', 'Ab'))).catch(() => { });

// a headline never gets wider than its place: the pads need the rest
export function fitHead() { const h = $('.hero h1'); if (!h) return; const go = () => { h.style.fontSize = ''; const w = innerWidth, hero = $('.hero'), port = w < innerHeight * .95 || hero.clientWidth < hero.clientHeight * .95, g = $('.nav').offsetLeft, max = port ? w - g * 2 : w * .52; let x = 0; $$('.l>b', h).forEach(b => { const r = document.createRange(); r.selectNodeContents(b); x = Math.max(x, r.getBoundingClientRect().width); }); if (x > max) h.style.fontSize = parseFloat(getComputedStyle(h).fontSize) * max / x * .995 + 'px'; }; go(); document.fonts.ready.then(go); document.fonts.addEventListener?.('loadingdone', go); addEventListener('resize', go); }

// the pads beside the headline of an inner page, printed with that page's own facts
const GROOVE = [[1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0], [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0], [.7, 0, 0, .7, 0, 0, .7, 0, 0, 0, 0, .7, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, .8, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0, .7, 0, 0, 0, 0, .7, 0], [0, 0, 0, 0, 0, .6, 0, 0, 0, 0, 0, 0, 0, .6, 0, 0], [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]];
export async function heroPads(sets) {
  const cv = $('#gl'), hero = $('.hero'); if (!cv || !hero) return null; await fonts(); fitHead(); if (!cv.clientWidth) return null; let stage; try { stage = await createStage(cv, { faces, reduced: still, tr: faceTr }); } catch (e) { cv.remove(); return null; }
  let k = 0, vis = true; const h1 = $('h1', hero), nav = $('.nav');
  const size = () => { const w = hero.clientWidth, h = hero.clientHeight; stage.resize(w, h); const top = nav.offsetTop - parseFloat(getComputedStyle(nav).marginTop) + nav.offsetHeight, g = nav.offsetLeft, say = $('.say', hero);
    // measured from the hero's own top: a bar above the page has already pushed the whole hero down
    stage.box = w < h * .95 ? [g + 2, top + 12, w - g - 2, h1.offsetTop - (hero.dataset.gap || 14)] : (() => { let x = 0; $$('.l>b', h1).forEach(b => { const r = document.createRange(); r.selectNodeContents(b); x = Math.max(x, r.getBoundingClientRect().right - hero.getBoundingClientRect().left); }); const s = say ? say.offsetLeft + say.offsetWidth : 0; let t = 0; $$('p,.btn', say || h1).forEach(e => { const r = document.createRange(); r.selectNodeContents(e); t = Math.max(t, (e.matches('.btn') ? e : r).getBoundingClientRect().right - hero.getBoundingClientRect().left); });
      return [padsLeft(w, x, t, h < 520 || 'clear' in hero.dataset ? s : 0), top + 18, w - g * .8, h - 34]; })(); };
  size(); sets[0].forEach((d, i) => stage.print(i, d)); document.fonts.addEventListener?.('loadingdone', () => { sets[k].forEach((d, i) => stage.print(i, d)); size(); }); stage.groove = GROOVE;
  let t, w0 = innerWidth; addEventListener('resize', () => { if (small() && innerWidth === w0) return; w0 = innerWidth; clearTimeout(t); t = setTimeout(size, 150); });
  addEventListener('pointermove', e => stage.pointer(e.clientX, e.clientY + scrollY, e.pointerType !== 'touch'), { passive: true });
  hero.addEventListener('pointerdown', e => { if (!e.target.closest('a,button,input')) stage.tap(e.clientX, e.clientY + scrollY); });
  new IntersectionObserver(e => { vis = e[0].isIntersecting; stage.live = vis; }).observe(hero); gsap.ticker.add(() => vis && stage.frame(performance.now()));
  if (sets.length > 1 && !still) setInterval(() => { if (document.hidden || !vis) return; k = (k + 1) % sets.length; stage.words(sets[k]); }, 4600);
  stage.size = size; return stage;
}
export function heroIn() { if (still) return; gsap.from('.hero h1 .l>b', { yPercent: 105, stagger: .1, duration: 1.1 }); gsap.from('.hero .say,.hero .back', { opacity: 0, y: 26, duration: 1, delay: .35 }); }

// devices: a real capture of the app, or a drawn screen, inside the same frame
export const cap = (id, d = 'phone', alt = '') => `<img src="/shots/${id}@${d}.webp" alt="${alt}" loading="lazy" decoding="async" width="${{ phone: 780, tablet: 1600, web: 1800 }[d]}" height="${{ phone: 1688, tablet: 1112, web: 1125 }[d]}">`;
export const dev = (inner, d = 'phone', cls = '', top = '#313131') => `<div class="dev d${{phone:"mob",tablet:"tab",web:"web"}[d]} ${cls}" style="--top:${top}"><div class="dv">${d === 'web' ? '<div class="db"><i></i><i></i><i></i><span>app.bandwith.fun</span></div>' : ''}${inner}</div></div>`;
export const swap = (el, html, dir = 1) => { if (still) { el.innerHTML = html; return; } const n = document.createElement('div'); n.className = 'sw1'; n.innerHTML = html; const old = [...el.children]; el.append(n); gsap.fromTo(n, { yPercent: 100 * dir }, { yPercent: 0, duration: .75 }); old.forEach(o => gsap.to(o, { yPercent: -30 * dir, filter: 'brightness(.4)', duration: .75, overwrite: true, onComplete: () => o.remove() })); };
export const tween = (from, to, dur, fn) => { if (still) return fn(to); const v = { v: from }; return gsap.to(v, { v: to, duration: dur, ease: 'power2.out', onUpdate: () => fn(v.v) }); };
// tabs that can be swiped and used from the keyboard
export const press = (list, i) => list.forEach((b, k) => b.setAttribute('aria-pressed', k === i));
