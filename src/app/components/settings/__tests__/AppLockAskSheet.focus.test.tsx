import { describe, it, expect, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';

// Codex audit 12-17 (05 #6): the question opened as a modal but Tab went on
// through the Home controls under it (tablet with a keyboard).
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true, getPlatform: () => 'ios' },
  registerPlugin: () => ({ set: async () => {} }),
}));
vi.mock('@/lib/supabase', () => ({ isDemoMode: false }));

import { AppLockAskSheet } from '../AppLockAskSheet';

describe('App lock question: keyboard', () => {
  it('takes the focus and keeps it inside while open', async () => {
    render(
      <>
        <button type="button">Home control</button>
        <AppLockAskSheet open kind="faceId" onAnswer={() => {}} onDismiss={() => {}} />
      </>,
    );
    screen.getByText('Home control').focus();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    const sheet = screen.getByTestId('app-lock-ask-sheet');
    expect(sheet.contains(document.activeElement)).toBe(true);
    expect(sheet.getAttribute('tabindex')).toBe('-1');
  });
});
