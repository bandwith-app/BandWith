// /contract.html — the client's read-only contract (12-20 review M1, case
// #167; migration 297). The link carries a 64-character token;
// bw_contract_view returns only that contract's printable fields (title,
// band, client, event, dates, notes & terms, status), never a rider, never
// another contract, never the band's other data. The PDF is made here, in
// the reader's language, from those same fields: nothing private is stored
// on the server for it. Opening it marks the contract as Viewed for the band;
// `&preview=1` (the band checking its own link) does not.

import { CONTRACT_STRINGS, fill, pickContractLang, type ContractStrings } from './contract/strings';
import { iconNode } from './app/components/icons/glyphs';
import { authStorageKey } from './lib/supabaseEndpoint';
import { pageLargeText } from './lib/pageLargeText';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

/** What bw_contract_view returns (297). */
export interface ContractView {
  title: string;
  band_name: string;
  /** Changed after sending: the band is updating it (only title and band come with it). */
  updating?: boolean;
  status?: string;
  client_name?: string | null;
  event_name?: string | null;
  event_date?: string | null;
  expires_at?: string | null;
  content?: string | null;
  sent_at?: string | null;
  signed_at?: string | null;
  updated_at?: string | null;
  stage_units?: string | null;
}

const params = new URL(window.location.href).searchParams;
const token = (params.get('t') ?? '').toLowerCase();
const preview = params.get('preview') === '1';
const lang = pickContractLang([params.get('l') ?? '', ...(navigator.languages ?? []), navigator.language ?? '']);
const S: ContractStrings = CONTRACT_STRINGS[lang];
document.documentElement.lang = lang;

const app = document.getElementById('app') as HTMLElement;

type Child = Node | string | null | undefined | false;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string | ((e: Event) => void)> = {}, ...children: Child[]) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === 'function') el.addEventListener(k.replace(/^on/, ''), v);
    else el.setAttribute(k, v);
  }
  for (const c of children) if (c) el.append(c);
  return el;
}

const longDate = (v?: string | null) => {
  if (!v) return '';
  const [y, m, d] = v.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return '';
  return new Intl.DateTimeFormat(lang, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(y, m - 1, d));
};

// Local development only: /contract.html?t=demo&state=signed|updating shows the page without a database.
const demo = import.meta.env.DEV && token === 'demo';
const DEMO: ContractView = {
  title: 'Year-end gala agreement',
  status: 'viewed',
  band_name: 'Velvet Static',
  client_name: 'Northwind Conferences',
  event_name: 'Year-End Gala',
  event_date: '2026-12-12',
  expires_at: '2026-11-30',
  content: 'Fee & payment: the fee is $3,600. A $1,080 deposit confirms the date; the balance is due on the night.\nVenue: Glenwood Manor, Tarrytown, NY.',
  sent_at: '2026-11-20T15:00:00Z',
  signed_at: null,
  updated_at: '2026-11-20T15:00:00Z',
  stage_units: 'imperial',
};

async function rpc<T>(fn: string, body: Record<string, unknown>): Promise<T> {
  if (import.meta.env.DEV && demo) {
    const state = params.get('state') ?? '';
    if (state === 'updating') return { updating: true, title: DEMO.title, band_name: DEMO.band_name } as T;
    return (state === 'signed' ? { ...DEMO, status: 'signed', signed_at: '2026-11-25T12:00:00Z' } : DEMO) as T;
  }
  // Review 2 L1: a signed-in band member opening the link sends their session, so the server knows they
  // are the band (their own open never marks the contract Viewed). Anyone else sends none, as the client.
  const bearer = storedAccessToken();
  const call = (auth: string | null) =>
    fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      // Publishable keys go on `apikey` only: they are not JWTs.
      headers: { 'Content-Type': 'application/json', apikey: PUBLISHABLE_KEY as string, ...(auth ? { Authorization: `Bearer ${auth}` } : {}) },
      body: JSON.stringify(body),
    });
  let res = await call(bearer);
  // A stale or revoked token must never cost the client the page: ask again as an anonymous reader.
  if (bearer && (res.status === 401 || res.status === 403)) res = await call(null);
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as T;
}

/** The access token of the session stored on this device, while it is still valid; null for the client (no account). */
function storedAccessToken(): string | null {
  try {
    const key = authStorageKey(SUPABASE_URL);
    const raw = key ? window.localStorage.getItem(key) : null;
    if (!raw) return null;
    const stored = JSON.parse(raw) as { access_token?: unknown; expires_at?: unknown } | null;
    const token = typeof stored?.access_token === 'string' ? stored.access_token : '';
    const exp = Number(stored?.expires_at);
    if (!token || (Number.isFinite(exp) && exp <= Date.now() / 1000 + 30)) return null;
    return token;
  } catch {
    return null;
  }
}

