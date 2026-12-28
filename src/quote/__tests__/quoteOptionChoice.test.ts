import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pageListeners } from '@/test/pageListeners';
import type { ClientQuoteOption, QuoteLinkView } from '../types';
import { QUOTE_STRINGS } from '../strings';

/**
 * Point 8 (owner, 12-15: "choice = acceptance"): the real /quote.html
 * script in jsdom. On a quote with options the client picks one card and
 * accepts it in the same step; the server gets the option (migration 245).
 */
const S = QUOTE_STRINGS.en;
const TOKEN = 'b'.repeat(64);

const option = (id: string, label: string, total: number, deposit: number): ClientQuoteOption => ({
  id,
  label,
  detail: `${label} detail`,
  total,
  choice: {
    items: [{ label: 'MAIN BAND', detail: label, amount: total }],
    subtotal: total,
    discount: 0,
    net: total,
    vatLabel: 'Sales tax 0%',
    vat: 0,
    total,
    totalLabel: `$${total}`,
    deposit: { percent: 30, amount: deposit },
    lineup: label,
  },
});

const base = (over: Partial<QuoteLinkView> = {}): QuoteLinkView => ({
  status: 'viewed',
  lang: 'en',
  band_name: 'The Night Shift',
  client_name: 'Emma Carter',
  version: 3,
  updated_at: null,
  pdf_url: null,
  accepted_name: null,
  accepted_at: null,
  declined_at: null,
  decline_reason: null,
  expired: false,
  messages: [],
  quote: {
    v: 1,
    ref: 'Q-2026-0042',
    title: 'Rooftop wedding',
    items: [{ label: 'MAIN BAND', detail: '5 musicians', amount: 3600 }],
    currency: 'USD',
    subtotal: 3600,
    discount: 0,
    net: 3600,
    vatLabel: 'Sales tax 0%',
    vat: 0,
    total: 3600,
    totalLabel: '$3,600',
    deposit: { percent: 30, amount: 1080 },
    options: [option('opt-1', 'Quartet', 3000, 900), option('opt-2', 'Six-piece', 4200, 1260)],
  },
  ...over,
});

let answers: Record<string, (body: Record<string, unknown>) => QuoteLinkView | null>;
let calls: { fn: string; body: Record<string, unknown> }[];

async function openPage() {
  vi.resetModules();
  document.body.innerHTML = '<main id="app"></main>';
  window.history.replaceState(null, '', `/quote.html?t=${TOKEN}`);
  await import('../../quote');
  await vi.advanceTimersByTimeAsync(0);
}
const app = () => document.getElementById('app') as HTMLElement;
const button = (text: string) => [...app().querySelectorAll('button')].find((b) => b.textContent?.includes(text)) as HTMLButtonElement;
const cards = () => [...app().querySelectorAll<HTMLLabelElement>('[data-testid="quote-option"]')];
const type = (id: string, value: string) => {
  const el = document.getElementById(id) as HTMLInputElement;
  el.value = value;
};
const tick = () => {
  const box = document.getElementById('acc-check') as HTMLInputElement;
  box.checked = true;
};
const pick = async (i: number) => {
  const input = cards()[i].querySelector('input') as HTMLInputElement;
  input.checked = true;
  input.dispatchEvent(new Event('change'));
  await vi.advanceTimersByTimeAsync(0);
};

let closePage: () => void;
beforeEach(() => {
  closePage = pageListeners();
  vi.useFakeTimers();
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
  calls = [];
  answers = {};
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: { body: string }) => {
      const fn = String(url).split('/rpc/')[1];
      const body = JSON.parse(init.body) as Record<string, unknown>;
      calls.push({ fn, body });
      const out = answers[fn]?.(body) ?? null;
      return { ok: true, status: 200, json: async () => out } as Response;
    }),
  );
});

