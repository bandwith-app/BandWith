// @ts-nocheck
// The motion of the pages that answer a search: the pads on the first screen, the headlines, the blocks drawn to scale.
import { gsap, ScrollTrigger, $$, still, splitHeads, menu, heroPads, heroIn } from './kit';

const PADS = {
  'band-management-app': [['Load-in', '4:30'], ['Songs', '18'], ['Lineup', '5 of 5'], ['Saturday', 'Hudson', 'Valley', 'Wedding', '~Glenwood', '~Manor'], ['Quote', '$3,600'], ['Deposit', 'Paid'], ['Your fee', '$400'], ['', '@ck']],
  compare: [['', '@cal'], ['', '@note'], ['', '@cash'], ['Plans', '$0', 'Pro', '~Bandleader'], ['', '@people'], ['', '@doc'], ['', '@chat'], ['', '@ck']],
  'compare-bandhelper': [['', '@cal'], ['Quote', 'Sent'], ['', '@people'], ['Live', 'Valerie', '~My Girl', '~Sir Duke'], ['', '@mic'], ['Tempo', '104'], ['', '@cash'], ['', '@ck']],
  'split-band-pay': [['Leo', '$396'], ['Sara', '$396'], ['Nico', '$396'], ['After the show', 'Leo paid', 'Sara paid', 'Nico paid', '~Tom', '~Lena'], ['Tom', '$396'], ['Lena', '$396'], ['', '@cash'], ['PAID', '3']],
  'stage-plot-maker': [['Drums', '4 ch'], ['Bass', 'DI'], ['Keys', 'L/R'], ['Input list', 'Kick', 'Snare', 'OH L', '~OH R', '~Bass'], ['Lead vox', 'Beta 58'], ['Wedge', '1'], ['Stage', '24 ft'], ['', '@mic']],
  'free-tools': [['Set 1', '11 songs'], ['', '@doc'], ['Key', 'Em'], ['Templates', 'Contract', 'Rider', '~Invoice'], ['Channels', '10'], ['Deposit', '$600'], ['', '@mic'], ['', '@ck']],
  guides: [['1 hour', '12'], ['', '@note'], ['Leo', '$396'], ['First gig', 'People', 'Songs', 'Name', '~Stage'], ['Key', 'A'], ['', '@cash'], ['', '@people'], ['', '@ck']],
  templates: [['Contract', 'Signed'], ['', '@doc'], ['Deposit', '$600'], ['Templates', 'Contract', 'Rider', '~Invoice'], ['', '@mic'], ['Invoice', '001'], ['', '@cash'], ['', '@ck']],
  'tech-rider': [['Load-in', '3:00'], ['Kick', 'Beta 52'], ['', '@mic'], ['We bring', 'Drums', 'Bass amp', 'Keys', '~Cables'], ['Monitors', '5'], ['Channels', '10'], ['', '@people'], ['', '@doc']],
  'band-contract': [['Fee', '$2,400'], ['Deposit', '$600'], ['', '@cal'], ['Agreement', 'Date', 'Times', 'Fee', '~Deposit'], ['', '@people'], ['Balance', '$1,800'], ['', '@doc'], ['', '@ck']],
  'band-invoice': [['Invoice', '001'], ['Total', '$2,400'], ['', '@cash'], ['To pay', '3 sets', 'Lights', '~Deposit', '~Balance'], ['Deposit', '$600'], ['Balance', '$1,800'], ['', '@cal'], ['', '@doc']],
  'start-a-band': [['Drums', 'Nico'], ['Songs', '10'], ['', '@cal'], ['First gig', 'People', 'Songs', 'Name', '~Stage'], ['Bass', 'Leo'], ['', '@mic'], ['', '@people'], ['', '@ck']],
  'compare-onsong': [['', '@note'], ['Quote', 'Sent'], ['', '@people'], ['Live', 'Valerie', '~My Girl', '~Sir Duke'], ['', '@cal'], ['Key', 'Eb'], ['', '@cash'], ['', '@ck']],
  'bring-your-band': [['Songs', '18'], ['Length', '3:35'], ['', '@note'], ['Second set', 'September', 'Superstition', 'Valerie', '~My Girl', '~Sir Duke'], ['Key', 'Eb'], ['', '@doc'], ['Tempo', '104'], ['', '@ck']],
  'setlist-maker': [['Set 1', '11 songs'], ['To spare', '0:48'], ['Encore', '1'], ['Set 1', 'Borrowed Amp', 'Exit 14', '~Slow Ferry Home'], ['Key', 'Em'], ['Tempo', '118'], ['', '@mic'], ['', '@note']],
  'whats-new': [['Load-in', '4:30'], ['', '@note'], ['Key', 'Eb'], ['Live', 'Exit 14', '~Borrowed Amp', '~Slow Ferry Home'], ['', '@cal'], ['Version', '2.2'], ['', '@cash'], ['', '@ck']],
  'sheet-music-app': [['', '@note'], ['Pages', '3'], ['Key', 'Eb'], ['Tonight', 'Exit 14', 'Borrowed Amp', '~Slow Ferry Home'], ['', '@doc'], ['Verse', '2'], ['', '@mic'], ['', '@ck']],
  'transpose-a-song': [['Key', 'G'], ['Up', '2'], ['Key', 'A'], ['Chords', 'A', 'E', 'F#m', '~D'], ['Capo', '2'], ['', '@note'], ['', '@mic'], ['', '@ck']],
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
