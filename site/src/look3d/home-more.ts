// @ts-nocheck
// Home: the film with its chapters, and the 3D pads that open the app. The band's phones live on the app page.
import { CHAPTERS as CH, FILM_END as END, PADS as ORDER, PAD_SHOT as SHOT, allAbout } from '../content/homeData';
import { LANG, t as tr } from '../i18n/runtime';
const P = { pause: 'M8 5v14M16 5v14', play: 'M7 4.500v15l12-7.500z', loud: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4.200 4.200 0 0 1 0 6M18.300 6.200a8.200 8.200 0 0 1 0 11.600', mute: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5', full: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5' };
const svg = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[n]}"/></svg>`;

/* ---------- the same screen, a part each ---------- */
const SONGS = [
  { n: 'Ferry Lights', k: 'C', b: 120, ly: ['Ferry lights across the water', 'Staten Island fading slow', 'Every horn a little louder', 'Calling everyone I know'], ch: ['C', 'F', 'G', 'C'], note: 'Brushes until the chorus' },
  { n: 'Paper Boats', k: 'Em', b: 92, ly: ['Paper boats along the gutter', 'Summer rain on Grove Street', 'You said wait a little longer', 'So I waited on my feet'], ch: ['Em', 'C', 'G', 'D'], note: 'Stop on bar 16, then fill' },
  { n: 'Harbor Lights', k: 'A', b: 104, ly: ['Harbor lights are coming on', 'One by one, the way you do', 'All the boats are sleeping now', 'All of them but me and you'], ch: ['A', 'F#m', 'D', 'E'], note: 'Cowbell from the second verse' }
];
const BAND = [['Nico', 'Drums'], ['Sara', 'Vocals'], ['Leo', 'Leads the set'], ['Tom', 'Guitar'], ['Lena', 'Keys']];
const screen = (who, i) => { const s = SONGS[i], head = `<p class="lm"><span>0${i + 1}/10</span><span>${s.k}</span></p><h4>${s.n}</h4>`;
  if (who === 'Leo') return head + `<ul class="lset">${[0, 1, 2].map(k => `<li class="${k === i ? 'on' : ''}"><span>0${k + 1}</span>${SONGS[k].n}</li>`).join('')}<li><span>04</span>Valerie</li><li><span>05</span>Superstition</li><li><span>06</span>September</li></ul><div class="lbtn">Next</div>`;
  if (who === 'Sara') return head + `<p class="lm2">Verse</p><div class="lly">${s.ly.map(l => `<p>${l}</p>`).join('')}</div>`;
  if (who === 'Nico') return head + `<div class="lbpm"><b>${s.b}</b><span>BPM</span></div><ol class="lform"><li class="on">Intro<i>4</i></li><li>Verse<i>16</i></li><li>Chorus<i>8</i></li><li>Verse<i>16</i></li></ol><div class="lnote"><small>My note</small>${s.note}</div>`;
  return head + `<p class="lm2">Verse</p><div class="lch">${s.ch.map((c, k) => `<b class="${k ? '' : 'on'}">${c}</b>`).join('')}</div><div class="lly sm">${s.ly.map((l, k) => `<p><em>${s.ch[k]}</em>${l}</p>`).join('')}</div>`; };

/* ---------- the pads ---------- */
const TOP = { stage: '#000' };

