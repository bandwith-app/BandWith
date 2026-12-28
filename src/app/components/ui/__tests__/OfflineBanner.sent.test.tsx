/** Walk 3-T, noticed: "Back online · up to date" on the strip with "1 change sent" in a message below, over the answers: one place says it. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { OfflineBanner } from '../OfflineBanner';

afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('what was sent is said by the strip', () => {
  const sent = { words: 'Back online · 1 change sent', at: 1 };
  it('in place of "up to date", for as long as the strip says anything', () => {
    vi.useFakeTimers();
    const { rerender } = render(<OfflineBanner isOnline={false} wasOffline={false} />);
    rerender(<OfflineBanner isOnline wasOffline />);
    rerender(<OfflineBanner isOnline wasOffline sent={sent} />);
    expect(screen.getByText('Back online · 1 change sent')).toBeInTheDocument();
    expect(screen.queryByText('Back online · up to date')).toBeNull();
    act(() => { vi.advanceTimersByTime(5000); });
    expect(screen.queryByText('Back online · up to date')).toBeNull();
  });

  it('over a page without the strip: said there, once', () => {
    const onSay = vi.fn();
    const { rerender } = render(<OfflineBanner isOnline wasOffline={false} page="home" onSay={onSay} />);
    rerender(<OfflineBanner isOnline wasOffline={false} page="home" onSay={onSay} sent={sent} />);
    rerender(<OfflineBanner isOnline wasOffline={false} page="home" onSay={onSay} sent={sent} />);
    expect(onSay.mock.calls.filter(([w]) => w === sent.words)).toHaveLength(1);
    expect(screen.queryByRole('status')).toBeNull();
  });
});
