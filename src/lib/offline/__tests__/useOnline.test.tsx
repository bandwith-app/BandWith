import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { setDeviceNetworkState } from '../networkState';
import { useOnline } from '../useOnline';

afterEach(() => {
  cleanup();
  setDeviceNetworkState(true);
});

describe('useOnline', () => {
  it('is online again even when the app writes it down after this listener heard the event', async () => {
    setDeviceNetworkState(false);
    const h = renderHook(() => useOnline());
    expect(h.result.current).toBe(false);
    const writes = () => setDeviceNetworkState(true);
    window.addEventListener('online', writes);
    window.dispatchEvent(new Event('online'));
    await waitFor(() => expect(h.result.current).toBe(true));
    window.removeEventListener('online', writes);
  });
});
