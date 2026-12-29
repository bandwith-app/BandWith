/**
 * Two real people, 2.1: the setlist moved a song from G to A, and the phone playing the gig said
 * "Preparing … in G": the file's key, not the one it was making.
 */
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn() } }));

import { RegiaMixNotice } from '../RegiaMixNotice';
import type { StageRegia } from '@/app/components/event/useStageRegia';

afterEach(cleanup);

describe('a track on its way in another key', () => {
  it('names the key being made; the button names the file’s own', () => {
    const regia = { mix: { title: 'First Light', state: 'preparing', key: 'G', to: 'A' }, stereo: null, nextPlay: null } as unknown as StageRegia;
    render(<RegiaMixNotice regia={regia} />);
    expect(screen.getByRole('status').textContent).toBe('Preparing “First Light” in A…');
    expect(screen.getByRole('button').textContent).toBe('Play in G');
  });
});
