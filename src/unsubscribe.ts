// /unsubscribe.html — personal link from product update emails (065).
// The link carries the user id and an HMAC; the database checks it in
// bw_email_unsubscribe. Asking for a click first keeps link scanners from
// unsubscribing people by just opening the URL.

import './styles/geist-mono.css';
import { pageLargeText } from './lib/pageLargeText';
import { UNSUBSCRIBE_STRINGS, pickUnsubscribeLang, type UnsubscribeStrings } from './unsubscribe/strings';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

const params = new URL(window.location.href).searchParams;
const user = params.get('u') ?? '';
const sig = params.get('s') ?? '';

// The reader's language: the link's own when it says one (`l`, as the quote's and the rider's), else the browser's.
// The links in the emails already sent carry none.
const lang = pickUnsubscribeLang([params.get('l') ?? '', ...(navigator.languages ?? []), navigator.language ?? '']);
const S = UNSUBSCRIBE_STRINGS[lang];
document.documentElement.lang = lang;
document.title = S.title;
for (const el of document.querySelectorAll<HTMLElement>('[data-t]')) el.textContent = S[el.dataset.t as keyof UnsubscribeStrings];

const show = (id: 'ask' | 'done' | 'invalid') => {
  for (const s of ['ask', 'done', 'invalid']) {
    document.getElementById(s)?.toggleAttribute('hidden', s !== id);
  }
};
const errorNote = document.getElementById('error');
const button = document.getElementById('confirm') as HTMLButtonElement | null;

const looksValid = /^[0-9a-f-]{36}$/i.test(user) && /^[0-9a-f]{64}$/i.test(sig);
if (!looksValid || !SUPABASE_URL || !PUBLISHABLE_KEY) show('invalid');

button?.addEventListener('click', async () => {
  if (!SUPABASE_URL || !PUBLISHABLE_KEY) return;
  button.disabled = true;
  errorNote?.setAttribute('hidden', '');
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/bw_email_unsubscribe`, {
      method: 'POST',
      // Publishable keys go on `apikey` only: they are not JWTs.
      headers: { 'Content-Type': 'application/json', apikey: PUBLISHABLE_KEY },
      body: JSON.stringify({ p_user: user, p_sig: sig }),
    });
    if (!res.ok) throw new Error(String(res.status));
    show((await res.json()) === true ? 'done' : 'invalid');
  } catch {
    errorNote?.removeAttribute('hidden');
    button.disabled = false;
  }
});

pageLargeText();
