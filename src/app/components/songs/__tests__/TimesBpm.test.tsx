/** A .lrc on a song with no BPM: the tempo comes from the recording, as an estimate (hub, 12-22). */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, act } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn() } }));
const detect = vi.hoisted(() => ({ fn: vi.fn() }));
vi.mock('@/lib/tempoFinder/listen', async (orig) => {
  const real = await orig<typeof import('@/lib/tempoFinder/listen')>();
  return { ...real, findTempoOf: async () => { const bpm = await detect.fn(); if (!bpm) throw new real.SoundError('quiet'); return { bpm }; } };
});

import { TimesBpm, type Recording } from '../TimesBpm';

afterEach(cleanup);
const file = () => Object.assign(new File(['x'], 'take.m4a', { type: 'audio/mp4' }), { arrayBuffer: async () => new ArrayBuffer(8) });
const Form: React.FC<{ recording?: Recording; start?: string }> = ({ recording, start = '' }) => {
  const [bpm, setBpm] = React.useState(start);
  return <TimesBpm value={bpm} onChange={setBpm} recording={recording} />;
};
const box = () => screen.getByLabelText('BPM') as HTMLInputElement;

describe('the BPM a .lrc needs', () => {
  it('worked out from the recording, and said to be an estimate', async () => {
    detect.fn.mockResolvedValue(96);
    render(<Form recording={file()} />);
    expect(screen.getByText('Working out the tempo from your recording…')).toBeTruthy();
    await waitFor(() => expect(box().value).toBe('96'));
    expect(screen.getByText('Estimated from the recording: check it by tapping along.')).toBeTruthy();
  });

  it('changed by me: no longer called an estimate (review 12-22)', async () => {
    detect.fn.mockResolvedValue(96);
    render(<Form recording={file()} />);
    await waitFor(() => expect(box().value).toBe('96'));
    fireEvent.change(box(), { target: { value: '140' } });
    expect(document.querySelector('[data-bpm-from-recording]')).toBeNull();
  });

  it('typed meanwhile: mine stays', async () => {
    let done!: (n: number) => void;
    detect.fn.mockReturnValue(new Promise((r) => (done = r)));
    render(<Form recording={file()} />);
    await waitFor(() => expect(detect.fn).toHaveBeenCalled());
    fireEvent.change(box(), { target: { value: '104' } });
    await act(async () => done(96));
    expect(box().value).toBe('104');
    expect(document.querySelector('[data-bpm-from-recording]')).toBeNull();
  });

  it('no clear beat, or no recording: the box is there to write it', async () => {
    detect.fn.mockResolvedValue(null);
    render(<Form recording={file()} />);
    await waitFor(() => expect(screen.getByText('No steady beat in this recording. Tap the tempo along with it.')).toBeTruthy());
    cleanup();
    detect.fn.mockClear();
    render(<Form />);
    render(<Form recording="https://example.com/link.mp3" />);
    expect(detect.fn).not.toHaveBeenCalled();
  });
});
