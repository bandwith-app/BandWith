// @ts-nocheck
// Agencies (/agencies/): a design preview, nothing of it is in the app yet. Every block below is one section of
// content/agencies.ts. Acts, clients, dates and money are examples; the form sends nothing.
import { gsap, ScrollTrigger, $, $$, still, small, clamp, lenis, splitHeads, menu, fonts, heroPads, heroIn, swap, press } from './kit';
import { LANG, t as tr } from '../i18n/runtime';
import { D27 } from './preview-dates';
// A word that already means something else in the site's dictionaries ("Free" is a plan's name, "Busy", "On hold", "Done")
// keeps its English here and gets its own key for Italian and Spanish.
const L = (en, key) => LANG === 'en' ? en : tr(key), FREE = L('Free', 'Is free'), HOLD = L('On hold', 'Date on hold'), MON = { it: { JUN: 'GIU' }, es: { APR: 'ABR' } }, mo = m => MON[LANG]?.[m] || m;

export async function start(frame) {
if (small()) $$('[data-split] br').forEach(b => b.remove()); // a phone breaks the headlines by itself
await fonts(); menu(frame); heroIn(); splitHeads();
heroPads([
  [['Acts', '24'], [L('Free', 'Free acts'), '3'], [HOLD, '5'], ['Jun 19', 'Brightwater', 'Velvet Room', 'DJ Marisol', '~Busy: 2'], ['To collect', '$12,250'], ['Confirmed', '11 gigs'], ['Tonight', '2 live'], [mo('JUN'), '19']],
  [['Offer', '$14,500'], ['Seen', '2 h ago'], ['Contract', 'Signed'], ['Tonight', '8 on stage', '5 on stage', '~On time'], ['Deposit', '$6,750'], ['Setlist', L('Ready', 'The setlist is ready')], ['Act paid', '$9,000'], ['', '@cash']],
  [['Planner', 'Ella B.'], ['Events', '9'], ['Won', '7 of 8'], ['Proposal', 'Velvet Room', 'Gold Coast', 'Standards', '~Apr 24'], ['Requests', '3'], ['Hold ends', 'Thu'], ['Avails', '38 s'], [mo('APR'), '24']],
]);

const money = n => '$' + Math.round(n).toLocaleString('en-US'), wait = s => new Promise(r => setTimeout(r, still ? 0 : s * 1000));
const seen = (el, fn, m = '0px 0px -30% 0px') => { const o = new IntersectionObserver(e => { if (e[0].isIntersecting) { o.disconnect(); fn(); } }, { rootMargin: m }); o.observe(el); };
const inView = (el, fn) => new IntersectionObserver(e => fn(e[0].isIntersecting)).observe(el);

/* ---------- avails: answers arrive, then the hold goes out ---------- */
{
  const A = [['The Brightwater Band', '8 piece, 9 mi', 11000], ['Velvet Room Jazz', '5 piece, 27 mi', 13500], ['DJ Marisol', 'DJ + MC, 34 mi', 2200, 1], ['Night Shift NYC', '10 piece, 24 mi', 9000], ['Hudson String Quartet', '4 piece, 38 mi', 1800, 1], ['Gold Coast Revue', '7 piece, 12 mi', 8200], ['Uptown Brass', '4 piece, 31 mi', 2400, 1]];
  const DAY = [['b', 'f', 'b', 'f', 'w', 'h', 'b'], ['f', 'f', 'f', 'h', 'w', 'b', 'b'], ['f', 'h', 'f', 'f', 'f', 'b', 'w']], HOW = { f: [FREE, 'From its calendar, instantly', 'By link, 3 min ago'], h: [HOLD, 'Held for someone else first', 'Held for someone else first'], b: [L('Busy', 'Is busy'), 'From its calendar, no details', 'By link, 6 min ago'], w: ['Waiting', 'Text sent, not opened', 'Text sent, not opened'] };
  const ul = $('#avl'), btn = $('#avh'), n = $('#avn'), txt = $('#avp'), seg = $$('#avails .seg button'); let day = 1, run = 0, pick = new Set(), done = false;
  ul.innerHTML = A.map((a, i) => `<li><button type="button" data-i="${i}" aria-pressed="false"><span class="ag-ck"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5 10 17.5 19.5 7"/></svg></span><span class="ag-nm"><b>${a[0]}</b><small></small></span><span class="ag-st"></span></button></li>`).join(''); const row = $$('button', ul);
  const free = () => DAY[day].map((s, i) => s === 'f' ? i : -1).filter(i => i >= 0);
  const label = () => { const c = pick.size; btn.disabled = !c && !done; btn.firstElementChild.textContent = done ? 'Start over' : c ? `Send the hold to ${c}` : 'Pick an act'; };
  const show = i => { const s = DAY[day][i], h = HOW[s], r = row[i]; r.dataset.s = s; $('small', r).textContent = h[A[i][3] ? 2 : 1]; $('.ag-st', r).textContent = h[0]; r.disabled = s !== 'f'; if (s === 'f' && pick.size < 2) pick.add(i); r.setAttribute('aria-pressed', pick.has(i)); };
  const ask = async () => { const id = ++run; pick.clear(); done = false; n.textContent = '0'; txt.textContent = `Asking ${A.length} acts.`; label(); btn.disabled = true; row.forEach((r, i) => { r.dataset.s = 'q'; r.disabled = true; r.setAttribute('aria-pressed', false); $('small', r).textContent = A[i][1]; $('.ag-st', r).innerHTML = '<u></u><u></u><u></u>'; });
    let c = 0; for (const i of [0, 3, 5, 1, 2, 6, 4]) { await wait(i === 0 ? .5 : A[i][3] ? .55 : .26); if (id !== run) return; show(i); if (DAY[day][i] === 'f') { n.textContent = ++c; if (!still) gsap.fromTo(n, { yPercent: 30, opacity: .2 }, { yPercent: 0, opacity: 1, duration: .5 }); } }
    txt.textContent = 'Tick the ones you like. First to hold gets the date.'; label(); };
  const hold = async () => { const id = ++run, go = [...pick], win = go[0]; btn.disabled = true; btn.firstElementChild.textContent = 'Asking them'; row.forEach(r => r.disabled = true); txt.textContent = 'The question is on their phones.'; go.forEach(i => { row[i].dataset.s = 's'; $('.ag-st', row[i]).textContent = L('Asked', 'Asked (the act)'); });
    await wait(1.7); if (id !== run) return; row[win].dataset.s = 'y'; $('.ag-st', row[win]).textContent = 'Holding'; $('small', row[win]).textContent = 'Said yes. Yours until Thursday.';
    await wait(.7); if (id !== run) return; go.slice(1).forEach(i => { row[i].dataset.s = 'b'; row[i].setAttribute('aria-pressed', false); $('.ag-st', row[i]).textContent = 'Let go'; $('small', row[i]).textContent = 'Told at once that the date is taken'; }); txt.textContent = `${A[win][0]} holds ${seg[day].textContent}. Now you can send the offer.`; done = true; label(); };
  row.forEach((r, i) => r.onclick = () => { pick.has(i) ? pick.delete(i) : pick.add(i); r.setAttribute('aria-pressed', pick.has(i)); label(); });
  seg.forEach((b, i) => b.onclick = () => { day = i; press(seg, i); ask(); }); btn.onclick = () => done ? ask() : hold(); A.forEach((_, i) => show(i)); label(); txt.textContent = 'Tick the ones you like. First to hold gets the date.'; if (!still) seen($('.ag-board'), ask);
}

/* ---------- one deal across the board: the lime card stays, the stages pass under it ---------- */
if (!small() && !still && innerHeight > 560) {
  const sec = $('#deals'), track = $('#track'), fly = $('#fly'), lanes = $$('.ag-lane', track), cards = $$('.ag-slot .ag-card', track), bars = $$('#deals .ag-prog i'), win = $('#deals .ag-win'), dtx = $('#dtx'); sec.classList.add('pin'); let k = 0;
  const set = i => { if (i === k) return; const dir = i > k ? 1 : -1; k = i; const l = lanes[i]; fly.classList.toggle('dn', i === 5);
    const a = [...fly.children], b = [...cards[i].children]; a.forEach((e, j) => { if (j && e.innerHTML !== b[j].innerHTML) { e.innerHTML = b[j].innerHTML; gsap.fromTo(e, { y: 14 * dir, opacity: 0 }, { y: 0, opacity: 1, duration: .5, delay: j * .04, overwrite: true }); } });
    const t = $('.ag-lt', l); dtx.innerHTML = `<b>${$('b', t).textContent}</b> <span>${$('p', t).textContent}</span>`; gsap.fromTo(dtx, { opacity: 0, y: 12 * dir }, { opacity: 1, y: 0, duration: .5, overwrite: true }); };
  // the track rests on every stage: the steps of the scroll are eased, not linear
  let w = 0, span = 0; const size = () => { w = lanes[1].offsetLeft - lanes[0].offsetLeft; span = Math.max(0, innerWidth - lanes[0].offsetLeft * 2 - lanes[0].offsetWidth); win.style.setProperty('--ft', $('.ag-slot', lanes[0]).offsetTop + lanes[0].offsetTop + 'px'); }; size(); $$('.ag-slot', track).forEach(s => { s.style.position = 'static'; });
  const ease = p => { const s = p * 5, i = Math.floor(s), f = s - i; const g = clamp((f - .3) / .4); return i + g * g * (3 - 2 * g); };
  ScrollTrigger.create({ trigger: sec, start: 'top top', end: 'bottom bottom', onRefresh: size, onUpdate: s => { const p = ease(s.progress), x = p / 5 * span; gsap.set(track, { x: x - p * w }); gsap.set(fly, { x }); set(Math.round(p)); lanes.forEach((l, i) => l.classList.toggle('on', i === Math.round(p))); bars.forEach((b, i) => b.style.setProperty('--p', clamp(s.progress * 6 - i))); } }); lanes[0].classList.add('on');
}

/* ---------- the whole office ---------- */
{
  const tabs = $$('.ag-tabs button'), box = $('.ag-scr'), line = $('#dkl'); let k = 0, auto = !still, on = false; const go = i => { if (i === k) return; const d = i > k ? 1 : -1; k = i; press(tabs, i); const b = tabs[i]; swap(box, `<img src="/shots/agencies/${b.dataset.n}@web.webp" alt="${b.textContent}" decoding="async" width="1800" height="1125">`, d); line.textContent = b.dataset.t; const p = b.parentElement; p.scrollTo({ left: b.offsetLeft - p.clientWidth / 2 + b.offsetWidth / 2, behavior: still ? 'auto' : 'smooth' }); };
  tabs.forEach((b, i) => b.onclick = () => { auto = false; go(i); }); inView($('#dkd'), v => { on = v; if (v) tabs.forEach(b => { new Image().src = `/shots/agencies/${b.dataset.n}@web.webp`; }); }); if (!still) setInterval(() => auto && on && !document.hidden && go((k + 1) % tabs.length), 4200);
}

/* ---------- proposal ---------- */
{
  const L = $$('.ag-act'), open = i => L.forEach((a, k) => { a.classList.toggle('on', k === i); $('.ag-ab', a).setAttribute('aria-expanded', k === i); $('.ag-ax', a).inert = k !== i; });
  const reset = () => L.forEach(a => { a.classList.remove('held'); $('.ag-pick span', a).textContent = 'Hold April 24'; }); open(0);
  L.forEach((a, i) => { $('.ag-ab', a).onclick = () => open(i); $('.ag-pick', a).onclick = () => { const was = a.classList.contains('held'); reset(); if (!was) { a.classList.add('held'); $('.ag-pick span', a).textContent = `April 24 is held`; } }; });
}

/* ---------- phones with a long page scroll by themselves, and stop where no line is cut ---------- */
const roll = img => { const st = img.dataset.stops?.split(',').map(Number); if (!st || still) return; let k = 0, on = false; inView(img.closest('.dv'), v => { on = v; }); setInterval(() => { if (!on || document.hidden || !img.isConnected) return; k = (k + 1) % st.length; gsap.to(img, { yPercent: -st[k], duration: k ? 1.5 : .9, ease: 'power3.inOut' }); }, 3600); };
$$('#main img[data-stops]').forEach(roll);

/* ---------- music: a song flies from the couple to the set ---------- */
{
  const want = $$('#want button'), set = $('#set'), n = $('#setn'), no = $('#nope'), x = $('#setx'); const count = () => { const c = set.children.length; n.textContent = c + (c === 1 ? ' song' : ' songs'); };
  const put = (b, fast) => { const on = b.getAttribute('aria-pressed') === 'true', k = b.dataset.k; b.setAttribute('aria-pressed', !on); if (on) { $(`[data-k="${k}"]`, set)?.remove(); return count(); }
    const li = document.createElement('li'), learn = k === '2'; li.dataset.k = k; li.innerHTML = `<span><b>${$('b', b).textContent}</b><small>${$('small', b).textContent}</small></span><em class="${learn ? 'le' : 'co'}">${learn ? 'To learn' : 'Couple'}</em>`; set.append(li); count(); if (still || fast) return;
    const f = $('b', b).getBoundingClientRect(), t = $('b', li).getBoundingClientRect(), g = document.createElement('span'); g.className = 'ag-ghost'; g.textContent = $('b', b).textContent; document.body.append(g); gsap.set(g, { x: f.left, y: f.top + scrollY }); li.style.visibility = 'hidden';
    const s = parseFloat(getComputedStyle($('b', li)).fontSize) / parseFloat(getComputedStyle($('b', b)).fontSize); g.style.fontSize = getComputedStyle($('b', b)).fontSize; gsap.timeline({ onComplete: () => { g.remove(); li.style.visibility = ''; gsap.from(li, { backgroundColor: '#d5fb46', duration: .9, clearProps: 'backgroundColor' }); } }).to(g, { x: t.left, duration: .75, ease: 'power3.inOut' }, 0).to(g, { y: t.top + scrollY, duration: .75, ease: 'back.in(1.2)' }, 0).to(g, { scale: s, duration: .75, ease: 'power3.inOut' }, 0); };
  want.forEach(b => b.onclick = () => put(b)); no.onclick = () => { const v = no.getAttribute('aria-pressed') !== 'true'; no.setAttribute('aria-pressed', v); x.classList.toggle('on', v); };
  if (still) { want.slice(0, 4).forEach(b => put(b, 1)); no.click(); } else seen($('.ag-set'), async () => { for (const i of [0, 1, 2]) { if (want[i].getAttribute('aria-pressed') === 'false') put(want[i]); await wait(.85); } if (no.getAttribute('aria-pressed') === 'false') no.click(); });
}

/* ---------- money: three tanks, three ways to fill them, the same end ---------- */
{
  const T = { c: $('.ag-tank.tc'), a: $('.ag-tank.ta'), b: $('.ag-tank.tb') }, FULL = 13500, box = $('#tanks'), chip = $('#chip'), steps = $$('#steps li'), seg = $$('.ag-who button'); let v = { c: FULL, a: 0, b: 0 }, run = 0;
  const M = [[['c', 'a', 6750, 'Sep 14', 'The couple pays you the deposit'], ['c', 'a', 6750, 'Dec 1', 'The couple pays you the balance'], ['a', 'b', 9000, 'Dec 12', 'You pay the band, a week after the gig']],
    [['c', 'b', 6750, 'Sep 14', 'The couple pays the band the deposit'], ['c', 'b', 6750, 'Dec 1', 'The couple pays the band the balance'], ['b', 'a', 4500, 'Dec 12', 'The band pays your commission']],
    [['c', 'a', 6750, 'Sep 14', 'The deposit comes to you'], ['c', 'b', 6750, 'Dec 5', 'The balance goes to the band on the night'], ['a', 'b', 2250, 'Dec 12', 'You send the band what is left']]];
  const draw = () => Object.entries(T).forEach(([k, e]) => { const p = v[k] / FULL; $('i', e).style.transform = `scaleY(${p})`; const b = $('b', e); b.textContent = money(v[k]); b.style.setProperty('--y', p); e.classList.toggle('lo', p < .16); });
  const mid = e => { const r = $('.ag-tb', e).getBoundingClientRect(), o = box.getBoundingClientRect(); return [r.left - o.left + r.width / 2, r.top - o.top + r.height / 2]; };
  const play = async m => { const id = ++run; gsap.killTweensOf([v, chip]); gsap.set(chip, { opacity: 0 }); press(seg, m); M[m].forEach((s, i) => { steps[i].className = ''; steps[i].innerHTML = `<span>${s[3]}</span><b>${s[4]}</b><em>${money(s[2])}</em>`; });
    if (still) { v = { c: 0, a: 4500, b: 9000 }; steps.forEach(s => s.className = 'on'); return draw(); }
    await new Promise(r => gsap.to(v, { c: FULL, a: 0, b: 0, duration: .5, ease: 'power2.out', onUpdate: draw, onComplete: r, onInterrupt: r })); if (id !== run) return;
    for (let i = 0; i < 3; i++) { await wait(i ? .7 : .25); if (id !== run) return; const [f, t, n] = M[m][i], a = mid(T[f]), b = mid(T[t]); steps[i].className = 'on'; chip.textContent = money(n); gsap.timeline().set(chip, { x: a[0], y: a[1], xPercent: -50, yPercent: -50, scale: .6, opacity: 0 }).to(chip, { opacity: 1, scale: 1, duration: .3 }).to(chip, { x: b[0], duration: .95, ease: 'power2.inOut' }, .2).to(chip, { y: a[1] - box.offsetHeight * .2, duration: .475, ease: 'power2.out' }, .2).to(chip, { y: b[1], duration: .475, ease: 'power2.in' }, .675).to(chip, { opacity: 0, scale: .6, duration: .25 }, 1.15);
      gsap.to(v, { [f]: v[f] - n, duration: .6, delay: .1, ease: 'power2.inOut', onUpdate: draw }); await wait(.95); if (id !== run) return; await new Promise(r => gsap.to(v, { [t]: v[t] + n, duration: .7, onUpdate: draw, onComplete: r, onInterrupt: r })); if (id !== run) return; } };
  seg.forEach((b, i) => b.onclick = () => play(i)); draw(); still ? play(0) : (M[0].forEach((s, i) => { steps[i].innerHTML = `<span>${s[3]}</span><b>${s[4]}</b><em>${money(s[2])}</em>`; }), seen(box, () => play(0)));
}

/* ---------- the live night: one clock moves everything ---------- */
{
  const G = [{ ev: [[986, '4:26', 'Arrived'], [1022, '5:02', 'Soundcheck'], [1080, '6:00', 'Cocktails'], [1161, '7:21', 'First dance'], [1260, '9:00', 'Set 2'], [1380, '11:00', 'End']], st: [[960, 'On the road'], [986, 'Loading in'], [1022, 'Soundcheck'], [1042, 'Ready'], [1080, 'Playing cocktails'], [1161, 'First dance, At Last'], [1166, 'Set 1'], [1215, 'Dinner break'], [1260, 'Set 2'], [1380, 'Overtime, 30 min'], [1410, 'Done']] },
    { ev: [[1032, '5:12', 'Arrived'], [1140, '7:00', 'Set 1'], [1205, '8:05', 'Break'], [1230, '8:30', 'Set 2'], [1320, '10:00', 'End']], st: [[960, 'Due at 5:00'], [1020, 'Late'], [1032, 'Loading in'], [1080, 'Ready'], [1140, 'Set 1'], [1205, 'Break'], [1230, 'Set 2, song 4 of 12'], [1320, 'Done']] }];
  const LOG = [[960, 'Two gigs tonight. Nobody has arrived yet.'], [986, 'Brightwater is at the service dock.'], [1020, 'Velvet Room is late. Traffic on the LIE.'], [1032, 'Velvet Room arrived, 12 minutes late.'], [1080, 'Brightwater started cocktails on time.'], [1140, 'Velvet Room is on stage.'], [1161, 'First dance at the Garden City.'], [1220, 'The couple said yes to 30 more minutes.'], [1260, 'Dance floor open at the Garden City.'], [1320, 'Velvet Room is done. On time.'], [1380, 'Overtime started. It goes on the final invoice.'], [1410, 'Everyone is done. Invoices go out Sunday at 9.']];
  const gigs = $$('.ag-gig'), rng = $('#rng'), clk = $('#clk'), log = $('#log'), A0 = 960, A1 = 1440; let lg = -1; gigs.forEach((g, i) => { $('.ag-line', g).insertAdjacentHTML('beforeend', G[i].ev.map((e, j) => `<span class="ag-ev${j % 2 ? ' od' : ''}" style="left:${(e[0] - A0) / (A1 - A0) * 100}%" data-t="${e[0]}"><u></u><b>${e[1]}</b><small>${e[2]}</small></span>`).join('')); });
  const last = (l, t) => { let k = 0; l.forEach((x, i) => { if (t >= x[0]) k = i; }); return k; };
  const at = t => { t = Math.round(t); const h = Math.floor(t / 60); clk.innerHTML = `<b>${t >= 1440 ? 12 : h - 12}:${String(t % 60).padStart(2, '0')}</b><span>${t >= 1440 ? 'AM' : 'PM'}</span>`; rng.value = t; rng.style.setProperty('--p', (t - A0) / (A1 - A0)); rng.setAttribute('aria-valuetext', clk.textContent);
    gigs.forEach((g, i) => { const s = G[i].st[last(G[i].st, t)][1]; const n = $('.ag-now', g); if (n.dataset.s !== s) { n.dataset.s = s; n.textContent = s === 'Done' ? L('Done', 'The gig is done') : s; if (!still) gsap.fromTo(n, { yPercent: 40, opacity: 0 }, { yPercent: 0, opacity: 1, duration: .45, overwrite: true }); } g.classList.toggle('late', s === 'Late'); g.classList.toggle('live', /Set|dance|Playing|Overtime/.test(s)); g.classList.toggle('done', s === 'Done'); $('.ag-fill', g).style.transform = `scaleX(${(Math.min(t, i ? 1320 : 1410) - A0) / (A1 - A0)})`; $$('.ag-ev', g).forEach(e => e.classList.toggle('on', t >= +e.dataset.t)); });
    const k = last(LOG, t); if (k !== lg) { lg = k; log.textContent = LOG[k][1]; if (!still) gsap.fromTo(log, { y: 18, opacity: 0 }, { y: 0, opacity: 1, duration: .5, overwrite: true }); } };
  const sec = $('#tonight'); at(1247);
  if (!still && !small() && innerHeight > 560) { sec.classList.add('pin'); const st = ScrollTrigger.create({ trigger: sec, start: 'top top', end: 'bottom bottom', onUpdate: s => at(A0 + clamp(s.progress * 1.06) * (A1 - A0)) }); at(A0); rng.oninput = () => { const y = st.start + (rng.value - A0) / (A1 - A0) / 1.06 * (st.end - st.start); lenis ? lenis.scrollTo(y, { immediate: true }) : scrollTo(0, y); }; }
  else { let tw; rng.oninput = () => { tw?.kill(); at(+rng.value); }; if (!still) { at(A0); seen($('.ag-gigs'), () => { const v = { t: A0 }; tw = gsap.to(v, { t: 1247, duration: 11, ease: 'none', onUpdate: () => at(v.t) }); }); rng.addEventListener('pointerdown', () => tw?.kill()); } }
}

/* ---------- what the band shares ---------- */
{
  const seg = $$('.ag-ctl .seg button'), sw = $$('.ag-sw'), see = $('#see'); let av = 1; const on = i => sw[i].getAttribute('aria-pressed') === 'true';
  const rows = () => [[D27.jun19, ['Not shared', FREE, 'Free, no other holds'][av], av > 0], ['Do they play “At Last”?', on(0) ? 'Yes, in Bb' : 'Not shared', on(0)], ['Ready for Dec 5', on(1) ? 'Lineup and setlist' : 'Not shared', on(1)], ['Stage plot', on(2) ? 'Version 3' : 'Not shared', on(2)], ['On the night', on(3) ? 'Set 2, song 4' : 'Not shared', on(3)]];
  see.innerHTML = rows().map(() => '<li><span></span><b></b></li>').join(''); const li = [...see.children]; const draw = () => rows().forEach((r, i) => { const b = $('b', li[i]); $('span', li[i]).textContent = r[0]; li[i].classList.toggle('off', !r[2]); if (b.dataset.v !== r[1]) { b.dataset.v = r[1]; b.textContent = r[1]; if (!still) gsap.fromTo(b, { yPercent: 60, opacity: 0 }, { yPercent: 0, opacity: 1, duration: .5 }); } });
  seg.forEach((b, i) => b.onclick = () => { av = i; press(seg, i); draw(); }); sw.forEach(b => b.onclick = () => { b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true'); draw(); }); draw();
  const side = $$('#rside button'), row = $('#row'), F = $$('figure', row); side.forEach((b, i) => b.onclick = () => { press(side, i); F.forEach(f => { f.hidden = +f.dataset.k !== i; }); row.scrollLeft = 0; if (!still) gsap.fromTo(F.filter(f => !f.hidden), { y: 60, opacity: 0 }, { y: 0, opacity: 1, stagger: .07, duration: .8, clearProps: 'all' }); ScrollTrigger.refresh(); });
  let sx = 0, sl = 0, d = false; row.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') return; d = true; sx = e.clientX; sl = row.scrollLeft; row.classList.add('dr'); }); addEventListener('pointermove', e => { if (d) row.scrollLeft = sl - (e.clientX - sx); }); addEventListener('pointerup', () => { d = false; row.classList.remove('dr'); });
}

/* ---------- signal ---------- */
{
  const b = $('#sig'), box = $('#offd .dv'), off = box.innerHTML, on = off.replace('offline@', 'online@').replace(/height="\d+"/, 'height="1923"').replace(/data-stops="[^"]+"/, 'data-stops="0,12.221"').replace(/alt="[^"]+"/, 'alt="Back online: the changes left by themselves"');
  b.onclick = () => { const v = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', v); $('b', b).textContent = v ? 'Back online' : 'No signal'; $('small', b).textContent = v ? 'Four changes left by themselves. One asks you.' : 'Tap to walk back to the car'; swap(box, v ? on : off, v ? 1 : -1); $$('img[data-stops]', box).slice(-1).forEach(roll); };
}

/* ---------- the form ---------- */
{
  const f = $('#form'), E = { name: 'Your name, so we know who is writing.', agency: 'The name of your agency.', email: 'We need an email to answer you.', bad: 'This email looks incomplete.', acts: 'Pick the closest one.' }, box = $('#tform'), ty = $('#thanks'); const fields = ['name', 'agency', 'email'];
  const err = (k, m) => { const i = k === 'acts' ? $('#f-acts') : f.elements[k]; $('#e-' + k).textContent = m; i.classList.toggle('bad', !!m); if (k === 'acts') return !m; m ? i.setAttribute('aria-invalid', 'true') : i.removeAttribute('aria-invalid'); i.setAttribute('aria-describedby', 'e-' + k); return !m; };
  const check = k => { if (k === 'acts') return err(k, f.elements.acts.value ? '' : E.acts); const v = f.elements[k].value.trim(); return err(k, !v ? E[k] : k === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? E.bad : ''); };
  fields.forEach(k => { const i = f.elements[k]; i.addEventListener('blur', () => i.value && check(k)); i.addEventListener('input', () => { i.classList.toggle('ok', !!i.value.trim() && (k !== 'email' || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(i.value.trim()))); if (i.classList.contains('bad')) check(k); }); }); $$('[name=acts]', f).forEach(r => r.addEventListener('change', () => check('acts')));
  const to = (e, up = 0) => { const y = Math.max(0, e.getBoundingClientRect().top + scrollY - up); lenis ? lenis.scrollTo(y, { duration: 1.1, force: true }) : scrollTo(0, y); };
  f.addEventListener('submit', e => { e.preventDefault(); const bad = [...fields, 'acts'].filter(k => !check(k)); if (bad.length) { const k = bad[0], t = k === 'acts' ? $('#f-acts') : f.elements[k].closest('.ag-f'); to(t, innerHeight * .25); (k === 'acts' ? $('[name=acts]', f) : f.elements[k]).focus({ preventScroll: true }); if (!still) gsap.fromTo(t, { x: -10 }, { x: 0, duration: .7, ease: 'elastic.out(1,.3)' }); return; }
    const v = k => f.elements[k].value.trim(), ev = $$('[name=events]:checked', f).map(x => x.nextElementSibling.textContent); $('#tyh').textContent = `Thanks, ${v('name').split(/\s+/)[0]}.`; $('#tyt').textContent = 'This is what we would read before writing back.';
    const dl = $('#tyd'); dl.textContent = ''; [['Agency', v('agency')], ['Email', v('email')], ['Acts', f.elements.acts.value], ['Events', ev.join(', ') || tr('You can tell us later')], ['Your week', v('message')]].forEach(([a, b]) => { if (!b) return; const d = document.createElement('div'), t = document.createElement('dt'), x = document.createElement('dd'); t.textContent = a; x.textContent = b; x.dataset.i18nSkip = ''; /* typed by the visitor, or already in the page's language */ d.append(t, x); dl.append(d); });
    // nothing leaves this page: the button opens the visitor's own email, with these answers in it
    $('#mailit').href = `mailto:ciao@bandwith.fun?subject=${encodeURIComponent('BandWith for agencies: ' + v('agency'))}&body=${encodeURIComponent($$('div', dl).map(d => `${d.firstChild.textContent}: ${d.lastChild.textContent}`).concat(v('name')).join('\n'))}`;
    box.hidden = true; ty.hidden = false; ScrollTrigger.refresh(); to($('#talk')); ty.focus({ preventScroll: true }); if (!still) gsap.from([...ty.children], { y: 50, opacity: 0, stagger: .08, duration: 1 }); });
  $('#again').onclick = () => { ty.hidden = true; box.hidden = false; ScrollTrigger.refresh(); to($('#talk')); f.elements.name.focus({ preventScroll: true }); };
  $$('.ag-sb button').forEach(b => b.onclick = () => { const r = $(`[name=acts][value="${b.dataset.acts}"]`, f); r.checked = true; check('acts'); to($('#talk')); setTimeout(() => f.elements.name.focus({ preventScroll: true }), still ? 0 : 1150); });
  // the way to the form is always there, until the form is
  const fl = $('#float'); let hero = true, talk = false; const set = () => { fl.classList.toggle('on', !hero && !talk); fl.tabIndex = !hero && !talk ? 0 : -1; };
  inView($('.hero .cta'), v => { hero = v; set(); }); new IntersectionObserver(e => { talk = e[0].isIntersecting || e[0].boundingClientRect.top < 0; set(); }, { rootMargin: '0px 0px -25% 0px' }).observe($('#talk'));
}

ScrollTrigger.refresh();
}