afterEach(() => {
  closePage();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('the client chooses an option, and that is the acceptance (point 8)', () => {
  it('shows the options as cards to choose from', async () => {
    answers.bw_quote_link_view = () => base();
    answers.bw_quote_link_seen = () => base();
    await openPage();
    expect(cards()).toHaveLength(2);
    expect(app().textContent).toContain(S.chooseTitle);
    expect(cards().map((c) => c.querySelector('input')?.getAttribute('type'))).toEqual(['radio', 'radio']);
  });

  it('asks for a choice before accepting, and sends nothing', async () => {
    answers.bw_quote_link_view = () => base();
    answers.bw_quote_link_seen = () => base();
    await openPage();
    type('acc-name', 'Emma Carter');
    tick();
    button(S.accept).click();
    await vi.advanceTimersByTimeAsync(0);
    expect(app().textContent).toContain(S.needOption);
    expect(calls.some((c) => c.fn === 'bw_quote_link_respond')).toBe(false);
  });

  it('picking a card shows that option: its rows, total and deposit', async () => {
    answers.bw_quote_link_view = () => base();
    answers.bw_quote_link_seen = () => base();
    await openPage();
    await pick(1);
    expect(cards()[1].className).toContain('on');
    expect(app().querySelector('[data-testid="accept-deposit"]')?.textContent).toMatch(/1,260/);
    expect(app().querySelector('[data-testid="action-bar"]')?.textContent).toMatch(/4,200/);
  });

  it('accepts the chosen option in one step: name, box, the option, the version on screen', async () => {
    answers.bw_quote_link_view = () => base();
    answers.bw_quote_link_seen = () => base();
    answers.bw_quote_link_respond = () =>
      base({
        status: 'accepted',
        version: 4,
        accepted_name: 'Emma Carter',
        accepted_at: new Date().toISOString(),
        quote: { ...base().quote, ...base().quote.options![1].choice!, options: undefined, chosenOption: { id: 'opt-2', label: 'Six-piece', of: 2 } },
      });
    await openPage();
    await pick(1);
    type('acc-name', 'Emma Carter');
    tick();
    button(S.accept).click();
    await vi.advanceTimersByTimeAsync(0);
    const respond = calls.find((c) => c.fn === 'bw_quote_link_respond');
    expect(respond?.body).toMatchObject({ p_action: 'accept', p_name: 'Emma Carter', p_version: 3, p_option: 'opt-2' });
    expect(app().querySelector('[data-testid="accepted-option"]')?.textContent).toBe('Accepted option: Six-piece');
  });

  it('a quote without choosable options is accepted as before, with no p_option', async () => {
    const plain = base();
    plain.quote.options = plain.quote.options!.map(({ label, detail, total }) => ({ label, detail, total }));
    answers.bw_quote_link_view = () => plain;
    answers.bw_quote_link_seen = () => plain;
    answers.bw_quote_link_respond = () => ({ ...plain, status: 'accepted', accepted_name: 'Emma Carter', accepted_at: new Date().toISOString() });
    await openPage();
    expect(cards()).toHaveLength(0);
    type('acc-name', 'Emma Carter');
    tick();
    button(S.accept).click();
    await vi.advanceTimersByTimeAsync(0);
    const respond = calls.find((c) => c.fn === 'bw_quote_link_respond');
    expect(respond?.body).toMatchObject({ p_action: 'accept', p_version: 3 });
    expect(respond?.body).not.toHaveProperty('p_option');
  });

  it('every language has the words for it', () => {
    for (const [l, s] of Object.entries(QUOTE_STRINGS)) {
      for (const k of ['chooseTitle', 'chooseNote', 'chosen', 'needOption', 'acceptedChoice', 'optionsChanged'] as const) {
        expect(s[k], `${l}.${k}`).toBeTruthy();
      }
      expect(s.acceptedChoice, l).toContain('{option}');
    }
  });
});

const PAGE = import.meta.glob('../../../quote.html', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

// Codex audit 12-17 (01 #13): choosing an option clears the accepted PDF (245);
// the final email says the page can save it as a PDF, so it can. No other is made: "on its way" never ended.
describe('the final quote with no PDF', () => {
  it('offers Save as PDF, and promises no other', async () => {
    const accepted = base({
      status: 'accepted',
      accepted_name: 'Emma Carter',
      accepted_at: '2026-12-17T15:00:00Z',
      pdf_url: null,
      quote: { ...base().quote, options: undefined, chosenOption: { id: 'opt-2', label: 'Six-piece', detail: null, of: 2 } } as QuoteLinkView['quote'],
    });
    answers.bw_quote_link_view = () => accepted;
    answers.bw_quote_link_seen = () => accepted;
    await openPage();
    expect(app().textContent).not.toContain(S.pdfPending);
    const save = button(S.savePdf);
    expect(save).toBeTruthy();
    const print = vi.fn();
    vi.stubGlobal('print', print);
    save.click();
    expect(print).toHaveBeenCalled();
  });
});

describe('the page keeps clear of the screen edges (Duo closed: the status column on the right)', () => {
  it('pads the sides by the safe area too', () => {
    const body = /body \{[^}]*\}/.exec(Object.values(PAGE)[0])?.[0] ?? '';
    expect(body).toMatch(/max\(16px, env\(safe-area-inset-right\)\)/);
    expect(body).toMatch(/max\(16px, env\(safe-area-inset-left\)\)/);
  });
});
