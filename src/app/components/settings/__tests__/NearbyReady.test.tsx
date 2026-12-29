/** Case 4 (offline, Dec 24): a row for each near date, ready or what it misses, and one button for all of it. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const m = vi.hoisted(() => ({ states: {} as Record<string, { state: string; missing: string[]; links?: number }>, download: vi.fn(), online: true, size: { bytes: 34_000_000, unknown: 0 } }));
vi.mock('@/lib/offline/nearbyReady', async (original) => ({ ...(await original<typeof import('@/lib/offline/nearbyReady')>()), readinessOf: async (d: { eventId: string }) => m.states[d.eventId], downloadDate: m.download, missingSize: async () => m.size }));
vi.mock('@/lib/offline/useOnline', () => ({ useOnline: () => m.online }));
vi.mock('@/lib/livePackStore', () => ({ LIVE_PACK_CHANGED: 'bw:live-pack-changed' }));
import { NearbyReady } from '../NearbyReady';
import { noteDeviceFull } from '@/lib/deviceRoom';
import { localToday } from '@/lib/audioPrefetch';

const date = (eventId: string, title: string) => ({ eventId, bandId: 'b', title, date: localToday(), setlistId: 'sl', plays: true, row: {} });
const dates = [date('a', 'Rooftop Session'), date('b', 'Harbor Hall')];

beforeEach(() => {
  m.online = true;
  m.states = { a: { state: 'ready', missing: [] }, b: { state: 'recordings', missing: ['x', 'y'] } };
  m.download.mockReset().mockImplementation(async (d: { eventId: string }) => ((m.states[d.eventId] = { state: 'ready', missing: [] }), true));
});
afterEach(cleanup);

describe('Offline & sync: the next dates', () => {
  it('says which are ready and what is missing; one tap downloads only what is missing', async () => {
    render(<NearbyReady dates={dates} userId="u" />);
    expect(await screen.findByText(/Today · Ready with no signal/)).toBeTruthy();
    expect(screen.getByText(/2 recordings missing/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Download what’s missing' }));
    await waitFor(() => expect(screen.getAllByText(/Ready with no signal/, { selector: 'li span' })).toHaveLength(2));
    expect(m.download).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Download what’s missing' })).toBeNull();
  });
  it('said to a screen reader as it goes, and the focus stays here when the button goes', async () => {
    let done!: () => void;
    m.download.mockImplementation((d: { eventId: string }) => new Promise((r) => (done = () => { m.states[d.eventId] = { state: 'ready', missing: [] }; r(true); })));
    render(<NearbyReady dates={dates} userId="u" />);
    const button = await screen.findByRole('button', { name: 'Download what’s missing' });
    expect(screen.getByRole('status').textContent).toBe('');
    button.focus();
    fireEvent.click(button);
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Harbor Hall: Downloading…'));
    done();
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Harbor Hall: Ready with no signal'));
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Your next 7 days' }));
  });
  it('something did not come down: said, and it can be tried again', async () => {
    m.download.mockResolvedValue(false);
    render(<NearbyReady dates={dates} userId="u" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Download what’s missing' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Try again');
    expect(screen.getByRole('button', { name: 'Download what’s missing' })).toBeTruthy();
  });
  it('the device is full: said, with what to do', async () => {
    m.download.mockImplementation(async () => (noteDeviceFull(), false));
    render(<NearbyReady dates={dates} userId="u" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Download what’s missing' }));
    expect((await screen.findByRole('alert')).textContent).toBe('This device is full. Free up some space, then try again.');
  });
  it('a score that is a link: ready, and it says which it isn’t', async () => {
    m.states.a = { state: 'ready', missing: [], links: 1 };
    m.states.b = { state: 'ready', missing: [], links: 2 };
    render(<NearbyReady dates={dates} userId="u" />);
    expect(await screen.findByText(/Ready with no signal\. 1 score is a link: it opens only online/)).toBeTruthy();
    expect(screen.getByText(/Ready with no signal\. 2 scores are links: they open only online/)).toBeTruthy();
  });
  it('offline: what is missing is still said, with no button that can’t work', async () => {
    m.online = false;
    render(<NearbyReady dates={dates} userId="u" />);
    expect(await screen.findByText(/2 recordings missing/)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('Connect to the internet to download what’s missing.')).toBeTruthy();
  });
  it('how much it is, is said beside the button, with "Wi-Fi only" off too', async () => {
    render(<NearbyReady dates={dates} userId="u" />);
    const button = await screen.findByRole('button', { name: 'Download what’s missing' });
    expect(await screen.findByText('About 34.0 MB.')).toBeTruthy();
    expect(document.getElementById(button.getAttribute('aria-describedby')!)?.textContent).toBe('About 34.0 MB.');
    expect(m.download).not.toHaveBeenCalled();
    fireEvent.click(button);
    await waitFor(() => expect(m.download).toHaveBeenCalledTimes(1));
  });
  describe('"Wi-Fi only" is on', () => {
    const on = (type?: string) => {
      localStorage.setItem('bw-live-pack:u', JSON.stringify({ auto: true, events: [], wifiOnly: true }));
      Object.defineProperty(navigator, 'connection', { value: type ? { type } : undefined, configurable: true });
    };
    afterEach(() => {
      localStorage.clear();
      Reflect.deleteProperty(navigator, 'connection');
    });
    const tap = async () => fireEvent.click(await screen.findByRole('button', { name: 'Download what’s missing' }));
    it('on mobile data: how many MB, and nothing comes down until asked; wait, or now', async () => {
      on('cellular');
      render(<NearbyReady dates={dates} userId="u" />);
      await tap();
      expect(await screen.findByText('You’re on mobile data. Download now?')).toBeTruthy();
      expect((await screen.findAllByText('About 34.0 MB.')).length).toBeGreaterThan(0);
      expect(m.download).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'Wait for Wi-Fi' }));
      expect(screen.getByText('Nothing was downloaded. Come back here when you’re on Wi-Fi.')).toBeTruthy();
      expect(m.download).not.toHaveBeenCalled();
      await tap();
      fireEvent.click(await screen.findByRole('button', { name: 'Download now' }));
      await waitFor(() => expect(m.download).toHaveBeenCalledTimes(1));
    });
    it('an iPhone doesn’t say what it is on: asked too, and why', async () => {
      on();
      render(<NearbyReady dates={dates} userId="u" />);
      await tap();
      expect(await screen.findByText('This device can’t tell if you’re on Wi-Fi.')).toBeTruthy();
      expect(m.download).not.toHaveBeenCalled();
    });
    it('on Wi-Fi: it just downloads', async () => {
      on('wifi');
      render(<NearbyReady dates={dates} userId="u" />);
      await tap();
      await waitFor(() => expect(m.download).toHaveBeenCalledTimes(1));
    });
  });
  it('no date in the next 7 days: nothing is shown', () => {
    const { container } = render(<NearbyReady dates={[]} userId="u" />);
    expect(container.innerHTML).toBe('');
  });
});
