/** B12: a rehearsal at "Blackbox Studios" said "Location not found", as if the place were wrong. */
import { it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import { WeatherWidget } from '../WeatherWidget';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

it('a name that has no place on the map: no line at all', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ results: [] }) })));
  const { container } = render(<WeatherWidget eventDate={today()} location="Blackbox Studios" />);
  await waitFor(() => expect(container.innerHTML).toBe(''));
});

it('no answer from the network is still said', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
  render(<WeatherWidget eventDate={today()} location="Another Studio" />);
  expect(await screen.findByText('No internet')).toBeTruthy();
});
