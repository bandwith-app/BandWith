// @vitest-environment jsdom
/**
 * Dec 20 feedback 78 and 79: after Try again the gig's page reads what saved.
 * It said "No musicians on the lineup yet" under "Saved".
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { UnsavedPartsCard } from '../UnsavedPartsCard';
import { clearUnsavedPartsForTests, keepUnsavedParts } from '@/lib/unsavedEventParts';

vi.mock('@/lib/appToast', () => ({ showAppToast: vi.fn() }));

afterEach(() => {
  cleanup();
  clearUnsavedPartsForTests();
});

const tryAgain = () => act(async () => screen.getByRole('button', { name: 'Try again' }).click());

describe('UnsavedPartsCard', () => {
  it('tells the page to read the parts again once they saved', async () => {
    const onRetried = vi.fn();
    const saved: string[] = [];
    act(() => keepUnsavedParts('e1', [{ key: 'lineup', count: 3, retry: async () => !!saved.push('lineup') }]));
    render(<UnsavedPartsCard eventId="e1" onRetried={() => onRetried([...saved])} />);
    await tryAgain();
    expect(onRetried).toHaveBeenCalledTimes(1);
    expect(onRetried).toHaveBeenCalledWith(['lineup']);
    expect(screen.queryByTestId('ed-unsaved-parts')).toBeNull();
  });

  it('also when only some saved: the rest stays on the card', async () => {
    const onRetried = vi.fn();
    act(() =>
      keepUnsavedParts('e1', [
        { key: 'lineup', count: 3, retry: async () => true },
        { key: 'tasks', count: 1, retry: async () => false },
      ]),
    );
    render(<UnsavedPartsCard eventId="e1" onRetried={onRetried} />);
    await tryAgain();
    expect(onRetried).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('ed-unsaved-parts').querySelector('[data-part="lineup"]')).toBeNull();
    expect(screen.getByTestId('ed-unsaved-parts').querySelector('[data-part="tasks"]')).not.toBeNull();
  });
});
