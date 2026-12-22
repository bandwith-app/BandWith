// @vitest-environment jsdom
/** A notice about a band's request lights its card, also the second time (review of the train, Dec 22). */
import React from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
const svc = vi.hoisted(() => ({ gigs: [] as unknown[] }));
const g = { id: 'r1', token: 't', band_name: 'V', event_title: 'Pier Night', event_date: '2099-01-10', status: 'pending', changes: [], closed: false };
vi.mock('@/lib/services/deputies', async (o) => ({ ...(await o<object>()), listMyDeputyGigs: async () => ({ data: { bands: [], gigs: svc.gigs }, error: null }) }));
vi.mock('@/app/components/onboarding/DuoAuthLayout', () => ({ DuoAuthLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('@/app/hooks/usePushNotifications', () => ({ usePushNotifications: () => ({ initialize: async () => {}, isSupported: false }) }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true, user: { id: 'u' } }), useOptionalAuth: () => ({ user: { id: 'u' } }) }));
vi.mock('@/lib/guidedTour', async (o) => ({ ...(await o<object>()), tourAutoStart: () => false }));
import DeputyHome from '@/app/components/deputy/DeputyHome';
import { clearSpot } from '@/lib/spotlight';
afterEach(() => { clearSpot(); cleanup(); });
const lit = () => document.querySelectorAll('[data-spotlight]').length;
it('a second notice about the same request lights it again', async () => {
  Element.prototype.scrollIntoView = vi.fn();
  svc.gigs = [g];
  render(<DeputyHome onStartBand={() => {}} onSignOut={() => {}} />);
  await screen.findAllByText(/Pier Night/);
  const tap = () => act(async () => { window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'deputyGigs', requestId: 'r1' } })); });
  await tap(); await waitFor(() => expect(lit()).toBe(1));
  await act(async () => { await new Promise((r) => setTimeout(r, 2500)); }); expect(lit()).toBe(0);
  await tap(); await act(async () => { await new Promise((r) => setTimeout(r, 500)); });
  expect(lit()).toBe(1);
}, 10000);

it('a request that is gone: one line says so', async () => {
  svc.gigs = [g];
  render(<DeputyHome onStartBand={() => {}} onSignOut={() => {}} />);
  await screen.findAllByText(/Pier Night/);
  await act(async () => { window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'deputyGigs', requestId: 'r2' } })); });
  await screen.findByText('What this notification was about is no longer there.', {}, { timeout: 5000 });
  expect(lit()).toBe(0);
}, 10000);
