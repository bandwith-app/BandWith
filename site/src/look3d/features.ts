// @ts-nocheck
import { gsap, ScrollTrigger, $, $$, still, small, clamp, splitHeads, menu, heroPads, heroIn, fonts, press, lenis } from './kit';
const slug = document.body.dataset.slug;

const PADS = {
  'calendar-gigs': [['Load-in', '3:00'], ['Check', '4:30'], ['Show', '8:30'], ['Saturday', 'Hudson', 'Valley', 'Wedding', '~Glenwood', '~Manor'], ['Lineup', '5 of 5'], ['Songs', '18'], ['Ready', '5 of 6'], ['NOV', '21']],
  'quotes-contracts': [['Quote', 'Sent'], ['Client', 'Viewed'], ['Deposit', '$960'], ['The quote', 'Five-piece', 'Four hours', '~PA and', '~lights'], ['Total', '$3,600'], ['Answer', 'Yes'], ['Contract', 'Signed'], ['', '@ck']],
  money: [['Leo', '$300'], ['Sara', '$400'], ['Nico', '$400'], ['After the show', 'Leo paid', 'Sara paid', 'Nico paid', '~Tom', '~Lena'], ['Booked', '$13,200'], ['Collected', '$3,160'], ['Your fee', '$300'], ['PAID', '5']],
  'rehearsals-polls': [['Leo', 'Yes'], ['Sara', 'Yes'], ['Nico', 'Yes'], ['Songs to work on', 'September', 'Valerie', 'My Girl', '~Sir Duke'], ['Room', '7 PM'], ['Tom', 'Yes'], ['Voted', '5 of 5'], ['DEC', '10']],
  people: [['Bass', 'Leo'], ['Vocals', 'Sara'], ['Drums', 'Nico'], ['Keys', '~Lena', '~can’t', 'Ivo can'], ['Guitar', 'Tom'], ['Gear', '16 items'], ['Asked', 'Ivo M.'], ['', '@keys']],
  chat: [['Leo', 'Read'], ['Sara', 'Read'], ['Nico', 'Read'], ['Event chat', 'Load-in', 'is at 3', '~Park at', '~the back'], ['Unread', '2'], ['Tom', 'Read'], ['Lena', 'Read'], ['', '@chat']],
  songs: [['Key', 'Eb'], ['Tempo', '104'], ['Length', '3:35'], ['Second set', 'September', 'Superstition', 'Valerie', '~My Girl', '~Sir Duke'], ['Songs', '83'], ['Setlist', 'D +2'], ['Your key', 'F'], ['', '@note']],
  stage: [['Leo', 'Leads'], ['Sara', 'Follows'], ['Nico', 'Follows'], ['Now', 'Valerie', '~My Girl', '~Sir Duke'], ['Tempo', '100'], ['Tom', 'Follows'], ['Lena', 'Follows'], ['BAR', '1']],
  'stage-plot-rider': [['Inputs', '13'], ['Wedges', '4'], ['Power', '2'], ['Venue brings', 'PA', 'Mixer', 'Wedges', '~Drum riser'], ['Stage', '24 × 16'], ['Rider', 'v3'], ['Venue', 'Got it'], ['', '@grid']],
  privacy: [['Admin', 'All of it'], ['Member', 'Own part'], ['Sub', 'One gig'], ['Never sent', 'Others’', 'fees', '~Client', '~details'], ['Own fee', '$400'], ['Address', 'On a yes'], ['Export', 'Yours'], ['', '@lock']],
  devices: [['Phone', '1 pane'], ['Tablet', '2 panes'], ['Browser', '2 panes'], ['No signal', 'Setlist', 'Lyrics', 'Times', '~Still there'], ['Dual', '2 pages'], ['Account', 'One'], ['Data', 'Same'], ['', '@phone']]
};

