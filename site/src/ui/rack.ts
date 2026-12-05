import { CHANNELS, channelUrl, pad2, pageLinkLabel } from '../content/features';
import { academyArticle, shot } from '../content/site';
import type { Clock } from '../motion/clock';
import { focusCrop } from './crop';

/**
 * Home channel explorer. The eleven channels are an index (vertical tabs): the
 * picked row lights up and the panel shows its whole phone screen, three
 * things it does and its Guide article. While nobody has touched it, it plays
 * the channels in order; the picked row's level bar fills on the page clock
 * like a timer (two bars per channel), then the next one comes up. Any click,
 * key or focus hands control to the visitor.
 */
const BARS = 32; // 16th-note steps per channel (two bars at 112 BPM)

export function initRack(root: HTMLElement | null, clock: Clock, reduce: boolean) {
  if (!root) return;
  const tabs = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-rx-tab]'));
  const index = root.querySelector<HTMLElement>('.rx__idx');
  const panel = root.querySelector<HTMLElement>('#rx-panel');
  const crop = root.querySelector<HTMLElement>('[data-rx-crop]');
  const copy = root.querySelector<HTMLElement>('[data-rx-copy]');
  const out = {
    ch: root.querySelector<HTMLElement>('[data-rx-ch]'),
    name: root.querySelector<HTMLElement>('[data-rx-name]'),
    line: root.querySelector<HTMLElement>('[data-rx-line]'),
    pts: root.querySelector<HTMLElement>('[data-rx-pts]'),
    guide: root.querySelector<HTMLAnchorElement>('[data-rx-guide]'),
    page: root.querySelector<HTMLAnchorElement>('[data-rx-page]'),
  };
  if (!tabs.length || !panel) return;

  let cur = 0;
  let auto = !reduce;
  let started = false;

  /** The picked row's level bar: the timer while it plays, full once the visitor has picked. */
  const level = (t: number) => tabs.forEach((b, i) => b.style.setProperty('--t', i === cur ? String(t) : '0'));

  function select(i: number, focus = false) {
    cur = (i + tabs.length) % tabs.length;
    const c = CHANNELS[cur];
    tabs.forEach((t, k) => {
      const on = k === cur;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
    });
    if (focus) tabs[cur].focus();
    // Phones: the index is a row that scrolls sideways; keep the picked one in view, without moving the page.
    if (index && index.scrollWidth > index.clientWidth + 1) {
      const t = tabs[cur];
      const left = t.offsetLeft - index.offsetLeft - (index.clientWidth - t.offsetWidth) / 2;
      index.scrollTo({ left, behavior: reduce ? 'auto' : 'smooth' });
    }
    panel!.setAttribute('aria-labelledby', tabs[cur].id);
    panel!.style.setProperty('--c', tabs[cur].style.getPropertyValue('--c'));
    if (crop) focusCrop(crop, { y0: c.crop[0], y1: c.crop[1] }, shot(c.shot));
    const fill = () => {
      if (out.ch) out.ch.textContent = `CH ${pad2(c.ch)} · ${c.group}`;
      if (out.name) out.name.textContent = c.name;
      if (out.line) out.line.textContent = c.line;
      if (out.pts) {
        out.pts.replaceChildren(...c.points.map((p) => { const li = document.createElement('li'); li.textContent = p; return li; }));
      }
      if (out.guide) out.guide.href = academyArticle(c.guide);
      if (out.page) {
        out.page.hidden = !c.live;
        out.page.href = c.live ? channelUrl(c) : '#';
        // The button names the page it opens (a link text search engines and screen readers can use).
        const label = out.page.querySelector<HTMLElement>('[data-rx-page-label]');
        if (label) label.textContent = pageLinkLabel(c.name);
      }
    };
    if (reduce || !copy) fill();
    else {
      copy.classList.add('is-out');
      window.setTimeout(() => { fill(); copy.classList.remove('is-out'); }, 200);
    }
    level(auto ? 0 : 1);
  }

  const takeOver = () => {
    if (!auto) return;
    auto = false;
    root.classList.remove('is-auto');
    level(1);
  };
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => { takeOver(); select(i); });
    t.addEventListener('keydown', (e) => {
      const k = e.key;
      const j = k === 'ArrowRight' || k === 'ArrowDown' ? cur + 1 : k === 'ArrowLeft' || k === 'ArrowUp' ? cur - 1 : k === 'Home' ? 0 : k === 'End' ? tabs.length - 1 : null;
      if (j === null) return;
      e.preventDefault();
      takeOver();
      select(j, true);
    });
  });
  root.addEventListener('focusin', takeOver);
  index?.addEventListener('pointerdown', takeOver);

  if (reduce) { level(1); return; }

  // Auto-play while on screen: the picked row's bar is the timer.
  root.classList.add('is-auto');
  level(0);
  let visible = false;
  let left = BARS;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) started = true; }, { threshold: 0.35 }).observe(root);
  clock.onStep(() => {
    if (!auto || !started || !visible || document.hidden) return;
    left--;
    level(1 - left / BARS);
    if (left <= 0) { left = BARS; select(cur + 1); }
  });
}
