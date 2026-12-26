import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

interface State {
  supported: boolean;
  granted: boolean;
  ruleOff: boolean;
  active: boolean;
  own?: boolean;
}
const h = vi.hoisted(() => ({
  platform: 'android',
  native: { supported: true, granted: true, ruleOff: false, active: false } as { supported: boolean; granted: boolean; ruleOff: boolean; active: boolean; own?: boolean },
  calls: [] as string[],
  change: null as null | ((s: unknown) => void),
}));
vi.mock('@capacitor/app', () => ({ App: { addListener: async () => ({ remove: async () => undefined }) } }));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => h.platform !== 'web', getPlatform: () => h.platform, isPluginAvailable: () => true },
  registerPlugin: (name: string) =>
    name === 'BwQuietLive'
      ? {
          state: async () => ({ ...h.native }),
          start: async () => {
            h.calls.push('start');
            if (h.native.granted && !h.native.ruleOff) h.native.active = true;
            return { ...h.native };
          },
          stop: async () => {
            h.calls.push('stop');
            h.native.active = false;
            return { ...h.native };
          },
          sound: async ({ on }: { on: boolean }) => void h.calls.push(`sound ${on}`),
          openSettings: async () => void h.calls.push('settings'),
          addListener: async (_: string, fn: (s: unknown) => void) => {
            h.change = fn;
            return { remove: async () => undefined };
          },
        }
      : { setQuiet: async ({ on }: { on: boolean }) => void h.calls.push(`audio ${on}`), addListener: async () => ({ remove: async () => undefined }), set: async () => undefined },
}));

import { QuietLiveRow, QuietLiveSetting } from '@/app/components/dashboard/QuietLive';
import { useBeOnStage } from './onStage';
import { holdSound } from './liveMode';
import { __resetQuietLive, startQuietLive } from './quietLive';
import type { AudioOutput } from './audioOutput';

const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
const native = (s: Partial<State>) => Object.assign(h.native, { supported: true, granted: true, ruleOff: false, active: false, own: false }, s);
const usb: AudioOutput = { kind: 'usb', name: 'Mixer' };
const Live = ({ started = false, output = null as AudioOutput | null }) => {
  useBeOnStage();
  return <QuietLiveRow regia={output ? { on: true, output } : null} started={started} />;
};
const row = () => document.querySelector('[data-quiet-live]');

