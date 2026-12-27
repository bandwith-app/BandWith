import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pageListeners } from '@/test/pageListeners';
import type { ClientQuoteOption, QuoteLinkView } from '../types';
import { QUOTE_STRINGS } from '../strings';
import { GLYPHS as APP_ICONS } from '../../app/components/icons/glyphs';

/**
 * Owner rule (12-15): the client's quote page uses BandWith's own icons,
 * never a unicode or emoji glyph (iOS drew the ↗ of the buttons as a blue
 * emoji box even with U+FE0E). The page has no React, so the icons are the
 * same paths as src/app/components/icons/custom-icons.tsx, inline SVG.
 */
void QUOTE_STRINGS;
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

const GLYPHS = /[\u2190-\u21FF\u2600-\u27BF\u2B00-\u2BFF\uFE0F\uFE0E]|\uD83C|\uD83D|\uD83E/;
// The app's paths live in icons/glyphs.ts (custom-icons.tsx draws ArrowUpRight and Check from it).
const iconPath = (name: 'ArrowUpRight' | 'Check') => (name === 'ArrowUpRight' ? APP_ICONS.arrowUpRight : APP_ICONS.check).d;
const paths = (root: ParentNode) => [...root.querySelectorAll('svg path')].map((p) => p.getAttribute('d'));

describe("the client's page draws BandWith's icons, never a glyph", () => {
  it('the buttons carry our ArrowUpRight, no ↗', async () => {
    answers.bw_quote_link_seen = () => base();
    await openPage();
    const arrows = [...app().querySelectorAll('.arrow')];
    expect(arrows.length).toBeGreaterThan(0);
    for (const a of arrows) {
      expect(a.getAttribute('aria-hidden')).toBe('true');
      expect(paths(a)).toEqual([iconPath('ArrowUpRight')]);
    }
    expect(GLYPHS.test(app().textContent ?? '')).toBe(false);
  });

  it('a step done carries our Check, no ✓', async () => {
    answers.bw_quote_link_seen = () => base({ status: 'accepted', accepted_name: 'Emma Carter', accepted_at: '2026-12-15T15:00:00Z' });
    await openPage();
    const done = app().querySelector('.step .st svg');
    expect(done).not.toBeNull();
    expect(paths(done!.parentElement!)).toEqual([iconPath('Check')]);
    expect(GLYPHS.test(app().textContent ?? '')).toBe(false);
  });

  it('the paths are the app icons as they are now', () => {
    expect(iconPath('ArrowUpRight')).toBeTruthy();
    expect(iconPath('Check')).toBeTruthy();
  });
});
