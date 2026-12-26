import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';

// Part U · U1.8, one clock per language: the rehearsal wizard
// (shot-rehearsal-wizard capture) shows its times on the English 12-hour clock.
const band = vi.hoisted(() => ({ isAdmin: true }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'band-1', name: 'Testcento' }, bands: [], isAdmin: band.isAdmin }),
}));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/supabase', () => {
  const result = Promise.resolve({ data: null, error: null });
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? result.then.bind(result) : chain),
    apply: () => chain,
  });
  return { supabase: chain };
});
vi.mock('@/lib/services/songs', () => ({
  getSongs: vi.fn(async () => ({ data: [], error: null })),
  getSetlists: vi.fn(async () => ({ data: [], error: null })),
  getSetlist: vi.fn(async () => ({ data: null, error: null })),
  getSetlistSongIds: vi.fn(async () => ({ data: [], error: null })),
}));
// The date field as a plain input showing its value.
vi.mock('@/app/components/ui/DatePicker', async (orig) => ({
  ...(await orig<typeof import('@/app/components/ui/DatePicker')>()),
  DatePicker: ({ id, value }: { id?: string; value?: string }) => <input id={id} data-testid={id} value={value || ''} readOnly />,
}));
vi.mock('@/lib/services/eventTasks', () => ({ listEventTasks: vi.fn(async () => ({ data: [], error: null })) }));
vi.mock('@/lib/services/pricing', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/pricing')>()),
  getBandPricing: vi.fn(() => new Promise(() => {})),
}));

// The shared setup mocks ResizeObserver with an arrow function, which
// vitest 4 cannot call with `new`.
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const drafts = vi.hoisted(() => ({ save: vi.fn(), del: vi.fn() }));
vi.mock('@/lib/wizardDrafts', async (orig) => ({
  ...(await orig<typeof import('@/lib/wizardDrafts')>()),
  saveEventDraft: drafts.save,
  deleteEventDraft: drafts.del,
}));

// The wide composer (iPad, web) with the band's free hours for the day.
const layout = vi.hoisted(() => ({ composer: false }));
vi.mock('@/app/components/composer/Composer', async (orig) => ({
  ...(await orig<typeof import('@/app/components/composer/Composer')>()),
  useComposerLayout: () => ({ composer: layout.composer, landscape: true }),
}));
vi.mock('@/lib/bandAvailability', async (orig) => ({
  ...(await orig<typeof import('@/lib/bandAvailability')>()),
  useBandFreeDays: () => null,
  useBandFreeSlots: () => ['18:00', '19:00', '20:00', '21:00'].map((slotStart) => ({ slotStart, free: 3, total: 4 })),
}));

import { RehearsalCreationWizard } from '../RehearsalCreationWizard';

afterEach(cleanup);

const rehearsal = { id: 7, eventId: 'evt-7', title: 'Weekly rehearsal', status: 'CONFIRMED', eventType: 'rehearsal', date: '2099-12-08', time: '19:00', endTime: '22:00', location: 'Blackbox Studios' };

describe('rehearsal wizard clock', () => {
  it('English: start and end on the 12-hour clock', () => {
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={vi.fn()} editingEvent={rehearsal as never} />);
    const text = document.body.textContent || '';
    expect(text).toContain('7 PM');
    expect(text).toContain('10 PM');
    expect(text).not.toMatch(/\b19:00\b|\b22:00\b/);
  });

  it("English: Who's free hour bars on the 12-hour clock", () => {
    layout.composer = true;
    try {
      render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={vi.fn()} initialDate="2099-12-08" />);
      const bars = [...document.querySelectorAll('[role=list]')].find((l) => l.querySelector('[role=img][aria-label$="of 4 free"]'))!;
      expect(bars).toBeTruthy();
      expect(bars.textContent).toBe('6 PM7 PM8 PM9 PM');
      expect(bars.querySelector('[role=img]')?.getAttribute('aria-label')).toMatch(/^6 PM: /);
      // The live preview's Start and End tiles too.
      expect(document.body.textContent).not.toMatch(/(1[3-9]|2[0-3]):00/);
    } finally {
      layout.composer = false;
    }
  });

  it('on a tablet and a computer: the phone’s card of rows in columns, no numbered boxes and no count', () => {
    layout.composer = true;
    try {
      render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={vi.fn()} initialDate="2099-12-08" />);
      const composer = document.querySelector('[data-bw-composer]')!;
      expect(composer.querySelector('[data-testid=rehearsal-rows] [data-testid=rehearsal-row-place]')).toBeTruthy();
      expect(composer.querySelector('[data-testid=rehearsal-extras]')).toBeTruthy();
      expect(composer.querySelector('[data-testid=rehearsal-still-missing]')).toBeTruthy();
      expect(composer.textContent).not.toMatch(/of \d ready/);
    } finally {
      layout.composer = false;
    }
  });
});
