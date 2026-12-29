// The files made for the gig (another key, the click) take room too: counted beside the recordings.
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

const m = vi.hoisted(() => ({ space: { count: 0, bytes: 0, made: 42 * 1024 * 1024 } }));
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/regiaAudio', () => ({ savedAudioSpace: async () => m.space, removeAllSavedAudio: async () => {} }));

import { SavedRecordings } from '../OfflineLiveSection';

afterEach(cleanup);

describe('Settings, what the saved audio takes', () => {
  it('says the made files’ size and offers to delete them, also with no recording saved', async () => {
    render(<SavedRecordings userId="me" />);
    expect(await screen.findByText(/^Made from your backing tracks \(another key, click\): [\d.,]+ MB$/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Delete recordings' })).toBeTruthy();
  });
});
