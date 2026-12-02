// @vitest-environment jsdom
/**
 * Partner feedback 12-02 (#1): "Pinuccio accepted the quote · €302.50" only
 * sat in the inbox, among "opened the quote" rows; nothing told the admin.
 * Now money news gets a card of its own on the next open, once: what
 * happened, the amount, and the next step; several at once share one card.
 *
 * Why it escaped: the app only ever raised pop-ups for things a member must
 * answer (invites, polls); news an admin must act on had no path but the
 * inbox, and no test asked what an admin sees after a client accepts.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AnimatePresence } from 'motion/react';
import { FinanceAttentionPopup } from '../FinanceAttentionPopup';
import type { Notification } from '@/lib/services/notifications';
import {
  FINANCE_ATTENTION_MAX_AGE_DAYS,
  financeAttentionView,
  isFinanceAttention,
  markFinanceSeen,
  pendingFinanceAttention,
  readFinanceSeen,
} from '@/lib/financeAttention';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const NOW = Date.parse('2026-12-02T15:00:00Z');
const ago = (h: number) => new Date(NOW - h * 3_600_000).toISOString();
const BAND = 'band-sprucidi';
const admin = (id?: string | null) => id === BAND;

const accepted = (over: Partial<Notification> = {}): Notification =>
  ({
    id: 'n-acc',
    user_id: 'me',
    band_id: BAND,
    type: 'quote_accepted',
    title: 'Pinuccio accepted the quote',
    body: 'Wedding Rossi · €302.50',
    data: { kind: 'accepted', eventTitle: 'Wedding Rossi', ref: 'Q-2026-0014', accepted_name: 'Pinuccio', total: '€302.50', quote_id: 'q1', source: 'quote_link' },
    read: false,
    created_at: ago(3),
    ...over,
  }) as Notification;

const payment = (over: Partial<Notification> = {}): Notification =>
  ({
    id: 'n-pay',
    user_id: 'me',
    band_id: BAND,
    type: 'payment_received',
    title: 'Payment received',
    body: '450.00 USD · Rooftop Party',
    data: { transaction_id: 't1', event_id: 'e1', amount: 450, currency: 'USD' },
    read: false,
    created_at: ago(1),
    ...over,
  }) as Notification;

describe('which notifications get the money card', () => {
  it('an accepted quote and a recorded payment do; opened, viewed and messages stay in the inbox', () => {
    expect(isFinanceAttention(accepted(), admin, NOW)).toBe(true);
    expect(isFinanceAttention(payment(), admin, NOW)).toBe(true);
    for (const type of ['quote_viewed', 'quote_message', 'quote_declined', 'quote_received', 'event_invite'])
      expect(isFinanceAttention(accepted({ type: type as Notification['type'] }), admin, NOW), type).toBe(false);
  });

  it('only for admins of that band, only unread, only recent', () => {
    expect(isFinanceAttention(accepted({ band_id: 'other-band' }), admin, NOW)).toBe(false);
    expect(isFinanceAttention(accepted({ read: true }), admin, NOW)).toBe(false);
    expect(isFinanceAttention(accepted({ created_at: ago(24 * (FINANCE_ATTENTION_MAX_AGE_DAYS + 1)) }), admin, NOW)).toBe(false);
  });

  it("the lineup's payment heads-up (no amount) is not one", () => {
    expect(isFinanceAttention(payment({ data: { event_id: 'e1' } }), admin, NOW)).toBe(false);
  });

  it('shown once: closed or opened, it never comes back on this device', () => {
    const list = [accepted(), payment()];
    expect(pendingFinanceAttention(list, { userId: 'me', isAdminOfBand: admin, now: NOW }).map((n) => n.id)).toEqual(['n-pay', 'n-acc']);
    markFinanceSeen('me', ['n-pay', 'n-acc']);
    expect([...readFinanceSeen('me')]).toEqual(['n-pay', 'n-acc']);
    expect(pendingFinanceAttention(list, { userId: 'me', isAdminOfBand: admin, now: NOW })).toEqual([]);
    // Per person: someone else signing in on the same phone still gets theirs.
    expect(pendingFinanceAttention(list, { userId: 'other', isAdminOfBand: admin, now: NOW })).toHaveLength(2);
  });
});

describe('what the card says', () => {
  it('who accepted, the amount on its own, the gig and the quote number, and the next step', () => {
    expect(financeAttentionView(accepted())).toEqual({
      eyebrow: 'QUOTE ACCEPTED',
      headline: 'Pinuccio accepted the quote',
      amount: '€302.50',
      context: 'Wedding Rossi · Q-2026-0014',
      cta: 'Open the quote',
    });
  });

  it('a recorded payment: amount in the band currency, the gig, Open finance', () => {
    expect(financeAttentionView(payment())).toMatchObject({ eyebrow: 'PAYMENT RECEIVED', amount: '$450.00', context: 'Rooftop Party', cta: 'Open finance' });
  });

  it('an older notification without the details still reads (amount from the body)', () => {
    const v = financeAttentionView(accepted({ data: { quote_id: 'q1' } }));
    expect(v).toMatchObject({ headline: 'The client accepted the quote', amount: '€302.50', context: 'Wedding Rossi' });
  });
});

describe('the money card', () => {
  const Host = ({ items, onOpen = vi.fn(), onLater = vi.fn() }: { items: Notification[]; onOpen?: (n: Notification) => void; onLater?: () => void }) => (
    <AnimatePresence>
      <FinanceAttentionPopup items={items} onOpen={onOpen} onLater={onLater} />
    </AnimatePresence>
  );

  it('one: a modal alert with what happened, the amount and the next step', () => {
    const onOpen = vi.fn();
    render(<Host items={[accepted()]} onOpen={onOpen} />);
    const card = screen.getByRole('alertdialog', { name: 'Pinuccio accepted the quote' });
    expect(card.getAttribute('aria-modal')).toBe('true');
    // On <body>, so no hub or Duo pane clips it.
    expect(card.parentElement).toBe(document.body);
    expect(card.textContent).toContain('€302.50');
    expect(card.textContent).toContain('Wedding Rossi · Q-2026-0014');
    fireEvent.click(screen.getByRole('button', { name: /Open the quote/ }));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: 'n-acc' }));
  });

  it('several: one card listing them, each opens its own; the rest wait in the inbox', () => {
    const onOpen = vi.fn();
    const many = [payment(), accepted(), ...[1, 2, 3].map((i) => accepted({ id: `n-${i}`, data: { accepted_name: `Client ${i}`, total: `€${i}00.00` } }))];
    render(<Host items={many} onOpen={onOpen} />);
    expect(screen.getByRole('alertdialog', { name: 'While you were away' })).toBeTruthy();
    expect(screen.getByText('5 MONEY UPDATES')).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
    expect(screen.getByText('+1 more in your inbox')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Pinuccio accepted the quote · €302.50/ }));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: 'n-acc' }));
  });

  it('the card takes focus without the browser focus ring (seen on the Duo, 12-02)', () => {
    render(<Host items={[accepted()]} />);
    const card = screen.getByRole('alertdialog');
    // Focus trap focuses the card itself (tabIndex -1); WebKit then drew a
    // blue ring around the whole lime card. Same rule as the other sheets.
    expect(card.getAttribute('tabindex')).toBe('-1');
    expect(card.className.split(/\s+/)).toContain('outline-none');
  });

  it('Later, Close, the dimmed screen and Escape all put it away', () => {
    const onLater = vi.fn();
    render(<Host items={[accepted()]} onLater={onLater} />);
    fireEvent.click(screen.getByRole('button', { name: 'Later' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(document.querySelector('.bw-pane-dialog') as HTMLElement);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onLater).toHaveBeenCalledTimes(4);
  });
});

describe('in the app', () => {
  const NODE_FS = 'node:fs';
  it('waits for the urgent pop-up, the RSVP and poll sheets, the tour, What’s new, other layers and typing', async () => {
    const { readFileSync } = (await import(/* @vite-ignore */ NODE_FS)) as { readFileSync: (p: string, e: 'utf8') => string };
    const app = readFileSync(`${(globalThis as unknown as { process: { cwd(): string } }).process.cwd()}/src/app/AuthenticatedApp.tsx`, 'utf8');
    expect(app).toMatch(
      /showFinanceAttention =\s*financePending\.length > 0 && !urgentNotification && !rsvpNotification && !pollNotification && !showAdminTour && !whatsNewOpen && !layerOpen && !typing;/,
    );
    expect(app).toContain('{showFinanceAttention && (');
    // Closing or opening it marks every card it showed as seen.
    expect(app.match(/settleFinanceAttention\(financePending\.map\(\(n\) => n\.id\)\)/g)).toHaveLength(2);
  });
});
