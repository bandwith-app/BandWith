import { installWholeWords } from '@/lib/wholeWords';
import '@/styles/page-large-text.css';

const PROBE_PX = 20;
const LARGE = 1.25;
/** Beside the titles: the sums, the buttons and the small names. */
const ALSO = '.big, .amount, .mark, .btn, .go, .kicker, dt, .step b, .items b, .totals span, .doc';

/**
 * The pages opened from a link (quote, contract, rider, a sub's answer) at the phone's larger text: the same
 * rule as the app (lib/textScale.ts), without React, which they don't load. Read once, as the page opens.
 * From 130% on the body carries `bw-large-text` and src/styles/page-large-text.css lays out from there. At any
 * size a title keeps its words whole ("DESCADASTRAR?" on a narrow phone is a little smaller, never in two).
 */
export function pageLargeText(): () => void {
  const probe = document.createElement('span');
  probe.textContent = 'M';
  probe.style.cssText = `position:fixed;top:0;left:0;visibility:hidden;font-size:${PROBE_PX}px;line-height:1`;
  document.body.append(probe);
  const scale = Math.round((probe.offsetHeight / PROBE_PX) * 100) / 100;
  probe.remove();
  if (scale < LARGE) return installWholeWords(scale);
  document.body.classList.add('bw-large-text');
  document.body.style.setProperty('--bw-text-scale', String(scale));
  const stop = installWholeWords(scale, { also: ALSO });
  return () => {
    stop();
    document.body.classList.remove('bw-large-text');
    document.body.style.removeProperty('--bw-text-scale');
  };
}
