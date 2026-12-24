/** The checklist of /guides/how-to-start-a-band/ as a PDF of one page, made here with the words of the page. */
import { LANG, t } from '../i18n/runtime';
import { CHECKLIST } from '../content/guides/startABandList';
import type { Doc } from './paper/doc';

export const checklistDoc = (say: (s: string) => string): Doc => ({
  title: say('How to start a band'),
  blocks: [{ k: 'title', s: say('How to start a band') }, ...CHECKLIST.flatMap(([h, items]): Doc['blocks'] => [{ k: 'h', s: say(h) }, { k: 'checks', rows: items.map(say) }])],
});

export function initChecklist() {
  const b = document.querySelector<HTMLButtonElement>('[data-checklist]'), said = document.querySelector<HTMLElement>('[data-checklist-say]');
  if (!b || !said) return;
  said.setAttribute('data-i18n-skip', '');
  b.addEventListener('click', async () => {
    try {
      const [{ toPages }, { give, pdfOf }] = await Promise.all([import('./paper/doc'), import('./maker/files')]);
      give(await pdfOf(toPages(checklistDoc(t), LANG)), `${t('band-checklist')}.pdf`);
      said.textContent = t('PDF ready.');
    } catch { said.textContent = t('That didn’t work. Load the page again and retry.'); }
  });
}
