// @ts-nocheck
// The motion of the pages that answer a search: the pads on the first screen, the headlines, the blocks drawn to scale.
import { gsap, ScrollTrigger, $$, still, splitHeads, menu, heroPads, heroIn } from './kit';

const PADS = {
  'band-management-app': [['Load-in', '4:30'], ['Songs', '18'], ['Lineup', '5 of 5'], ['Saturday', 'Hudson', 'Valley', 'Wedding', '~Glenwood', '~Manor'], ['Quote', '$3,600'], ['Deposit', 'Paid'], ['Your fee', '$400'], ['', '@ck']],
  compare: [['', '@cal'], ['', '@note'], ['', '@cash'], ['Plans', '$0', 'Pro', '~Bandleader'], ['', '@people'], ['', '@doc'], ['', '@chat'], ['', '@ck']],
  'compare-bandhelper': [['', '@cal'], ['Quote', 'Sent'], ['', '@people'], ['Live', 'Valerie', '~My Girl', '~Sir Duke'], ['', '@mic'], ['Tempo', '104'], ['', '@cash'], ['', '@ck']],
  'split-band-pay': [['Leo', '$396'], ['Sara', '$396'], ['Nico', '$396'], ['After the show', 'Leo paid', 'Sara paid', 'Nico paid', '~Tom', '~Lena'], ['Tom', '$396'], ['Lena', '$396'], ['', '@cash'], ['PAID', '3']],
  'stage-plot-maker': [['Drums', '4 ch'], ['Bass', 'DI'], ['Keys', 'L/R'], ['Input list', 'Kick', 'Snare', 'OH L', '~OH R', '~Bass'], ['Lead vox', 'Beta 58'], ['Wedge', '1'], ['Stage', '24 ft'], ['', '@mic']],
  'songs-in-a-setlist': [['1 hour', '12'], ['Length', '3:35'], ['Tempo', '104'], ['Second set', 'September', 'Superstition', 'Valerie', '~My Girl', '~Sir Duke'], ['Key', 'Eb'], ['90 minutes', '18'], ['', '@mic'], ['', '@note']],
};

export async function start(frame) {
  menu(frame); splitHeads(); heroIn(); heroPads([PADS[document.body.dataset.page]]);
  if (!still) {
    $$('.gj li').forEach((l) => gsap.from(l.querySelector('.crop'), { y: 90, opacity: 0, duration: 1.1, scrollTrigger: { trigger: l, start: 'top 80%' } }));
    $$('.gb,.gbl').forEach((b) => gsap.from(b.children, { flexGrow: 1, opacity: 0, stagger: 0.05, duration: 0.9, clearProps: 'opacity', scrollTrigger: { trigger: b, start: 'top 88%' } }));
  }
  $$('details').forEach((d) => d.addEventListener('toggle', () => ScrollTrigger.refresh()));
}
