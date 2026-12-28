import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act, within } from '@testing-library/react';

// 2.0: a new quote is one page. Who, when, where and who plays are there at once,
// the rest folded saying what it holds; only the day is needed to send, and the
// page says what is missing without standing in the way.
// Made-up band and client (New York).

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] }, refreshMembers: vi.fn() }),
  useOptionalBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] } }),
}));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: 'u-me' } }) }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
// The band's own list: it settles the fee, the deposit (50%) and the validity by itself.
vi.mock('@/lib/services/pricing', async (orig) => {
  const real = (await orig()) as Record<string, unknown> & { DEFAULT_BAND_PRICING: object };
  const list = { ...real.DEFAULT_BAND_PRICING, country: 'US', currency: 'USD', default_deposit_rate: 50, default_validity_days: 21 };
  return { ...real, getBandPricing: vi.fn(async () => list) };
});
vi.mock('@/app/components/ui/TimePicker', () => ({
  TimePicker: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => <input data-testid="time" value={value} onChange={(e) => onChange(e.target.value)} />,
}));
const usual = vi.hoisted(() => ({ sets: null as null | { count: number; minutes: number } }));
vi.mock('@/lib/usualSets', async (orig) => ({ ...(await orig<typeof import('@/lib/usualSets')>()), getUsualSets: async () => usual.sets }));
vi.mock('@/lib/services/location', () => ({ calculateTravelDistance: vi.fn(async () => null), venueFields: () => ({}) }));
vi.mock('@/lib/recentVenues', async (orig) => ({
  ...(await orig<typeof import('@/lib/recentVenues')>()),
  getRecentVenues: async () => [],
}));
// The phone's page, not the tablet composer.
vi.mock('@/app/components/composer/Composer', async (orig) => ({
  ...(await orig<typeof import('@/app/components/composer/Composer')>()),
  useComposerLayout: () => ({ composer: false, landscape: false }),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { QuoteCreationWizard } from '../QuoteCreationWizard';

vi.mock('../QuoteSendPreview', () => ({ QuoteSendPreview: () => <div data-testid="send-preview" /> }));

afterEach(() => {
  cleanup();
  localStorage.clear();
});
const open = async (initialData?: object) => {
  const onCreate = vi.fn();
  render(<QuoteCreationWizard onClose={vi.fn()} onCreate={onCreate} initialData={initialData as never} />);
  await screen.findByRole('heading', { name: 'New quote' });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });
  return onCreate;
};
const send = () => fireEvent.click(screen.getByRole('button', { name: 'Preview & send' }));

describe('the sets nobody has picked (F6)', () => {
  const lineup = () => screen.getByTestId('quote-one-page').textContent;
  const ends = (v: string) => fireEvent.change(screen.getAllByTestId('time')[1], { target: { value: v } });
  afterEach(() => {
    usual.sets = null;
  });
  it('fit the hours and follow them, and don’t count as typing', async () => {
    await open();
    expect(lineup()).toContain('3 sets of 45 min');
    ends('21:00');
    expect(lineup()).toContain('1 set of 60 min');
  });
  it('are the band’s own from its last quote', async () => {
    usual.sets = { count: 2, minutes: 75 };
    await open();
    expect(lineup()).toContain('2 sets of 75 min');
  });
  it('picked, they stay; a shorter night shortens them, and what is sent never has more music than hours', async () => {
    const onCreate = await open({ numberOfSets: 3, setDuration: 60, clientName: 'Nora Blake', eventDate: '2027-02-20' });
    expect(lineup()).toContain('3 sets of 60 min');
    ends('22:00');
    expect(lineup()).toContain('3 sets of 30 min');
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await vi.waitFor(() => expect(onCreate).toHaveBeenCalled());
    expect(onCreate.mock.calls[0][0]).toMatchObject({ numberOfSets: 3, setDuration: 30 });
  });
});

describe('2.0: a new quote on one page', () => {
  it('who, when, where and who plays come first, the rest under More tools, closed', async () => {
    await open();
    const page = screen.getByTestId('quote-one-page').textContent || '';
    const at = ['Client', 'Client email', 'Date', 'Starts', 'Ends', 'Place', 'Lineup', 'More tools', 'Price and discount', 'Sales tax', 'Deposit', 'Travel, sound and hotel', 'Kind of event and details', 'Terms and options'].map((w) => page.indexOf(w));
    expect(at).not.toContain(-1);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    for (const fold of within(screen.getByTestId('quote-extras')).getAllByRole('button')) expect(fold.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('button', { name: /^next/i })).toBeNull();
    // What a closed row holds is on it.
    expect(screen.getByTestId('quote-deposit').textContent).toMatch(/50% · \$/);
  });

  it('with the phone’s text enlarged only the button stays at the bottom: the total and what is missing scroll with the form', async () => {
    const together = () => {
      const page = screen.getByTestId('quote-one-page');
      const missing = screen.getByTestId('quote-date-needed');
      const button = screen.getByRole('button', { name: 'Preview & send' });
      // The box that scrolls holds the form.
      let box: HTMLElement = page;
      while (!/overflow-y-auto/.test(box.className)) box = box.parentElement!;
      return [screen.getByTestId('quote-estimate'), missing, button].map((x) => box.contains(x));
    };
    await open();
    expect(together()).toEqual([false, false, false]);
    cleanup();
    document.body.classList.add('bw-large-text');
    await open();
    expect(together()).toEqual([true, true, false]);
    // Said again after a tap: beside the button that was tapped, not at the end of the form.
    send();
    expect(screen.getByTestId('quote-date-needed').getAttribute('role')).toBe('alert');
    expect(together()).toEqual([true, false, false]);
    document.body.classList.remove('bw-large-text');
  });

  it('Preview & send with no day scrolls to the date once the line is beside the button (it makes the bar taller), at every tap', async () => {
    document.body.classList.add('bw-large-text');
    const seen: unknown[] = [];
    const real = Element.prototype.scrollIntoView;
    try {
      await open();
      Element.prototype.scrollIntoView = function (this: Element) {
        const line = document.querySelector('[data-testid="quote-date-needed"]')!;
        seen.push([this.getAttribute('data-testid'), line.getAttribute('role'), !!line.closest('.overflow-y-auto')]);
      };
      send();
      expect(seen).toEqual([['quote-row-date', 'alert', false]]);
      send();
      expect(seen).toHaveLength(2);
    } finally {
      Element.prototype.scrollIntoView = real;
      document.body.classList.remove('bw-large-text');
    }
  });

  it('at the normal size the date is centered too, as before', async () => {
    const real = Element.prototype.scrollIntoView;
    try {
      await open();
      const spy = vi.fn();
      Element.prototype.scrollIntoView = spy;
      send();
      expect(spy.mock.calls).toEqual([[{ block: 'center', behavior: 'smooth' }]]);
    } finally {
      Element.prototype.scrollIntoView = real;
    }
  });

  it('no day yet: it says so, Preview & send says it again and sends nothing', async () => {
    const onCreate = await open();
    const line = screen.getByTestId('quote-date-needed');
    expect(line.getAttribute('role')).toBeNull();
    send();
    expect(screen.getByTestId('quote-date-needed').getAttribute('role')).toBe('alert');
    expect(screen.queryByTestId('send-preview')).toBeNull();
    expect(onCreate).not.toHaveBeenCalled();
  });

  it('with a day and no client’s name: what is missing is said, and the preview opens all the same', async () => {
    await open({ eventDate: '2027-06-12' });
    expect(screen.queryByTestId('quote-date-needed')).toBeNull();
    expect(screen.getByTestId('quote-still-missing').textContent).toBe('Still missing: the client’s name.');
    fireEvent.change(screen.getByLabelText('Client'), { target: { value: 'Maya Chen' } });
    expect(screen.queryByTestId('quote-still-missing')).toBeNull();
    send();
    expect(await screen.findByTestId('send-preview')).toBeTruthy();
  });

  it('what was typed in a row stays when the row is folded again', async () => {
    await open();
    const row = within(screen.getByTestId('quote-event')).getAllByRole('button')[0];
    fireEvent.click(row);
    fireEvent.change(screen.getByLabelText('Client phone'), { target: { value: '+1 718 555 0142' } });
    fireEvent.click(row);
    expect(screen.getByTestId('quote-event').textContent).toContain('+1 718 555 0142');
    fireEvent.click(row);
    expect((screen.getByLabelText('Client phone') as HTMLInputElement).value).toBe('+1 718 555 0142');
  });
});