export function more({ gsap, ScrollTrigger, ic, still, small, $, $$, clamp, stage, shift }) {
  /* film */
  const v = $('#vid'), fr = $('#frame'), cc = $('#cc'), chap = $('#chap'), vp = $('#vplay'), pp = $('#vpp'), mu = $('#vmu'), fs = $('#vfs'); let loaded = false, wanted = !still, seen = false, grown = true, inView = false; const sync = () => { const s = grown && inView; if (s === seen) return; seen = s; if (seen && wanted) play(); else if (!seen && !v.paused) v.pause(); };
  const cl = $$('li', chap);
  const t0 = Math.max(0, Math.min(END, +new URLSearchParams(location.search).get('t') || 0)); // a chapter link from search (?t=93#film)
  const load = () => { if (loaded) return; loaded = true; v.src = '/videos/film/one-gig.mp4'; if (t0) v.addEventListener('loadedmetadata', () => { v.currentTime = t0; }, { once: true }); const t = document.createElement('track'); t.kind = 'subtitles'; t.src = `/videos/film/one-gig.${LANG}.vtt`; t.srclang = LANG; t.label = { en: 'English', it: 'Italiano', es: 'Español' }[LANG]; v.append(t); t.track.mode = 'hidden'; cc.setAttribute('data-i18n-skip', ''); /* the captions come in the page's language already */ t.track.addEventListener('cuechange', () => { const c = t.track.activeCues[0]; cc.textContent = c ? c.text.replace(/\n/g, ' ') : ''; cc.classList.toggle('on', !!c); }); };
  const ui = () => { pp.innerHTML = svg(v.paused ? 'play' : 'pause'); pp.setAttribute('aria-label', tr(v.paused ? 'Play' : 'Pause')); mu.innerHTML = svg(v.muted ? 'mute' : 'loud'); mu.setAttribute('aria-label', tr(v.muted ? 'Turn the sound on' : 'Turn the sound off')); fr.classList.toggle('sound', !v.muted); fr.classList.toggle('run', !v.paused || v.currentTime > 0); }; fs.innerHTML = svg('full'); ui();
  const play = () => { load(); v.play().catch(() => { }); }; ['play', 'pause', 'volumechange'].forEach(e => v.addEventListener(e, ui));
  vp.onclick = e => { e?.preventDefault(); load(); v.muted = false; v.currentTime = 0; wanted = true; play(); }; pp.onclick = () => { wanted = v.paused; v.paused ? play() : v.pause(); }; mu.onclick = () => { v.muted = !v.muted; if (v.paused) { wanted = true; play(); } };
  v.onclick = () => { if (small() && v.muted) return vp.onclick(); pp.onclick(); }; fs.onclick = () => { load(); v.muted = false; play(); fr.requestFullscreen ? (document.fullscreenElement ? document.exitFullscreen() : fr.requestFullscreen().catch(() => { })) : v.webkitEnterFullscreen?.(); };
  const mark = t => cl.forEach((l, i) => { const a = CH[i][0], b = CH[i + 1] ? CH[i + 1][0] : END, p = clamp((t - a) / (b - a)); l.classList.toggle('on', t >= a && t < b); l.style.setProperty('--p', p); });
  cl.forEach((l, i) => $('button', l).onclick = () => { load(); wanted = true; const go = () => { v.currentTime = CH[i][0]; play(); mark(CH[i][0] + .01); }; v.readyState ? go() : (v.addEventListener('loadedmetadata', go, { once: true }), v.load()); });
  gsap.ticker.add(() => { if (seen && !v.paused) mark(v.currentTime); }); v.addEventListener('seeked', () => mark(v.currentTime));
  new IntersectionObserver(e => { if (e[0].isIntersecting) load(), v.preload = 'metadata'; }, { rootMargin: '1200px' }).observe(fr);
  new IntersectionObserver(e => { inView = e[0].intersectionRatio > .55; sync(); }, { threshold: [0, .55, .6] }).observe(fr);

  /* pads */
  const T = JSON.parse($('#tools').textContent), pads = $('#pads'), kv = $('#kv'), kh = $('#kh'), kp = $('#kp'), ka = $('#ka'), ks = $$('#kseg button'); let cur = -1, size = 0, run = null; const DV = ['phone', 'tablet', 'web'], CLS = ['dmob', 'dtab', 'dweb'], DIM = [[780, 1688], [1600, 1112], [1800, 1125]];
  const pb = $$('button', pads);
  // eight tools on the eight pads of the mark, read left to right: [pad, tool, face]
  const KIT = [[0, 0, ['Every date', 'Calendar']], [7, 1, ['Price a show', 'Quotes']], [4, 2, ['Who gets paid', 'Money']], [1, 3, ['Pick a date', 'Rehearse']], [3, 4, ['On stage', 'Live', '~Setlist', '~Count-in', '~Next song']], [5, 5, ['Band and subs', 'People']], [2, 7, ['Every song', 'Songs']], [6, 6, ['Every gig', 'Chat']]];
  const st = stage && stage(), three = !!st; if (three) { $('#all').classList.add('three'); pb.forEach((b, k) => { if (!KIT.some(x => x[1] === k)) b.hidden = true; }); }
  const seq = three ? KIT.map(x => x[1]) : ORDER.map((_, k) => k), padOf = i => { const x = KIT.find(x => x[1] === i); return x ? x[0] : -1; };
  let printed = false; const facesUp = () => { const z = small() ? 104 : 96; KIT.forEach(([p, , f]) => st.print(p, Object.assign([...f], { plain: 1, size: z }))); printed = true; st.sel = padOf(cur); };
  const img = () => { const s = ORDER[cur][0]; return `<img src="/shots/${SHOT[s]}@${DV[size]}.webp" alt="${tr(T.find(t => t.s === s).n + ' in the app')}" width="${DIM[size][0]}" height="${DIM[size][1]}" decoding="async">`; };
  const frame = () => { kv.innerHTML = `<div class="dev ${CLS[size]}" style="--top:${TOP[ORDER[cur][0]] || '#313131'}"><div class="dv">${size === 2 ? '<div class="db"><i></i><i></i><i></i><span>app.bandwith.fun</span></div>' : ''}<div class="kw"><div class="sw1">${img()}</div></div></div></div>`; kv.dataset.size = size; };
  const open = (i, user) => { if (user) { run && clearInterval(run); run = null; pads.classList.remove('auto'); } if (i === cur) return; const dir = i > cur ? 1 : -1, first = cur < 0; cur = i; const t = T.find(x => x.s === ORDER[i][0]); pb.forEach((b, k) => b.setAttribute('aria-pressed', k === i)); if (three) { st.sel = padOf(i); if (Math.abs(st.T - 4) < .5) st.hit(padOf(i)); }
    const put = () => { kh.textContent = t.l; kp.textContent = t.d; $('span', ka).textContent = tr(allAbout(ORDER[i][1])); ka.href = `/features/${t.s}/`; }; if (first || still) put(); else gsap.to([kh, kp, ka], { opacity: 0, y: -8, duration: .18, ease: 'power2.in', onComplete() { put(); gsap.fromTo([kh, kp, ka], { opacity: 0, y: 14 }, { opacity: 1, y: 0, stagger: .05, duration: .55 }); } });
    if (first) return frame(); const w = $('.kw', kv), n = document.createElement('div'); n.className = 'sw1'; n.innerHTML = img(); if (still) { w.replaceChildren(n); return; } const old = [...w.children], im = $('img', n); w.append(n); gsap.set(n, { yPercent: 100 * dir }); const go = () => { gsap.to(n, { yPercent: 0, duration: .7 }); old.forEach(o => gsap.to(o, { yPercent: -30 * dir, duration: .7, onComplete: () => o.remove() })); }; im.decode ? im.decode().then(go, go) : go(); };
  pb.forEach((b, i) => { b.onclick = () => open(i, true); if (three) b.onfocus = () => { const p = padOf(i); p >= 0 && st.hit(p); }; }); pads.addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 3, ArrowUp: -3 }[e.key]; if (d) { e.preventDefault(); const n = seq[(seq.indexOf(cur) + d + seq.length * 3) % seq.length]; open(n, true); pb[n].focus(); } });
  if (three) { const sec = $('#all'); sec.addEventListener('pointerdown', e => { if (e.target.closest('a,button')) return; const k = KIT.find(x => x[0] === st.tap(e.clientX, e.clientY - shift())); if (k) open(k[1], true); });
    sec.addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; sec.style.cursor = Math.abs(st.T - 4) < .3 && st.pick(e.clientX, e.clientY - shift()) >= 0 ? 'pointer' : ''; }, { passive: true }); }
  ks.forEach((b, i) => b.onclick = () => { if (i === size) return; run && clearInterval(run); size = i; ks.forEach((x, k) => x.setAttribute('aria-pressed', k === i)); if (still) return frame(); gsap.to(kv.firstElementChild, { scale: .86, opacity: 0, duration: .22, ease: 'power2.in', onComplete() { frame(); gsap.fromTo(kv.firstElementChild, { scale: .86, opacity: 0, y: 30 }, { scale: 1, opacity: 1, y: 0, duration: .7, ease: 'back.out(1.200)' }); } }); });
  cur = 0; if (three) st.sel = padOf(0);

  academy($, ic, ScrollTrigger);

  return { kitT(T) { if (!three) return; if (T > 3.3 && T < 4.7) { if (!printed) facesUp(); } else printed = false; }, scenes() { if (still) return;
    if (!small() && innerHeight > 520 && innerWidth > innerHeight * .95) { grown = false; gsap.set(cl, { y: 90, autoAlpha: 0 }); gsap.set('#ov', { autoAlpha: 0 });
      const tl = gsap.timeline({ scrollTrigger: { trigger: '#film', start: 'top top', end: 'bottom bottom', scrub: .4, invalidateOnRefresh: true, onUpdate: s => { grown = s.progress > .42; sync(); } } });
      tl.fromTo('#frame', { scale: .34, y: () => innerHeight * .12, borderRadius: 120 }, { scale: 1, y: 0, borderRadius: 34, duration: 1, ease: 'power2.inOut' }, 0).to('#film h2', { autoAlpha: 0, y: -70, duration: .3, ease: 'power2.in' }, .12).to('#ov', { autoAlpha: 1, duration: .15 }, .85).to(cl, { y: 0, autoAlpha: 1, stagger: .04, duration: .28, ease: 'power3.out' }, .68).to({}, { duration: .45 }); gsap.from('#film h2', { yPercent: 40, opacity: 0, duration: 1, scrollTrigger: { trigger: '#film', start: 'top 45%' } }); }
    else { gsap.from('#frame', { scale: .8, borderRadius: 60, ease: 'none', scrollTrigger: { trigger: '#frame', start: 'top bottom', end: 'top 35%', scrub: true } }); gsap.from(cl, { y: 50, opacity: 0, stagger: .06, duration: .8, clearProps: 'transform,opacity', scrollTrigger: { trigger: '#chap', start: 'top 88%' } }); }
    if (!three) gsap.from(pb, { scale: .5, opacity: 0, duration: .7, ease: 'back.out(1.600)', stagger: { grid: [4, 3], from: 'start', amount: .45 }, clearProps: 'transform,opacity', scrollTrigger: { trigger: '#pads', start: 'top 85%' } });
    new IntersectionObserver((e, o) => { if (!e[0].isIntersecting) return; o.disconnect(); run = setInterval(() => { if (!document.hidden) open(seq[(seq.indexOf(cur) + 1) % seq.length]); }, 4200); }, { threshold: .45 }).observe($('#all .kit'));
  } };
}