/* steps: the phone shows the screen, then the part you are reading about comes forward */
function flow() {
  const li = $$('.flow ol>li'), dv = $('#fdev .dv'), dev = $('#fdev'), lens = $('#lens'); if (!li.length) return; let cur = -1;
  const show = (i, dir = 1) => { if (i === cur) return; cur = i; li.forEach((l, k) => l.classList.toggle('on', k === i)); const l = li[i], [t, b] = l.dataset.r.split(',').map(Number), src = `/shots/${l.dataset.shot}@phone.webp`;
    const n = document.createElement('div'); n.className = 'sw1'; n.style.background = l.dataset.top; n.innerHTML = `<img src="${src}" alt="">`; const old = [...dv.children]; dv.append(n);
    const h = b - t; lens.innerHTML = `<div style="background-image:url(${src});background-size:100% ${100 / h}%;background-position:0 ${h >= 1 ? 0 : t / (1 - h) * 100}%"></div>`; lens.style.setProperty('--t', t); lens.style.setProperty('--h', h);
    if (still || (old.length && old[0].firstChild?.getAttribute('src') === src)) { old.forEach(o => o.remove()); } else if (old.length) { gsap.fromTo(n, { yPercent: 100 * dir }, { yPercent: 0, duration: .7 }); old.forEach(o => gsap.to(o, { yPercent: -30 * dir, duration: .7, overwrite: true, onComplete: () => o.remove() })); }
    gsap.killTweensOf([lens, dv]); if (still) return; gsap.fromTo(lens, { autoAlpha: 0, x: 0, scale: 1 }, { autoAlpha: 1, duration: .01, delay: .62 }); gsap.to(lens, { x: () => -dev.offsetWidth * .2, scale: 1.22, duration: .9, delay: .66, ease: 'back.out(1.200)' }); gsap.to(dv, { '--dim': .55, duration: .6, delay: .66 }); gsap.set(dv, { '--dim': 0 }); };
  show(0);
  ScrollTrigger.create({ trigger: '.flow', start: 'top top', end: 'bottom bottom', onUpdate: s => { if (!small()) show(Math.min(li.length - 1, Math.floor(s.progress * li.length)), s.direction); } });
  li.forEach((l, i) => $('.stp', l).onclick = () => { if (small()) return; const f = $('.flow'), y = f.offsetTop + (f.offsetHeight - innerHeight) * (i + .5) / li.length; lenis ? lenis.scrollTo(y, { duration: .8 }) : scrollTo(0, y); });
  // on a phone the steps are cards that stack as you go
  if (!still && small()) li.slice(0, -1).forEach((l, i) => gsap.to(l, { scale: .93 + i * .015, transformOrigin: '50% 0', ease: 'none', scrollTrigger: { trigger: li[i + 1], start: 'top 85%', end: 'top 20%', scrub: true } }));
}

function roles() { const tb = $('.rol table'), bt = $$('.rol .seg button'); bt.forEach((b, i) => b.onclick = () => { if (+tb.dataset.role === i) return; press(bt, i); const old = tb.dataset.role; tb.dataset.role = i; if (still) return; $$('tr', tb).forEach((r, k) => { const o = $(`td[data-k="${old}"] b`, r), n = $(`td[data-k="${i}"] b`, r); if (!n) return; if (o && o.textContent === n.textContent) return; gsap.fromTo(n, { yPercent: 105 }, { yPercent: 0, duration: .6, delay: k * .03 }); }); }); }

export async function start(frame) {
  menu(frame); splitHeads(); heroIn(); flow(); roles(); heroPads([PADS[slug]]);
  if (!still) { $$('.feat').forEach(f => { gsap.from($('.fu', f), { y: 120, opacity: 0, duration: 1.2, scrollTrigger: { trigger: f, start: 'top 80%' } }); gsap.from($$('.fx>*', f), { y: 40, opacity: 0, stagger: .08, scrollTrigger: { trigger: f, start: 'top 72%' } }); });
    $$('.spec dl>div').forEach(d => gsap.from(d, { '--w': 0, duration: 1, scrollTrigger: { trigger: d, start: 'top 92%' } })); gsap.from('.rol tr', { opacity: 0, y: 24, stagger: .04, clearProps: 'all', scrollTrigger: { trigger: '.rol table', start: 'top 85%' } }); }
  $$('details').forEach(d => d.addEventListener('toggle', () => ScrollTrigger.refresh()));
  await fonts(); ScrollTrigger.refresh();
}
