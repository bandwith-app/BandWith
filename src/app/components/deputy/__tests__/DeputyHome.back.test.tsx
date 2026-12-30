/** The home of a sub with no band: Android Back and the browser's Back close what is open over it. */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { useSystemBack } from '@/lib/backStack';
import DeputyHome from '../DeputyHome';

const h = vi.hoisted(() => ({ native: false, closed: vi.fn(), open: true, pressed: null as null | ((e: { canGoBack: boolean }) => void) }));
vi.mock('@capacitor/core', async (orig) => {
  const real = await orig<typeof import('@capacitor/core')>();
  return { ...real, Capacitor: { ...real.Capacitor, isNativePlatform: () => h.native, getPlatform: () => (h.native ? 'android' : 'web') } };
});
vi.mock('@capacitor/app', () => ({ App: { addListener: vi.fn(async (_e: string, on: typeof h.pressed) => ((h.pressed = on), { remove: vi.fn() })) } }));
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: false }) }));
vi.mock('@/app/hooks/usePushNotifications', () => ({ usePushNotifications: () => ({ initialize: vi.fn(), isSupported: false }) }));
vi.mock('@/lib/offline/useNetworkStatus', () => ({ useNetworkStatus: () => {} }));
vi.mock('@/app/components/onboarding/DuoAuthLayout', () => ({ DuoAuthLayout: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/app/components/notifications/NotifyAsk', () => ({ NotifyAsk: () => null }));
vi.mock('@/app/components/onboarding/GuidedTour', () => ({ GuidedTour: () => null }));
vi.mock('../DeputyGigsScreen', () => ({
  DeputyHomeFooter: () => null,
  DeputyGigsScreen: () => {
    useSystemBack(h.open, () => h.closed());
    return null;
  },
}));

const home = () => render(<DeputyHome onStartBand={() => {}} onSignOut={() => {}} />);

afterEach(() => {
  cleanup();
  h.closed.mockReset();
  h.native = false;
  h.open = true;
  h.pressed = null;
});

describe('Back on the no-band sub home', () => {
  it('the browser’s Back closes what is open', () => {
    home();
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(h.closed).toHaveBeenCalledTimes(1);
  });

  it('Android Back closes what is open', () => {
    h.native = true;
    home();
    h.pressed?.({ canGoBack: true });
    expect(h.closed).toHaveBeenCalledTimes(1);
  });

  it('on the list, Android Back still does what it did by itself', () => {
    h.native = true;
    h.open = false;
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => {});
    home();
    h.pressed?.({ canGoBack: true });
    expect(back).toHaveBeenCalledTimes(1);
    h.pressed?.({ canGoBack: false });
    expect(back).toHaveBeenCalledTimes(1);
    back.mockRestore();
  });
});
