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
  ios: 18,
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
      : { setQuiet: async ({ on }: { on: boolean }) => void h.calls.push(`audio ${on}`), system: async () => ({ major: h.ios }), addListener: async () => ({ remove: async () => undefined }), set: async () => undefined },
}));

import { QuietLiveRow, QuietLiveSetting } from '@/app/components/dashboard/QuietLive';
import { useBeOnStage } from './onStage';
import { holdSound, quietNow } from './liveMode';
import { useShowsStageSong } from './stageSong';
import { __resetQuietLive, quietUsed, startQuietLive } from './quietLive';
import type { AudioOutput } from './audioOutput';
import { setLocalePref } from './i18n';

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
    expect(row()?.textContent).toContain('This device goes quiet while you play.');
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
    expect(row()?.textContent).toContain('Silence calls and notifications while you play');
    fireEvent.click(screen.getByRole('button', { name: 'Allow' }));
    await settle();
    expect(h.calls).toContain('settings');
    native({ granted: true });
    h.calls.length = 0;
    act(() => h.change!({ ...h.native }));
    await settle();
    expect(h.calls).toEqual(['start']);
    expect(row()?.textContent).toContain('This device goes quiet while you play.');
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

  it('closed by hand over a list with little room (the Duo like a laptop), the list has it at once; gone by itself, it stays', async () => {
    native({ granted: false });
    end = startQuietLive();
    await settle();
    const first = render(<QuietLiveRow regia={null} started={false} overList />);
    await settle();
    first.rerender(<QuietLiveRow regia={null} started overList />);
    expect(document.querySelector('[data-quiet-room]')).not.toBeNull();
    first.unmount();
    end();
    __resetQuietLive();
    end = startQuietLive();
    await settle();
    render(<QuietLiveRow regia={null} started={false} overList />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(row()).toBeNull();
    expect(document.querySelector('[data-quiet-room]')).toBeNull();
  });

  it('Android: what it says after the settings has its room from the start', async () => {
    native({ granted: false });
    end = startQuietLive();
    await settle();
    render(<Live />);
    await settle();
    const kept = Array.from(row()!.querySelectorAll('[data-room]')).map((e) => e.getAttribute('data-room'));
    expect(kept).toEqual(expect.arrayContaining(['This device goes quiet while you play. Alarms still ring.', 'Do Not Disturb didn’t turn on: check BandWith in the settings.', 'Settings']));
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
    const steps = screen.getByRole('dialog').textContent;
    // A Focus of its own: the person's Do Not Disturb, and what is shared with their other devices, stay as they are.
    expect(steps).toContain('BandWith Live');
    expect(steps).toContain('Your Do Not Disturb stays as it is.');
    expect(steps).not.toMatch(/then Do Not Disturb|turn (on|off) Share Across/);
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

  it.each([
    [15, 'iphone', ['keep Time Sensitive off', 'Calls From. Choose No One', 'Add Schedule or Automation', 'In Settings, Phone, Incoming Calls'], ['Allowed People Only', 'Customize Focus', 'Apps, Phone']],
    [17, 'iphone', ['add none, and keep Time Sensitive Notifications off', 'Customize Focus', 'Allowed People Only', 'tap Add Schedule, then App', 'In Settings, Phone, Incoming Calls'], ['or Automation', 'Apps, Phone']],
    [18, 'iphone', ['Customize Focus', 'Allowed People Only', 'In Settings, Apps, Phone, Incoming Calls'], ['or Automation']],
    [16, 'ipad', ['In Settings, FaceTime (or Phone), Incoming Calls'], ['Apps, FaceTime']],
    [27, 'ipad', ['keep Time Sensitive Notifications off', 'In Settings, Apps, FaceTime (or Phone), Incoming Calls'], ['iPhone’s calls']],
  ] as const)('iOS %i, %s: four steps with the names that version has', async (ios, device, has, not) => {
    h.platform = 'ios';
    h.ios = ios;
    (window as unknown as { __bwQuiet?: unknown }).__bwQuiet = { device };
    end = startQuietLive();
    await settle();
    render(<QuietLiveSetting />);
    fireEvent.click(screen.getByRole('button', { name: /Silence calls while you play/ }));
    const sheet = screen.getByRole('dialog');
    expect(sheet.querySelectorAll('ol > li')).toHaveLength(4);
    for (const w of has) expect(sheet.textContent).toContain(w);
    for (const w of not) expect(sheet.textContent).not.toContain(w);
    delete (window as unknown as { __bwQuiet?: unknown }).__bwQuiet;
  });

  // Apple's own words (its string files, iOS 26.5 and 27.0): in Italian and Portuguese iOS 27 renamed some.
  it.each([
    ['it', 26, 'Notifiche urgenti', 'tempestive'],
    ['it', 27, 'Notifiche tempestive', 'urgenti'],
    ['pt', 26, 'Permitir Ligações de|Permitir Ligações Repetidas|Adicionar Agendamento|Ligações Recebidas', 'Chamadas'],
    ['pt', 27, 'Permitir Chamadas de|Permitir Chamadas Repetidas|Adicionar Horário|Chamadas Recebidas', 'Ligações|Agendamento'],
    ['es', 26, 'Toca +, luego Personalizar.|Notificaciones importantes', 'luego Personalizado'],
    ['de', 27, 'Dringliche Mitteilungen', 'Dringlich aus'],
    ['fr', 27, 'Notifications urgentes', 'Urgent désactivé'],
  ] as const)('%s, iOS %i: the names the settings have there', async (lang, ios, has, not) => {
    h.platform = 'ios';
    h.ios = ios;
    await act(async () => setLocalePref(lang));
    try {
      end = startQuietLive();
      await settle();
      render(<QuietLiveSetting />);
      fireEvent.click(screen.getAllByRole('button')[0]);
      const steps = document.querySelector('[role="dialog"] ol')!.textContent!;
      for (const w of has.split('|')) expect(steps).toContain(w);
      for (const w of not.split('|')) expect(steps).not.toContain(w);
    } finally {
      await act(async () => setLocalePref('en'));
    }
  });

  it('our own notifications wait only while Live is on the screen: it doesn’t promise more', () => {
    h.platform = 'web';
    render(<QuietLiveSetting />);
    expect(document.body.textContent).toContain('While you play, BandWith’s own notifications wait in the inbox.');
  });

  describe('a device left on Live', () => {
    const HOUR = 3_600_000;
    const on = () => h.calls.filter((c) => c === 'start' || c === 'stop');
    const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
    const Song = ({ song }: { song: string }) => {
      useShowsStageSong(song);
      return null;
    };
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());

    it('three hours with no touch, no song and nothing playing: the quiet ends, Live stays; a touch brings it back', async () => {
      end = startQuietLive();
      render(<Live />);
      await pass(2.9 * HOUR);
      expect(on()).toEqual(['stop', 'start']);
      expect(quietNow()).toBe('silent');
      await pass(0.2 * HOUR);
      expect(on()).toEqual(['stop', 'start', 'stop']);
      expect(quietNow()).toBe('normal');
      expect(document.body.textContent).not.toMatch(/goes quiet|didn’t turn on/);
      act(() => void document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })));
      await pass(10);
      expect(on()).toEqual(['stop', 'start', 'stop', 'start']);
      expect(quietNow()).toBe('silent');
      expect(row()?.textContent).toContain('This device goes quiet while you play.');
    });

    it('never during a set: the leader’s next song, or something that plays, counts', async () => {
      end = startQuietLive();
      const live = (song: string) => (
        <>
          <Live />
          <Song song={song} />
        </>
      );
      const { rerender } = render(live('1'));
      await pass(2 * HOUR);
      rerender(live('2'));
      await pass(2 * HOUR);
      const stop = holdSound();
      await pass(5 * HOUR);
      stop();
      await pass(2.9 * HOUR);
      expect(on()).toEqual(['stop', 'start']);
      // Ended, and the next song starts it again.
      await pass(0.2 * HOUR);
      expect(on()).toEqual(['stop', 'start', 'stop']);
      rerender(live('3'));
      await pass(10);
      expect(on()).toEqual(['stop', 'start', 'stop', 'start']);
    });

    it('the leader plays the song that was already open: that counts too, on a phone nobody touches', async () => {
      end = startQuietLive();
      render(<Live />);
      await pass(3.1 * HOUR);
      expect(quietNow()).toBe('normal');
      act(() => quietUsed());
      await pass(10);
      expect(quietNow()).toBe('silent');
      expect(on()).toEqual(['stop', 'start', 'stop', 'start']);
      await pass(2.9 * HOUR);
      expect(quietNow()).toBe('silent');
    });

    it('Live closed while it rests, and opened again: quiet from the start', async () => {
      end = startQuietLive();
      const live = render(<Live />);
      await pass(3.1 * HOUR);
      live.unmount();
      await pass(10);
      render(<Live />);
      await pass(10);
      expect(quietNow()).toBe('silent');
      expect(on()[on().length - 1]).toBe('start');
    });
  });
});