describe('Quiet Live, the device', () => {
  let end = () => {};
  beforeEach(() => {
    h.platform = 'android';
    h.calls.length = 0;
    localStorage.clear();
    __resetQuietLive();
    native({});
  });
  afterEach(async () => {
    cleanup();
    end();
    end = () => {};
    await settle();
  });

  it('Android: Do Not Disturb on with Live and always given back: closing, signing out, and at the next start', async () => {
    end = startQuietLive();
    await settle();
    expect(h.calls).toEqual(['stop']); // what a Live cut short left on
    const live = render(<Live />);
    await settle();
    expect(h.calls).toEqual(['stop', 'start']);
    expect(row()?.textContent).toContain('This device goes quiet in Live.');
    live.unmount();
    await settle();
    expect(h.calls[h.calls.length - 1]).toBe('stop');
    expect(h.native.active).toBe(false);
    render(<Live />);
    await settle();
    end();
    end = () => {};
    await settle();
    expect(h.calls[h.calls.length - 1]).toBe('stop');
  });

  it('Android, not allowed yet: the row asks, one tap opens the settings, and allowed during Live it goes quiet at once', async () => {
    native({ granted: false });
    end = startQuietLive();
    await settle();
    render(<Live />);
    await settle();
    expect(row()?.textContent).toContain('Silence calls and notifications during Live');
    fireEvent.click(screen.getByRole('button', { name: 'Allow' }));
    await settle();
    expect(h.calls).toContain('settings');
    native({ granted: true });
    h.calls.length = 0;
    act(() => h.change!({ ...h.native }));
    await settle();
    expect(h.calls).toEqual(['start']);
    expect(row()?.textContent).toContain('This device goes quiet in Live.');
  });

  it('never says quiet when the system says it is not', async () => {
    native({ ruleOff: true });
    end = startQuietLive();
    await settle();
    render(<Live />);
    await settle();
    expect(row()?.getAttribute('data-quiet-live')).toBe('off');
    expect(document.body.textContent).not.toContain('goes quiet');
  });

  it('Android 9 and older, the person’s own Do Not Disturb is on: it says that one decides, never that it is quiet', async () => {
    native({ own: true, active: true });
    end = startQuietLive();
    await settle();
    render(
      <>
        <Live />
        <QuietLiveSetting />
      </>,
    );
    await settle();
    expect(row()?.getAttribute('data-quiet-live')).toBe('own');
    expect(row()?.textContent).toContain('Your own Do Not Disturb is on. The calls it allows still ring.');
    expect(document.body.textContent).not.toMatch(/goes quiet|turns on with Live|didn’t turn on/);
    // It ended: Live's turn, and the row says so.
    act(() => h.change!({ ...h.native, own: false }));
    await settle();
    expect(row()?.getAttribute('data-quiet-live')).toBe('quiet');
  });

  it('gone once a song has started, also between songs; back at the next Live', async () => {
    native({ granted: false });
    end = startQuietLive();
    await settle();
    const live = render(<Live />);
    await settle();
    live.rerender(<Live started />);
    expect(row()).toBeNull();
    // Its room stays: nothing moves under who plays, until the next song.
    expect(document.querySelector('[data-quiet-room]')).not.toBeNull();
    live.rerender(<Live started={false} />);
    expect(row()).toBeNull();
    live.unmount();
    await settle();
    render(<Live />);
    await settle();
    expect(row()).not.toBeNull();
  });

  // Closed, or allowed in the settings: the words under it jumped up while someone was reading them.
  it('closed by hand, its room stays until the next song', async () => {
    native({ granted: false });
    end = startQuietLive();
    await settle();
    render(<Live />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(row()).toBeNull();
    expect(document.querySelector('[data-quiet-room]')).not.toBeNull();
  });

  it('Android: what it says after the settings has its room from the start', async () => {
    native({ granted: false });
    end = startQuietLive();
    await settle();
    render(<Live />);
    await settle();
    const kept = Array.from(row()!.querySelectorAll('[data-room]')).map((e) => e.getAttribute('data-room'));
    expect(kept).toEqual(expect.arrayContaining(['This device goes quiet in Live. Alarms still ring.', 'Do Not Disturb didn’t turn on: check BandWith in the settings.', 'Settings']));
  });

  it('closed, it stays closed; for the stage manager into a mixer it comes back at the next Live', async () => {
    native({ granted: false });
    end = startQuietLive();
    await settle();
    let live = render(<Live output={usb} />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(row()).toBeNull();
    live.unmount();
    live = render(<Live />);
    await settle();
    expect(row()).toBeNull();
    live.unmount();
    live = render(<Live output={{ kind: 'speaker', name: '' }} />);
    expect(row()).toBeNull();
    live.unmount();
    render(<Live output={usb} />);
    expect(row()).not.toBeNull();
  });

  it('iPhone: the steps, "set" is the person’s word and never "quiet"; the audio preference follows Live and sound', async () => {
    h.platform = 'ios';
    end = startQuietLive();
    await settle();
    const live = render(<Live />);
    await settle();
    expect(h.calls).toEqual(['audio true']);
    fireEvent.click(screen.getByRole('button', { name: 'How' }));
    expect(screen.getByRole('dialog').textContent).toContain('Allow Repeated Calls');
    expect(screen.getByRole('dialog').textContent).toContain('Banner');
    fireEvent.click(screen.getByRole('button', { name: 'Done, it’s set' }));
    expect(row()).toBeNull();
    expect(document.body.textContent).not.toContain('goes quiet');
    live.unmount();
    await settle();
    expect(h.calls[h.calls.length - 1]).toBe('audio false');
    const stop = holdSound();
    stop();
    await settle();
    expect(h.calls.slice(-2)).toEqual(['audio true', 'audio false']);
  });

  it('a computer: one line, nothing claimed', () => {
    h.platform = 'web';
    render(<Live />);
    expect(row()?.textContent).toBe('Turn on Do Not Disturb on this computer');
  });
});
