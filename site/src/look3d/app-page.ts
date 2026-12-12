// @ts-nocheck
// "The app": one device per act, the screen follows the tool you're reading.
import { $, $$, still, small, clamp, gsap, ScrollTrigger, splitHeads, menu, heroPads, heroIn, fonts, ic } from './kit';
import { liveBand } from './home-more';
const wide = () => !small() && innerWidth > innerHeight * .95;
export async function start(frame) {
  await fonts(); menu(frame); heroIn(); splitHeads();
  $$('.act').forEach(act => { const tools = $$('.tool', act), sc = $$('.scn', act); let cur = 0; gsap.set(sc, { autoAlpha: 0 }); gsap.set(sc[0], { autoAlpha: 1 });
    const to = i => { if (i === cur) return; const dir = i > cur ? 1 : -1, a = sc[cur], b = sc[i]; cur = i; tools.forEach((t, k) => t.classList.toggle('on', k === i)); sc.forEach(x => { if (x !== a && x !== b) gsap.set(x, { autoAlpha: 0 }); }); if (still) { gsap.set(a, { autoAlpha: 0 }); gsap.set(b, { autoAlpha: 1 }); return; }
      gsap.to(a, { yPercent: -18 * dir, rotate: -3 * dir, scale: .9, autoAlpha: 0, duration: .32, ease: 'power2.in', overwrite: true }); gsap.fromTo(b, { yPercent: 46 * dir, rotate: 5 * dir, scale: .94, autoAlpha: 0 }, { yPercent: 0, rotate: 0, scale: 1, autoAlpha: 1, duration: .8, delay: .2, ease: 'expo.out', overwrite: true }); };
    tools[0].classList.add('on'); tools.forEach((t, i) => ScrollTrigger.create({ trigger: t, start: 'top 55%', end: 'bottom 55%', onToggle: s => s.isActive && to(i) }));
    if (!still && wide()) gsap.from($('.acs', act), { y: 160, opacity: 0, duration: 1.1, scrollTrigger: { trigger: act, start: 'top 55%' } });
    if (!still && !wide()) $$('.tdv', act).forEach(d => gsap.from($('.dev', d), { yPercent: 26, rotate: 4, duration: 1, scrollTrigger: { trigger: d, start: 'top 86%' } })); });
  if (!still) gsap.from('.of', { y: 70, opacity: 0, stagger: .1, scrollTrigger: { trigger: '.ofr', start: 'top 85%' } });
  if ($('#fan')) { $$('#live [data-i]').forEach(e => { e.outerHTML = ic(e.dataset.i); }); liveBand({ gsap, ScrollTrigger, still, small, $, $$, clamp }); }
  ScrollTrigger.refresh();
  heroPads([[['Saturday', 'May 15'], ['Quote', '$5,200'], ['Lineup', '5 of 5'], ['All on', 'Calendar', 'Quotes', 'Songs', '~Rider', '~Pay'], ['Rider', 'Sent'], ['Set', '18 songs'], ['Load-in', '4:30'], ['', '@grid']]]);
}
