import { gsap } from 'gsap';
import { dayLabel, DEMO, monthDay } from '../../content/demoDates';

/**
 * Try it: put the band on stage and watch the input list fill in. The rules
 * are the app's (src/lib/stagePlot.ts): presetItem, freeSpot, deskGroup,
 * channelsForItem and syncInputs, ported in ui/stagePlotRules.ts. In the app the
 * channels are added when you tap SAVE PLOT; here every change is saved at
 * once. The audience is at the bottom of the stage (y = 1).
 */

import { addItem, addMonitor, freeSpot, gearItem, iconSvg, initialPlot, moveItem, presetItem, removeItem, usualSpot, PRESET_NAME, type Channel, type Item, type Kind } from '../stagePlotRules';
export * from '../stagePlotRules';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const name = (i: Item) => (i.kind === 'player' ? i.label || 'Other musician' : i.kind === 'di' ? 'DI box' : i.kind === 'wedge' ? 'Wedge' : 'PA speaker');
/** What a screen reader hears on a mark. One whole sentence per name: the dictionaries hold each one (gender and number change with the name). */
export const dragLabel = (itemName: string) => `${itemName}. Drag, or use the arrow keys, to move it.`;
/** Every name a mark can have: the presets, the lead vocal the plot starts with, "Other musician" and the gear. */
export const itemNames = (): string[] => [...new Set([
  'Lead vox', ...Object.keys(PRESET_NAME).map((k) => name(presetItem(k))), ...(['player', 'wedge', 'speaker', 'di'] as Kind[]).map((k) => name(gearItem(k))),
])];

/** One mark on the plot: a circle with its instrument for a player, shapes for gear. */
export function markHtml(i: Item, live: boolean, selected = false) {
  const pos = `left:${i.x * 100}%;top:${i.y * 100}%`;
  const inner = i.kind === 'player'
    ? `<span class="spm__c${i.lead ? ' is-lead' : ''}">${iconSvg(i.instrument)}</span>${i.label ? `<span class="spm__cap">${esc(i.label)}</span>` : ''}`
    : `<span class="spm__${i.kind}">${i.kind === 'di' ? 'DI' : ''}</span>`;
  return live
    ? `<button type="button" class="spm spm--${i.kind}${selected ? ' is-sel' : ''}" style="${pos}" data-id="${i.id}" data-k="m-${i.id}" aria-pressed="${selected}" aria-label="${esc(dragLabel(name(i)))}">${inner}</button>`
    : `<span class="spm spm--${i.kind}" style="${pos}" aria-hidden="true">${inner}</span>`;
}

