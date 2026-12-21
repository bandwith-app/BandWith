import { describe, it, expect, afterEach, vi } from 'vitest';
import { showAppToast, dismissAppToast, APP_TOAST_EVENT, APP_TOAST_DISMISS_EVENT, type AppToast } from '../appToast';

describe('app toast ids (12-20 #142 #144 review L5)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('showAppToast returns an id, and two toasts with the same message get different ones', () => {
    const seen: AppToast[] = [];
    const on = (e: Event) => seen.push((e as CustomEvent<AppToast>).detail);
    window.addEventListener(APP_TOAST_EVENT, on);
    const a = showAppToast('Marked as declined', 'success');
    const b = showAppToast('Marked as declined', 'success');
    window.removeEventListener(APP_TOAST_EVENT, on);
    expect(a).toBeTruthy();
    expect(a).not.toBe(b);
    expect(seen.map((d) => d.id)).toEqual([a, b]);
  });

  it('dismissAppToast sends the id, not the text; no id, nothing', () => {
    const seen: unknown[] = [];
    const on = (e: Event) => seen.push((e as CustomEvent).detail);
    window.addEventListener(APP_TOAST_DISMISS_EVENT, on);
    dismissAppToast('t9');
    dismissAppToast(undefined);
    dismissAppToast('');
    window.removeEventListener(APP_TOAST_DISMISS_EVENT, on);
    expect(seen).toEqual([{ id: 't9' }]);
  });
});
