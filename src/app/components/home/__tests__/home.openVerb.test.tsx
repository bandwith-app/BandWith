import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, act } from '@testing-library/react';

/**
 * Home's "Open" buttons (Your turn rows, Next up) are the verb: "Apri", not
 * the adjective "Aperta" that the plain "Open" entry holds (a poll or a
 * note is "open"). They use the "Open|verb" entry.
 */
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/app/hooks/useGigReadiness', () => ({
  useGigReadiness: () => ({ done: 1, total: 5, next: null }),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { setLocalePref } from '@/lib/i18n';
import { YourTurnList, type YourTurnHandlers } from '../YourTurnList';
import type { TurnItem } from '@/lib/yourTurn';

afterEach(async () => {
  cleanup();
  await act(() => setLocalePref('en'));
});

const handlers = (): YourTurnHandlers => ({
  onOpenEvent: vi.fn(),
  onOpenHold: vi.fn(),
  onPay: vi.fn(),
  onVote: vi.fn(),
  onBuildPoll: vi.fn(),
  onFollowUp: vi.fn(),
  onPractise: vi.fn(),
});

const items: TurnItem[] = [
  { kind: 'practise', id: 's1', songId: 'song1', title: 'So What', notes: 2, lastDate: '2026-11-21', sortKey: 'a' },
];

const VERB: Record<string, string> = { it: 'Apri', es: 'Abrir', fr: 'Ouvrir', de: 'Öffnen', pt: 'Abrir' };

describe('Home "Open" is the verb', () => {
  for (const [lang, verb] of Object.entries(VERB)) {
    it(`${lang}: ${verb}`, async () => {
      await act(() => setLocalePref(lang as never));
      render(<YourTurnList items={items} isAdmin={false} handlers={handlers()} />);
      const list = screen.getByTestId('your-turn');
      expect(list.textContent).toContain(verb);
    });
  }
});
