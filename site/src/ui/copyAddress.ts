/** An email address written on the page, with a button that copies it (/bring-your-band/). The button shows only once this runs. */
import { t } from '../i18n/runtime';
import { copyText } from './inAppBar';

export function initCopyAddress(doc: Document = document) {
  const b = doc.querySelector<HTMLButtonElement>('[data-copy-address]'), from = doc.querySelector<HTMLElement>('[data-address]'), said = doc.querySelector<HTMLElement>('[data-copy-say]');
  if (!b || !from || !said) return;
  said.setAttribute('data-i18n-skip', '');
  b.hidden = false;
  let back = 0;
  b.addEventListener('click', async () => {
    const ok = await copyText((from.textContent ?? '').trim());
    said.textContent = t(ok ? 'Copied' : 'Select the address and copy it.');
    window.clearTimeout(back);
    // Said again at the next tap: a status only speaks when its words change.
    back = window.setTimeout(() => { said.textContent = ''; }, 4000);
  });
}
