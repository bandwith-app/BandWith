/**
 * Cases 53 and 54 (12-20 feedback, PT12). 53: "Who sings what" gives each
 * singer a color and a name, with voices beyond the five fixed parts ("Add a
 * voice") and a short explanation: tap a name, then their lines. 54: in
 * Practice every line carries its singer's color AND name, with Everyone /
 * My part chips. Made-up song (New York).
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

// The first sheet drawn loads its pieces (Academy help, sheet motion): slow on a busy machine.
vi.setConfig({ testTimeout: 20_000 });

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
const LEO = '11111111-1111-4111-8111-111111111111';
const MARTA = '22222222-2222-4222-8222-222222222222';
const SAM = '33333333-3333-4333-8333-333333333333';
vi.mock('@/lib/BandContext', () => ({
  useOptionalBand: () => ({
    isAdmin: true,
    selectedBand: {
      id: 'b1',
      members: [
        { user_id: LEO, instrument: 'Lead vocals', is_active: true, profile: { full_name: 'Leo' } },
        { user_id: MARTA, instrument: 'Keys', is_active: true, profile: { full_name: 'Marta' } },
        { user_id: SAM, instrument: 'Guitar', is_active: true, profile: { full_name: 'Sam' } },
      ],
    },
  }),
}));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: LEO } }) }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/services/vocalParts', () => ({
  fetchSongVocalParts: async () => ({}),
  fetchSetlistVocalParts: async () => ({}),
  saveSongVocalParts: async () => ({ error: null }),
  saveSetlistVocalParts: async () => ({ error: null }),
}));

import { WhoSingsWhatSheet, clearVocalPartsCache } from '../WhoSingsWhat';
import { LyricsText } from '@/app/components/ui/LyricsViewer';
import { VoiceAssignmentProvider } from '@/app/components/ui/VoiceParts';
import { lineKey, withSingers } from '@/lib/voiceParts';

const LYRICS = ['# Chorus', '[C]Hold the rail and sing it', '{v2}Hold the rail and sing it home{/v2}', '{bv}All the way back home{/bv}'].join('\n');

beforeEach(() => {
  localStorage.clear();
  clearVocalPartsCache();
});
afterEach(cleanup);

describe('53 Who sings what: a color and a name for each singer', () => {
  const open = (song = { lead: [LEO], v2: [MARTA], bv: [SAM] }) => {
    const onSave = vi.fn(async () => null);
    render(<WhoSingsWhatSheet songTitle="Ferry Lights" parts={['lead', 'v2', 'bv']} lyrics={LYRICS} song={song} onClose={() => undefined} onSave={onSave} />);
    return onSave;
  };

  it('says what to do and lists each singer with a color, a name and their part', () => {
    open();
    expect(screen.getByText('Each singer gets a color. Tap a name, then their lines.')).toBeTruthy();
    const singers = screen.getByRole('group', { name: 'Singers' });
    const rows = [...singers.querySelectorAll('button[data-singer-color]')];
    expect(rows.map((r) => r.getAttribute('data-singer-color'))).toEqual(['1', '2', '3']);
    expect(rows[0]).toHaveTextContent('Leo');
    expect(rows[0]).toHaveTextContent('Lead');
    expect(rows[1]).toHaveTextContent('Marta');
    expect(rows[1]).toHaveTextContent('2nd voice');
    expect(rows[2]).toHaveTextContent('Sam');
    expect(rows[2]).toHaveTextContent('Backing');
    expect(screen.getByRole('button', { name: 'Add a voice' })).toBeTruthy();
  });

  it('Add a voice: a sixth voice with its own name, saved with the parts older apps read', async () => {
    const onSave = open();
    fireEvent.click(screen.getByRole('button', { name: 'Add a voice' }));
    const form = screen.getByRole('group', { name: 'New voice' });
    fireEvent.click(within(form).getByRole('button', { name: 'Marta' }));
    fireEvent.change(within(form).getByLabelText('Their part'), { target: { value: 'Harmony above' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Add' }));
    const singers = screen.getByRole('group', { name: 'Singers' });
    expect(within(singers).getAllByText('Harmony above').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    const saved = (onSave.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
    expect(saved.lead).toEqual([LEO]);
    expect(saved.bv).toEqual([SAM]);
    expect((saved.singers as { id: string; label?: string }[]).some((s) => s.id === MARTA && s.label === 'Harmony above')).toBe(true);
  });

  it('tap a name, then their lines: the line is theirs', async () => {
    const onSave = open();
    fireEvent.click(screen.getByRole('button', { name: /^Sam/ }));
    fireEvent.click(screen.getByRole('button', { name: /Hold the rail and sing it$/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    const saved = (onSave.mock.calls[0] as unknown[])[0] as { lines?: Record<string, string> };
    expect(saved.lines?.[lineKey('Hold the rail and sing it')]).toBe(SAM);
  });
});

describe('54 in Practice each line says who sings it', () => {
  const parts = withSingers(null, [
    { id: LEO, parts: ['lead'] },
    { id: MARTA, parts: ['v2'] },
    { id: SAM, parts: ['bv'] },
  ]);
  const show = () =>
    render(
      <VoiceAssignmentProvider value={{ parts }}>
        <LyricsText lyrics={LYRICS} size={20} />
      </VoiceAssignmentProvider>,
    );

  it('next to the color, always the name', () => {
    const { container } = show();
    const lines = [...container.querySelectorAll('[data-line]')];
    const who = lines.map((l) => l.querySelector('[data-singer]'));
    expect(who.map((w) => w?.textContent)).toEqual(['Leo', 'Marta', 'Sam']);
    expect(who.map((w) => w?.getAttribute('data-singer-color'))).toEqual(['1', '2', '3']);
  });

  it('Everyone / My part chips: my part bright, or every line alike', () => {
    const { container } = show();
    const group = screen.getByRole('group', { name: 'Voice parts' });
    const mine = within(group).getByRole('button', { name: 'My part' });
    const everyone = within(group).getByRole('button', { name: 'Everyone' });
    expect(mine).toHaveAttribute('aria-pressed', 'true');
    expect(container.querySelectorAll('[data-voice-dim]').length).toBeGreaterThan(0);
    fireEvent.click(everyone);
    expect(everyone).toHaveAttribute('aria-pressed', 'true');
    expect(container.querySelectorAll('[data-voice-dim]').length).toBe(0);
  });
});
