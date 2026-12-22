// @vitest-environment jsdom
/**
 * Dec 20 feedback 78 and 79: after Try again the gig's page reads what saved.
 * It said "No musicians on the lineup yet" under "Saved".
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { UnsavedPartsCard } from '../UnsavedPartsCard';
import { clearUnsavedPartsForTests, keepUnsavedParts, retryUnsavedParts } from '@/lib/unsavedEventParts';
import { showAppToast } from '@/lib/appToast';
import { throwIfRehearsalOff } from '@/lib/rehearsalRefusal';

vi.mock('@/lib/appToast', () => ({ showAppToast: vi.fn() }));
const gig = vi.hoisted(() => ({ cancelled: false }));
vi.mock('@/lib/services/cancelledMeanwhile', () => ({ isCancelledNow: vi.fn(async () => gig.cancelled) }));

afterEach(() => {
  cleanup();
  clearUnsavedPartsForTests();
  gig.cancelled = false;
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

  // Train 3 review, low 3: the gig was called off meanwhile, so asking its subs can never work.
  it('a part that can never save leaves the card and says why; the others are still tried', async () => {
    vi.mocked(showAppToast).mockClear();
    const tasks = vi.fn(async () => true);
    act(() =>
      keepUnsavedParts('e1', [
        { key: 'subs', count: 1, retry: async () => throwIfRehearsalOff({ code: '22023', message: 'This rehearsal is off or over' }) },
        { key: 'tasks', count: 1, retry: tasks },
      ]),
    );
    render(<UnsavedPartsCard eventId="e1" />);
    await tryAgain();
    expect(tasks).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('ed-unsaved-parts')).toBeNull();
    expect(showAppToast).toHaveBeenCalledTimes(1);
    expect(showAppToast).toHaveBeenCalledWith('The subs weren’t asked: the gig or the rehearsal is off, over, or still a draft or a quote.', 'error');
  });

  it('subs not asked for another reason stay on the card', async () => {
    act(() => keepUnsavedParts('e1', [{ key: 'subs', count: 1, retry: async () => throwIfRehearsalOff({ code: '57014', message: 'statement timeout' }) }]));
    render(<UnsavedPartsCard eventId="e1" />);
    await tryAgain();
    expect(screen.getByTestId('ed-unsaved-parts').querySelector('[data-part="subs"]')).not.toBeNull();
  });

  // Review M1: a slow Try again, the gig closed and opened again, Try again: invited twice.
  it('a slow Try again runs once, also from the card of a reopened page', async () => {
    let done!: (ok: boolean) => void;
    const retry = vi.fn(() => new Promise<boolean>((r) => { done = r; }));
    const onRetried = vi.fn();
    act(() => keepUnsavedParts('e1', [{ key: 'lineup', count: 3, retry }]));
    const first = render(<UnsavedPartsCard eventId="e1" />);
    await tryAgain();
    first.unmount();
    render(<UnsavedPartsCard eventId="e1" onRetried={onRetried} />);
    const again = screen.getByRole('button', { name: /Try again/ }) as HTMLButtonElement;
    expect(again.disabled).toBe(true);
    await act(async () => { void retryUnsavedParts('e1'); });
    expect(retry).toHaveBeenCalledTimes(1);
    await act(async () => done(true));
    // The reopened page reads what the first press saved.
    expect(onRetried).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('ed-unsaved-parts')).toBeNull();
  });

  // Review 4: Try again wrote the lineup of a gig another admin had cancelled, and invited people to it.
  it('a gig cancelled meanwhile: nothing is sent, it is said, and the parts stay', async () => {
    const retry = vi.fn(async () => true);
    act(() => keepUnsavedParts('e1', [{ key: 'lineup', count: 1, retry }, { key: 'invites', count: 2, retry }]));
    render(<UnsavedPartsCard eventId="e1" />);
    gig.cancelled = true;
    await tryAgain();
    expect(retry).not.toHaveBeenCalled();
    expect(showAppToast).toHaveBeenLastCalledWith('This event was cancelled meanwhile, so your changes weren’t saved. They’re still here.', 'error');
    expect(screen.getByTestId('ed-unsaved-parts').querySelectorAll('[data-part]').length).toBe(2);
    // Put back on: it goes.
    gig.cancelled = false;
    await tryAgain();
    expect(retry).toHaveBeenCalledTimes(2);
  });

  it('to-dos edited on a gig that was cancelled already are saved; invites never are (review 5)', async () => {
    const tasks = vi.fn(async () => true);
    const invites = vi.fn(async () => true);
    act(() => keepUnsavedParts('e1', [{ key: 'tasks', count: 1, onCancelled: true, retry: tasks }, { key: 'invites', count: 2, onCancelled: true, retry: invites }]));
    render(<UnsavedPartsCard eventId="e1" />);
    gig.cancelled = true;
    await tryAgain();
    expect(tasks).toHaveBeenCalledTimes(1);
    expect(invites).not.toHaveBeenCalled();
    expect(screen.getByTestId('ed-unsaved-parts').querySelectorAll('[data-part]').length).toBe(1);
  });

  // Review M3: the lineup saved, its invites refused.
  it('invites not sent are said, and sent again', async () => {
    act(() => keepUnsavedParts('e1', [{ key: 'invites', count: 2, retry: async () => true }]));
    render(<UnsavedPartsCard eventId="e1" />);
    expect(screen.getByTestId('ed-unsaved-parts').textContent).toContain('Lineup saved, but the invites were not sent.');
    expect(screen.getByTestId('ed-unsaved-parts').textContent).toContain('2 not sent');
    await tryAgain();
    expect(showAppToast).toHaveBeenCalledWith('Invites sent', 'success');
  });

  // R1: the lineup changed meanwhile.
  it('a lineup that changed meanwhile says ours was not saved and opens Edit lineup', () => {
    const onEditLineup = vi.fn();
    act(() => keepUnsavedParts('e1', [{ key: 'lineup', changed: true, count: 2, retry: async () => false }]));
    render(<UnsavedPartsCard eventId="e1" onEditLineup={onEditLineup} />);
    const card = screen.getByTestId('ed-unsaved-parts');
    expect(card.textContent).toContain('The lineup changed meanwhile. Yours was not saved.');
    expect(card.textContent).toContain('2 not on it');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    screen.getByRole('button', { name: 'Edit lineup' }).click();
    expect(onEditLineup).toHaveBeenCalledTimes(1);
  });
});