/* ---------- the Academy: the answer is a link to the real article ---------- */
const AC = `https://app.bandwith.fun/academy/${LANG}/`, norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, '');
const STOP = new Set('how do i a an the to my is it in on of for can what with and you me we our your when does if not cant dont'.split(' '));
const SAME = { sub: 'deputy', substitute: 'deputy', cover: 'deputy', price: 'quote', pay: 'payout fee money', paid: 'payout fee', concert: 'gig', show: 'gig', wifi: 'offline signal', internet: 'offline signal', key: 'transpose key', cancel: 'delete', remove: 'delete remove', tablet: 'ipad tablet', computer: 'web', desktop: 'web' };
function academy($, ic, ScrollTrigger) {
  const q = $('#askq'), out = $('#ans'), form = $('#ask'); let list = null, wait = null;
  const load = () => wait ||= new Promise(ok => { const s = document.createElement('script'); s.src = `/academy-index-${LANG}.js`; s.onload = () => { list = window.ACAD.map(([id, t, area, k, sum]) => ({ id, t, area, T: norm(t), K: norm(k), S: norm(sum) })); ok(); }; s.onerror = ok; document.head.append(s); });
  const find = v => { const w = norm(v).split(/[^a-z0-9]+/).filter(x => x && !STOP.has(x)); if (!w.length || !list) return []; return list.map(a => { let s = 0, hit = 0; for (const x of w) { let b = 0; for (const [y, k] of [[x, 1], ...(SAME[x] || '').split(' ').filter(Boolean).map(z => [z, .6])]) { const at = t => new RegExp('(^|[^a-z0-9])' + y).test(t); b = Math.max(b, k * (at(a.T) ? 10 : at(a.K) ? 6 : at(a.S) ? 4 : 0)); } if (b) hit++; s += b; } return { a, s: hit === w.length ? s : hit && s > 8 ? s * .25 : 0 }; }).filter(x => x.s).sort((x, y) => y.s - x.s || x.a.t.length - y.a.t.length).slice(0, 5).map(x => x.a); };
  const show = () => { const v = q.value.trim(), r = find(v); out.hidden = !v || !list; out.innerHTML = r.map(a => `<li><a href="${AC}a/${a.id}/"><span><b>${a.t}</b><small>${a.area}</small></span>${ic('right')}</a></li>`).join('') || `<li class="none">${tr('Nothing yet. Try one word, like “quote” or “setlist”.')}</li>`; ScrollTrigger.refresh(); };
  q.onfocus = load; q.oninput = () => load().then(show);
  form.onsubmit = e => { e.preventDefault(); load().then(() => { const r = find(q.value.trim()); if (!q.value.trim()) { location.href = AC; return; } show(); if (r[0]) $('a', out).focus(); }); };
}