export function initStagePlotRiderDemo(root: HTMLElement | null, reduce: boolean) {
  if (!root) return;
  const stage = root.querySelector<HTMLElement>('[data-sp-stage]');
  const rows = root.querySelector<HTMLElement>('[data-sp-rows]');
  const count = root.querySelector<HTMLElement>('[data-sp-count]');
  const sel = root.querySelector<HTMLElement>('[data-sp-sel]');
  const rider = root.querySelector<HTMLElement>('[data-sp-rider]');
  const venue = root.querySelector<HTMLElement>('[data-sp-venue]');
  const note = root.querySelector<HTMLElement>('[data-sp-note]');
  if (!stage || !rows || !rider || !venue) return;
  root.classList.add('is-live');

  let p = initialPlot();
  let selected: string | null = null;
  let sent = false;
  let fresh = new Set<string>();
  const say = (msg: string) => { if (note) note.textContent = msg; };
  const chList = (cs: Channel[]) => cs.map((c) => `${c.source} (${c.mic})`).join(', ');

  const tableRows = (cs: Channel[]) => cs.map((c, i) => `<tr data-c="${c.itemId}"${fresh.has(c.id) ? ' class="is-new"' : ''}><td>${String(i + 1).padStart(2, '0')}</td><td>${esc(c.source)}</td><td>${esc(c.mic)}</td></tr>`).join('');

  const renderVenue = () => {
    if (!sent) { venue.hidden = true; return; }
    venue.hidden = false;
    venue.innerHTML = `<p class="spv__lbl"><svg class="ico" aria-hidden="true"><use href="#i-globe"/></svg>What the venue opens · a web page, no account</p>` +
      `<div class="spv"><section class="spv__card spv__card--ink"><p class="spv__k">Technical rider · From Velvet Static</p><h3 class="spv__h">Hudson Valley Wedding</h3>` +
      `<div class="spv__tiles"><p><em>Version</em>v1</p><p><em>Date</em>${dayLabel(DEMO.gig)}</p><p><em>Venue</em>Glenwood Manor · Rhinebeck, NY</p></div>` +
      `<dl class="spv__times"><dt>Load-in</dt><dd>3:00 PM</dd><dt>Soundcheck</dt><dd>4:30 PM</dd><dt>Show</dt><dd>8:30 PM–12:30 AM</dd></dl></section>` +
      `<section class="spv__card"><h4>Stage plot</h4><p class="spv__k spv__k--mute">Full band</p><div class="sp__stage sp__stage--ro" role="img" aria-label="Stage plot: ${esc(p.items.filter((i) => i.kind === 'player').map(name).join(', ') || 'empty')}">${p.items.map((i) => markHtml(i, false)).join('')}</div><p class="sp__aud">Audience · stage 24 × 16 ft</p></section>` +
      `<section class="spv__card"><p class="spv__row"><b>Input list</b><span class="spv__k spv__k--mute">${p.inputs.length} ch</span></p><table class="sp__tbl sp__tbl--light"><thead><tr><th scope="col">Ch</th><th scope="col">Source</th><th scope="col">Mic / DI</th></tr></thead><tbody>${p.inputs.map((c, i) => `<tr><td>${String(i + 1).padStart(2, '0')}</td><td>${esc(c.source)}</td><td>${esc(c.mic)}</td></tr>`).join('')}</tbody></table></section>` +
      `<p class="spv__never"><svg class="ico" aria-hidden="true"><use href="#i-eye-off"/></svg>Never on this page: the client’s details, the band fee or anyone’s fee.</p></div>`;
  };

  const renderRider = () => {
    rider.innerHTML = `<p class="sp__h"><span>Technical rider</span><em>${sent ? `Sent to the venue ${monthDay(DEMO.riderSent)}` : 'Not sent yet'}</em></p>` +
      `<p class="sp__ready${sent ? ' is-done' : ''}"><span class="sp__tick" aria-hidden="true">${sent ? '<svg class="ico"><use href="#i-check"/></svg>' : ''}</span>${sent ? 'Rider v1 · sent to the venue' : 'Rider v1 · not sent yet'}${sent ? '' : '<b>To do</b>'}</p>` +
      `<button type="button" class="sp__share" data-sp-share data-k="share"><svg class="ico" aria-hidden="true"><use href="#i-${sent ? 'eye' : 'globe'}"/></svg>${sent ? 'See what the venue opens' : 'Share link'}</button>`;
  };

  const renderSel = () => {
    if (!sel) return;
    const it = p.items.find((i) => i.id === selected);
    sel.innerHTML = it
      ? `<span class="sp__selname">${it.kind === 'player' ? iconSvg(it.instrument) : ''}${esc(name(it))}</span><button type="button" class="sp__rm" data-sp-rm data-k="rm"><svg class="ico" aria-hidden="true"><use href="#i-x"/></svg>Remove</button>`
      : `<span class="sp__hint">Drag an item to move it, or focus it and use the arrow keys. Tap it, then Remove.</span>`;
  };

  const render = () => {
    const focusKey = (document.activeElement as HTMLElement | null)?.dataset?.k;
    stage.innerHTML = p.items.map((i) => markHtml(i, true, i.id === selected)).join('');
    rows.innerHTML = tableRows(p.inputs) || `<tr class="sp__empty"><td colspan="3">No channels yet</td></tr>`;
    if (count) count.textContent = `${p.inputs.length} ch`;
    renderSel(); renderRider(); renderVenue();
    root.querySelectorAll<HTMLButtonElement>('[data-sp-add],[data-sp-gear]').forEach((b) => (b.disabled = p.items.length >= 40));
    if (focusKey) root.querySelector<HTMLElement>(`[data-k="${focusKey}"]`)?.focus({ preventScroll: true });
    if (!reduce && fresh.size) {
      gsap.fromTo(rows.querySelectorAll('.is-new'), { backgroundColor: 'rgba(213,251,70,.55)' }, { backgroundColor: 'rgba(213,251,70,0)', duration: 1.2, ease: 'power2.out', stagger: 0.06 });
      gsap.fromTo(rows.querySelectorAll('.is-new td'), { autoAlpha: 0, x: -10 }, { autoAlpha: 1, x: 0, duration: 0.4, stagger: 0.04 });
    }
    fresh = new Set();
  };

  const place = (item: Item) => {
    const w = stage.getBoundingClientRect().width;
    item = { ...item, ...freeSpot(p.items, item.kind === 'player' && item.instrument ? usualSpot(p.items, item) : item, 1.5, w ? 52 / w : 0) };
    const before = new Set(p.inputs.map((c) => c.id));
    p = addItem(p, item);
    if (item.kind === 'player') p = addMonitor(p, item);
    const added = p.inputs.filter((c) => !before.has(c.id));
    fresh = new Set(added.map((c) => c.id));
    selected = item.id;
    root.classList.remove('is-hint');
    render();
    if (!reduce) gsap.fromTo(stage.querySelector(`[data-id="${item.id}"]`), { scale: 0.3, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: 0.45, ease: 'back.out(2)' });
    say(added.length ? `${name(item)} added · ${added.length === 1 ? 'one channel' : `${added.length} channels`} in desk order: ${chList(added)}` : `${name(item)} added · no channel for it`);
  };

  const remove = (id: string) => {
    const it = p.items.find((i) => i.id === id);
    if (!it) return;
    const gone = p.inputs.filter((c) => c.itemId === id);
    const finish = () => { p = removeItem(p, id); selected = null; render(); stage.focus({ preventScroll: true }); };
    say(gone.length ? `${name(it)} removed · ${gone.length === 1 ? 'its channel goes' : `its ${gone.length} channels go`} with it` : `${name(it)} removed`);
    if (reduce || !gone.length) return finish();
    gsap.to(rows.querySelectorAll(`[data-c="${id}"] td`), { autoAlpha: 0, x: 12, duration: 0.25, onComplete: finish });
  };

  root.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const add = t.closest<HTMLButtonElement>('[data-sp-add]');
    const gear = t.closest<HTMLButtonElement>('[data-sp-gear]');
    if (add) return place(presetItem(add.dataset.spAdd!));
    if (gear) return place(gearItem(gear.dataset.spGear as Kind));
    if (t.closest('[data-sp-rm]') && selected) return remove(selected);
    if (t.closest('[data-sp-share]')) {
      const first = !sent;
      sent = true;
      render();
      if (first) say('Link copied. The venue sees the rider without an account. Show readiness ticks the rider line.');
      if (!reduce && first) gsap.fromTo(venue, { autoAlpha: 0, y: 30 }, { autoAlpha: 1, y: 0, duration: 0.6, ease: 'power3.out' });
      venue.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' });
    }
  });

  // Drag with a mouse, a finger or a pen; a press without a move selects.
  let drag: { id: string; pid: number; x0: number; y0: number; moved: boolean; el: HTMLElement } | null = null;
  const rel = (cx: number, cy: number) => {
    const r = stage.getBoundingClientRect();
    return { x: Math.min(0.97, Math.max(0.03, (cx - r.left) / r.width)), y: Math.min(0.97, Math.max(0.03, (cy - r.top) / r.height)) };
  };
  stage.addEventListener('pointerdown', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('.spm');
    if (!el || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    el.focus({ preventScroll: true });
    el.setPointerCapture(e.pointerId);
    drag = { id: el.dataset.id!, pid: e.pointerId, x0: e.clientX, y0: e.clientY, moved: false, el };
    el.classList.add('is-lifted');
  });
  stage.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pid) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 4) return;
    drag.moved = true;
    const { x, y } = rel(e.clientX, e.clientY);
    p = moveItem(p, drag.id, x, y);
    drag.el.style.left = `${x * 100}%`;
    drag.el.style.top = `${y * 100}%`;
  });
  const up = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.pid) return;
    const { id, moved } = drag;
    drag.el.classList.remove('is-lifted');
    drag = null;
    const it = p.items.find((i) => i.id === id);
    if (moved) { selected = id; say(`${it ? name(it) : 'Item'} moved · the input list stays as it is`); }
    else selected = selected === id ? null : id;
    render();
  };
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);
  stage.addEventListener('keydown', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('.spm');
    if (!el) return;
    const id = el.dataset.id!;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); return remove(id); }
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selected = selected === id ? null : id; return render(); }
    const d = e.shiftKey ? 0.08 : 0.02;
    const v = ({ ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] } as Record<string, number[]>)[e.key];
    if (!v) return;
    e.preventDefault();
    const it = p.items.find((i) => i.id === id)!;
    p = moveItem(p, id, Math.min(0.97, Math.max(0.03, it.x + v[0])), Math.min(0.97, Math.max(0.03, it.y + v[1])));
    selected = id;
    render();
  });

  root.querySelector('[data-sp-reset]')?.addEventListener('click', () => {
    p = initialPlot(); selected = null; sent = false; fresh = new Set();
    render();
    say('Back to the lead vocal and the bass. Add the drums and watch the list.');
  });

  render();
  say('Lead vocal and bass are on stage. Add the drums and watch the list.');
  if (!reduce) {
    new IntersectionObserver(([e], io) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      window.setTimeout(() => { if (p.items.length === 5) root.classList.add('is-hint'); }, 1400);
    }, { threshold: 0.4 }).observe(root);
  }
}
