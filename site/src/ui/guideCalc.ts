/**
 * The two calculators of the guides: band pay (/guides/split-band-pay/) and
 * songs in a set (/guides/how-many-songs-in-a-setlist/). The arithmetic is in
 * content/guides/math.ts. Nothing is stored or sent.
 */
import { playing, songsIn, spares, split } from '../content/guides/math';

type Out = Record<string, string | null>;
/** Whole dollars stay whole; cents show only when there are some. */
const usd = (n: number) => {
  const v = Math.round(n * 100) / 100, d = v % 1 ? 2 : 0;
  return `$${v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}`;
};

/** What each calculator shows for a set of numbers; null hides the row. Amounts in English: the page's translator re-formats them. */
export const RESULTS: Record<string, (v: Record<string, number>) => Out & { warn?: string | null }> = {
  pay: (v) => {
    const s = split({ fee: v.fee, costs: v.costs, sub: v.sub, fund: v.fund, players: v.players, leader: v.leader, gear: v.gear });
    // Two people, the leader and the one with the gear: nobody has a plain share, so the headline is what those two get.
    const [low, high] = v.players === 2 && v.leader > 0 && v.gear > 0 ? [Math.min(s.leader, s.gear), Math.max(s.leader, s.gear)] : [s.player, s.player];
    return {
      player: low === high ? usd(low) : `${usd(low)}–${usd(high)}`, leader: v.leader > 0 ? usd(s.leader) : null, gear: v.gear > 0 && v.players > 1 ? usd(s.gear) : null,
      sub: v.sub > 0 ? usd(v.sub) : null, fund: v.fund > 0 ? usd(s.fund) : null, over: s.over > 0 ? usd(s.over) : null,
      warn: v.costs + v.sub > v.fee ? 'yes' : null,
    };
  },
  songs: (v) => {
    const minutes = playing(v.total, v.breaks, v.each);
    const songs = songsIn(minutes, v.song, v.gap / 60);
    const sets = v.breaks + 1, low = Math.floor(songs / sets), high = Math.ceil(songs / sets);
    return { songs: String(songs), spare: String(spares(songs)), perset: low === high ? String(low) : `${low}–${high}`, minutes: String(Math.round(minutes)) };
  },
};

/**
 * A number as people write it: 2400, 2,400, 2.400, 2 400, 0.5, 0,5, 1.234,50. Three digits after a separator are
 * thousands where a field goes that high; otherwise the last separator is the decimal one. NaN when it is no number.
 */
export function parseAmount(text: string, max: number): number {
  const s = text.replace(/[\s%\p{Sc}]/gu, '');
  if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) return NaN;
  if (max >= 1000 && /^[1-9]\d{0,2}([.,]\d{3})+$/.test(s)) return Number(s.replace(/[.,]/g, ''));
  const at = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
  return at < 0 ? Number(s) : Number(`${s.slice(0, at).replace(/[.,]/g, '')}.${s.slice(at + 1)}0`);
}

const limits = (el: HTMLInputElement) => ({ min: Number(el.dataset.min), max: Number(el.dataset.max), by: Number(el.dataset.by) });

/** The number in a field, kept between its limits; an empty or odd one counts as its lowest. */
const read = (el: HTMLInputElement) => {
  const { min, max } = limits(el), n = parseAmount(el.value, max);
  const v = Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
  return /^(players|breaks)$/.test(el.name) ? Math.floor(v) : v;
};

/** Written back with the page's own decimal mark. */
const write = (el: HTMLInputElement, n: number) => {
  const s = String(Math.round(n * 100) / 100);
  el.value = /^(it|es)/.test(el.ownerDocument.documentElement.lang) ? s.replace('.', ',') : s;
};

export function initCalculators(root: ParentNode = document) {
  root.querySelectorAll<HTMLFormElement>('form[data-calc]').forEach((form) => {
    const inputs = [...form.querySelectorAll<HTMLInputElement>('input[data-by]')];
    const show = () => {
      const out = RESULTS[form.dataset.calc!](Object.fromEntries(inputs.map((i) => [i.name, read(i)])));
      form.querySelectorAll<HTMLElement>('[data-out]').forEach((el) => {
        const v = out[el.dataset.out!];
        const row = el.closest<HTMLElement>('[data-row]');
        if (row) row.hidden = v == null;
        if (v != null && el.textContent !== v) el.textContent = v;
      });
      const warn = form.querySelector<HTMLElement>('[data-warn]');
      if (warn) warn.hidden = !out.warn;
    };
    const step = (el: HTMLInputElement, way: number) => {
      const { min, max, by } = limits(el);
      write(el, Math.min(max, Math.max(min, read(el) + way * by)));
      show();
    };
    form.addEventListener('input', show);
    form.addEventListener('submit', (e) => e.preventDefault());
    // Leaving a field puts it back inside its limits, so what you read is what was counted.
    form.addEventListener('change', (e) => { const el = e.target as HTMLInputElement; if (inputs.includes(el)) { write(el, read(el)); show(); } });
    form.addEventListener('keydown', (e) => {
      const el = e.target as HTMLInputElement, way = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
      if (way && inputs.includes(el)) { e.preventDefault(); step(el, way); }
    });
    form.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((b) => b.addEventListener('click', () => step(b.parentElement!.querySelector('input')!, Number(b.dataset.step))));
    inputs.forEach((el) => write(el, read(el)));
    show();
  });
}
