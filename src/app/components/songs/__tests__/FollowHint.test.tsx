// Walk 8 (Dec 28): after a new song with words and no backing track, one quiet line says the next step.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { FollowHint } from '../FollowHint';
import { noteNewSong, wantsFollowHint } from '@/lib/songNextStep';
import type { Song } from '@/lib/services/songs';

const LINE = 'To make the words follow, add a backing track.';
const song = { id: 's1', title: 'Ferry Lights', lyrics: '[Verse]\nOver the water' } as unknown as Song;
const onAdd = vi.fn();
const show = (over: Partial<Song> = {}, canEdit = true) => render(<FollowHint song={{ ...song, ...over } as Song} canEdit={canEdit} onAdd={onAdd} />);

beforeEach(() => {
  localStorage.clear();
  onAdd.mockReset();
  noteNewSong('s1');
});
afterEach(() => cleanup());

describe('the next step on a new song', () => {
  it('said to who can edit, and opens the track’s place', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: LINE }));
    expect(onAdd).toHaveBeenCalled();
  });
  it('dismissed, it stays away', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText(LINE)).toBeNull();
    expect(wantsFollowHint('s1')).toBe(false);
  });
  it('done once the track is there', () => {
    show({ backing_track: true, audio_url: 'sb://song-files/a.mp3' });
    expect(screen.queryByText(LINE)).toBeNull();
    expect(wantsFollowHint('s1')).toBe(false);
  });
  it('never to a member, on a song without words, or on any other song', () => {
    show({}, false);
    show({ lyrics: '' });
    show({ id: 's2' });
    expect(screen.queryByText(LINE)).toBeNull();
  });
});