function simpleCard(kicker: string, title: string, body: string) {
  return h('section', { class: 'card lime' }, h('div', { class: 'kicker' }, kicker), h('h2', { style: 'margin-top:12px' }, title), body ? h('p', {}, body) : null);
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** The file name the band's own PDF gets (contractFileName), without loading the app's services first. */
const fileName = (v: ContractView) => `${(v.title || '').trim().replace(/[^\w\- ]+/g, '').replace(/\s+/g, '_').slice(0, 80) || 'Contract'}.pdf`;

/** The contract's PDF, made here in the reader's language (loaded only when asked for). */
async function downloadPdf(v: ContractView, status: HTMLElement, button: HTMLButtonElement) {
  status.textContent = '';
  button.disabled = true;
  try {
    const { buildContractPdfReady } = await import('./lib/services/contracts');
    const blob = await buildContractPdfReady(
      {
        id: 'client',
        band_id: '',
        title: v.title,
        type: 'contract',
        status: v.status === 'signed' || v.status === 'viewed' || v.status === 'draft' ? v.status : 'sent',
        client_name: v.client_name ?? null,
        event_name: v.event_name ?? null,
        event_date: v.event_date ?? null,
        expires_at: v.expires_at ?? null,
        content: v.content ?? null,
        sent_at: v.sent_at ?? null,
        signed_at: v.signed_at ?? null,
        created_at: v.updated_at ?? new Date().toISOString(),
      },
      { bandName: v.band_name, lang, stageUnits: v.stage_units === 'imperial' ? 'imperial' : 'metric' },
    );
    saveBlob(blob, fileName(v));
  } catch {
    status.textContent = S.pdfFailed;
  } finally {
    button.disabled = false;
  }
}

function render(v: ContractView | null, offline = false) {
  app.replaceChildren();
  if (offline) {
    const card = simpleCard('BandWith', S.offlineTitle, S.offlineBody);
    card.append(
      h('div', { class: 'stack' }, h('button', { class: 'btn light', type: 'button', onclick: () => void load() }, S.retry, iconNode('rotateCw', { className: 'arrow' }))),
    );
    app.append(card);
    return;
  }
  if (!v) {
    app.append(simpleCard('BandWith', S.invalidTitle, S.invalidBody));
    return;
  }
  if (v.updating) {
    app.append(simpleCard(`${S.kicker} · ${fill(S.from, { band: v.band_name })}`, fill(S.updatingTitle, { band: v.band_name }), S.updatingBody));
    return;
  }
  const rows: [string, string][] = [
    [S.client, v.client_name ?? ''],
    [S.event, v.event_name ?? ''],
    [S.date, longDate(v.event_date)],
    [S.validUntil, longDate(v.expires_at)],
  ].filter(([, x]) => !!x) as [string, string][];
  const signed = v.status === 'signed' && v.signed_at ? fill(S.signedOn, { date: longDate(v.signed_at) }) : '';
  app.append(
    h(
      'section',
      { class: 'card ink' },
      h('div', { class: 'kicker' }, `${S.kicker} · ${fill(S.from, { band: v.band_name })}`),
      h('h1', {}, v.title),
      signed ? h('div', { class: 'chips' }, h('span', { class: 'tag', 'data-testid': 'signed' }, signed)) : null,
      rows.length ? h('dl', { style: 'margin-top:20px' }, ...rows.flatMap(([k, x]) => [h('dt', {}, k), h('dd', {}, x)])) : null,
    ),
  );
  if (v.content?.trim()) {
    app.append(h('section', { class: 'card' }, h('h2', {}, S.terms), h('p', { class: 'pre', 'data-testid': 'terms' }, v.content)));
  }
  const status = h('p', { role: 'alert', class: 'small' });
  const button = h('button', { class: 'btn lime', type: 'button', 'data-testid': 'download' }, S.download, iconNode('arrowDown', { className: 'arrow' }));
  button.addEventListener('click', () => void downloadPdf(v, status, button));
  app.append(
    h(
      'section',
      // White: a lime button on a lime card had no edge, and read as plain words (12-26).
      { class: 'card noprint', 'data-testid': 'next-step' },
      h('h2', {}, signed ? S.download : S.nextTitle),
      signed ? null : h('p', {}, fill(S.nextBody, { band: v.band_name })),
      h('div', { class: 'stack' }, button),
      status,
    ),
  );
}

async function load() {
  if (!demo && (!/^[0-9a-f]{64}$/.test(token) || !SUPABASE_URL || !PUBLISHABLE_KEY)) {
    render(null);
    return;
  }
  app.replaceChildren(simpleCard('BandWith', S.loading, ''));
  let view: ContractView | null = null;
  let offline = false;
  try {
    view = await rpc<ContractView | null>('bw_contract_view', preview ? { p_token: token, p_preview: true } : { p_token: token });
  } catch {
    // No signal or the server is down: not a bad link.
    offline = true;
  }
  document.title = view ? `${S.kicker} · ${view.title} · ${view.band_name}` : `${S.kicker} · BandWith`;
  render(view, offline);
}

pageLargeText();
void load();