/* ---------- the band's phones: one leader, the same song on every screen ---------- */
export function liveBand({ gsap, ScrollTrigger, still, small, $, $$, clamp }) {
  /* live */
  const fan = $('#fan'); let song = 0, mid = 2, offline = false, busy = false, auto = null, lead = true;
  fan.innerHTML = BAND.map(([n, r], i) => `<button class="lp" type="button" aria-label="${n}, ${r}"><span class="lpn"><b>${n}</b>${r}</span><span class="lpd"><span class="lps"><span class="lsc">${screen(n, 0)}</span></span><span class="lct"></span><span class="lnk"><i></i><u>Wi-Fi</u></span></span></button>`).join(''); const lp = $$('.lp', fan);
  const place = () => { const w = fan.clientWidth, pw = lp[0].offsetWidth, gap = small() ? Math.min(w * .6, pw * 1.02) : Math.min((w - pw) / 4.55, pw * 1.06); lp.forEach((p, i) => { const d = i - mid, a = Math.abs(d); p.style.zIndex = 9 - a; p.setAttribute('aria-pressed', !d); gsap.to(p, { xPercent: -50, x: d * gap, y: a * a * (small() ? 10 : 9), rotate: d * 2.4, scale: 1 - a * (small() ? .1 : .055), duration: still ? 0 : .8, overwrite: 'auto' }); }); };
  lp.forEach((p, i) => p.onclick = () => { if (i === 2 && mid === 2) { stop(); next(); } mid = i; place(); }); let sx = null, sy; fan.addEventListener('pointerdown', e => { sx = e.clientX; sy = e.clientY; }); addEventListener('pointerup', e => { if (sx === null) return; const dx = e.clientX - sx; sx = null; if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(e.clientY - sy)) { mid = clamp(mid + (dx < 0 ? 1 : -1), 0, 4); place(); } });
  const next = () => { song = (song + 1) % SONGS.length; lp.forEach((p, i) => { const box = $('.lps', p), old = box.lastElementChild, n = document.createElement('span'); n.className = 'lsc'; n.innerHTML = screen(BAND[i][0], song); while (box.children.length > 1) box.firstElementChild.remove(); box.append(n); if (still) { old.remove(); return; } gsap.fromTo(n, { yPercent: 100 }, { yPercent: 0, duration: .6, ease: 'expo.out' }); gsap.to(old, { yPercent: -30, opacity: .25, duration: .6, ease: 'expo.out', onComplete: () => old.remove() }); p.classList.add('hit'); setTimeout(() => p.classList.remove('hit'), 500); }); };
  const count = () => { if (busy) return; busy = true; const beat = 60 / SONGS[song].b, ct = $$('.lct', fan); fan.classList.add('cnt'); [1, 2, 3, 4, 'Go'].forEach((n, i) => gsap.delayedCall(i * beat, () => { ct.forEach(c => { c.textContent = n; c.classList.toggle('go', n === 'Go'); if (!still) gsap.fromTo(c, { scale: 1.12 }, { scale: 1, duration: beat * .8, ease: 'power3.out' }); }); })); gsap.delayedCall(5 * beat, () => { fan.classList.remove('cnt'); busy = false; }); };
  const stop = () => { lead = false; auto && auto.kill(); }; $('#lnext').onclick = () => { stop(); next(); }; $('#lcount').onclick = () => { stop(); count(); }; const wf = $('#lwifi'); wf.onclick = () => { stop(); offline = !offline; wf.setAttribute('aria-pressed', !offline); $('span', wf).textContent = offline ? 'Back to Wi-Fi' : 'Pull the Wi-Fi'; fan.classList.toggle('bt', offline); $$('.lnk u', fan).forEach(u => { u.textContent = offline ? 'Bluetooth' : 'Wi-Fi'; }); next(); };
  place(); addEventListener('resize', place);

  if (!still) {
    gsap.from('.lpd', { yPercent: 60, opacity: 0, stagger: { each: .07, from: 'center' }, duration: 1.1, scrollTrigger: { trigger: '#fan', start: 'top 78%' } });
    ScrollTrigger.create({ trigger: '#fan', start: 'top 45%', once: true, onEnter: () => { auto = gsap.timeline({ delay: 1.1 }).add(() => lead && next()).add(() => lead && count(), 1.6).add(() => lead && next(), 8); } });
  }
}
