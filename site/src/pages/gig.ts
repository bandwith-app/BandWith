// /g/<code>: the public page of a gig a band shared from the app. A page of
// its own: no menu, no motion, only the gig, "Add to calendar" and one line
// about BandWith. Never indexed (tools/seo.ts): the code in the link is the key.
import '../styles/base.css';
import '../styles/gig.css';
import { gigCodeOf, gigLang, gigViewOf, type GigView } from '../core/publicGig';
import { renderGig, renderGigFoot } from '../ui/gigPage';

const root = document.documentElement;
(window as unknown as { __bwReady: boolean }).__bwReady = true;
root.classList.remove('has-motion');

const lang = gigLang(navigator.languages?.length ? navigator.languages : [navigator.language]);
root.lang = lang;
const code = gigCodeOf(location.pathname);
const card = document.querySelector<HTMLElement>('[data-gig]');
const foot = document.querySelector<HTMLElement>('[data-gig-foot]');
if (foot) renderGigFoot(foot, lang);

/** Sample answers for local work: /g/0123456789abcdef?preview=public|past|closed|busy|unknown (dev server only). */
// The database answers times as hours and minutes on the 24-hour clock; the page writes them for the visitor.
const hm = (h: number, m: number) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
const SAMPLES: Record<string, unknown> = {
  public: { status: 'public', title: 'Rooftop Session', band: 'Velvet Static', date: '2026-12-12', start_time: hm(21, 0), end_time: hm(23, 30), venue: 'Aurora Rooftop', city: 'Brooklyn' },
  past: { status: 'past', band: 'Velvet Static' },
  closed: { status: 'closed' },
  busy: { status: 'busy' },
  unknown: null,
};

async function read(): Promise<GigView> {
  if (!code) return { state: 'unknown' };
  if (import.meta.env.DEV) return gigViewOf(SAMPLES[new URLSearchParams(location.search).get('preview') ?? 'public']);
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
  if (!url || !key) return { state: 'error' };
  try {
    const res = await fetch(`${url}/rest/v1/rpc/bw_public_gig`, {
      method: 'POST',
      headers: { apikey: key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_code: code }),
    });
    if (!res.ok) return { state: 'error' };
    return gigViewOf(await res.json());
  } catch {
    return { state: 'error' };
  }
}

async function show() {
  if (!card) return;
  renderGig(card, null, { lang, code });
  renderGig(card, await read(), { lang, code, retry: () => void show() });
}
void show();
