/**
 * The two calculators of the guides: band pay (/guides/split-band-pay/) and
 * songs in a set (/guides/how-many-songs-in-a-setlist/). The arithmetic is in
 * content/guides/math.ts. Nothing is stored or sent.
 */
import { playing, songsIn, spares, split } from '../content/guides/math';

type Out = Record<string, string | null>;
const usd = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;

/** What each calculator shows for a set of numbers; null hides the row. Amounts in English: the page's translator re-formats them. */
export const RESULTS: Record<string, (v: Record<string, number>) => Out & { warn?: string | null }> = {
  pay: (v) => {
    const s = split({ fee: v.fee, costs: v.costs, sub: v.sub, fund: v.fund, players: v.players, leader: v.leader, gear: v.gear });
    return {
      player: usd(s.player), leader: v.leader > 0 ? usd(s.leader) : null, gear: v.gear > 0 && v.players > 1 ? usd(s.gear) : null,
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

/** The number in a field, kept between its limits; an empty or odd one counts as its lowest. */
const read = (el: HTMLInputElement) => {
  const n = el.valueAsNumber, min = Number(el.min), max = Number(el.max);
  const v = Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
  return Number(el.step) % 1 === 0 && /^(players|breaks)$/.test(el.name) ? Math.floor(v) : v;
};

export function initCalculators(root: ParentNode = document) {
  root.querySelectorAll<HTMLFormElement>('form[data-calc]').forEach((form) => {
    const inputs = [...form.querySelectorAll<HTMLInputElement>('input[type="number"]')];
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
    form.addEventListener('input', show);
    form.addEventListener('submit', (e) => e.preventDefault());
    // Leaving a field puts it back inside its limits, so what you read is what was counted.
    form.addEventListener('change', (e) => { const el = e.target as HTMLInputElement; if (inputs.includes(el)) { el.value = String(read(el)); show(); } });
    form.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((b) => b.addEventListener('click', () => {
      const el = b.parentElement!.querySelector('input')!;
      const v = read(el) + Number(b.dataset.step) * Number(el.step);
      el.value = String(Math.round(Math.min(Number(el.max), Math.max(Number(el.min), v)) * 100) / 100);
      show();
    }));
    show();
  });
}
