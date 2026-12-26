import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, act } from '@testing-library/react';

/** What opens from the song's page or its editor is as light or dark as they are; on stage it stays dark. */

vi.mock('@/lib/services/personalLayer', () => ({
  addPersonalFile: vi.fn(),
  deletePersonalFile: vi.fn(),
  deletePersonalNote: vi.fn(),
  markMyNotesInfoSeen: vi.fn(),
  myNotesInfoSeen: () => true,
  savePersonalNote: vi.fn(),
  usePersonalLayer: () => ({ notes: [], files: [] }),
  useShowMyNotes: () => [true, vi.fn()] as const,
}));
vi.mock('@/lib/services/songFiles', () => ({ openSongResource: vi.fn(), SONG_FILE_ACCEPT: '*/*', songFileAccept: () => '*/*', prepareSongFile: vi.fn(), isStoredSongFile: () => false }));

import { useBeOnStage } from '@/lib/onStage';
import { openBarSheet, openNoteFor, PersonalLayerSheets } from '../PersonalLayer';
import { WhoSingsWhatSheet } from '../WhoSingsWhat';
import { SongOptions } from '../reading/SongOptions';

afterEach(cleanup);

const DARK_ONLY = /\bdark\b|sheet-foreground|text-white|bg-white|border-white/;
const themed = () => {
  const dialog = screen.getByRole('dialog');
  expect(dialog.className).toContain('bg-background');
  expect(dialog.outerHTML).not.toMatch(DARK_ONLY);
};
const dark = () => {
  const dialog = screen.getByRole('dialog');
  expect(dialog.className).toContain('bg-sheet');
  expect(dialog.querySelector('.dark')).not.toBeNull();
};
const Stage: React.FC = () => {
  useBeOnStage();
  return null;
};
const song = { id: 's1', band_id: 'b1', title: 'Paper Boats', lyrics: '# Verse 1\nPaper boats on the water' };

describe('sheets over the song', () => {
  it('my note, and a bar held', () => {
    render(<PersonalLayerSheets />);
    act(() => openNoteFor(song, null));
    themed();
    act(() => openBarSheet(song, { place: 'Verse 1 · Bar 2', go: vi.fn() }));
    themed();
  });

  it('my note on stage stays dark, and is light again after it', () => {
    const at = (on: boolean) => (<>{on && <Stage />}<PersonalLayerSheets /></>);
    const view = render(at(true));
    act(() => openNoteFor(song, null));
    dark();
    view.rerender(at(false));
    themed();
  });

  it('who sings what: with the page, and dark on stage', () => {
    const sheet = <WhoSingsWhatSheet songTitle="Ferry Lights" parts={['lead', 'v2']} lyrics={'# Verse 1\nHold the rail'} song={null} onClose={() => undefined} onSave={async () => null} />;
    const view = render(sheet);
    themed();
    view.unmount();
    render(<><Stage />{sheet}</>);
    dark();
  });

  it('the song’s options, its notes and what is behind More', () => {
    const options = (page: 'options' | 'notes' | 'more') => (
      <SongOptions
        page={page}
        go={vi.fn()}
        title="Paper Boats"
        facts={['G', '108 BPM']}
        status={{ now: 'ready', set: vi.fn() }}
        main={[]}
        notes={{ band: 'Quiet bridge', mine: null, count: 0, onMine: vi.fn() }}
        files={null}
        more={[{ key: 'x', label: 'Copy to another band', onSelect: vi.fn() }]}
      />
    );
    for (const page of ['options', 'notes', 'more'] as const) {
      const view = render(options(page));
      themed();
      view.unmount();
    }
  });
});

/** Dark by default (`BwSheet`), so each one here has to say it. */
describe('every sheet of the song says its tone', () => {
  const ROOT = path.resolve(__dirname, '../../');
  /** Not on the song's page or in its editor: the setlist's own, and Live's "Take everyone to". */
  const ELSEWHERE = new Set(['songs/SongChecklistSheet.tsx', 'songs/reading/SetKey.tsx', 'score/ScoreJump.tsx']);
  const files = ['songs', 'score', 'mysongs'].flatMap((d) =>
    (fs.readdirSync(path.join(ROOT, d), { recursive: true }) as string[]).filter((f) => f.endsWith('.tsx') && !f.includes('__tests__')).map((f) => `${d}/${f}`),
  );
  const silent = (file: string) => {
    const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
    return [...src.matchAll(/<(BwSheet|ActionSheet|OptionsSheet|FormSheet)\b/g)].flatMap((m) => {
      let depth = 0;
      let end = m.index! + m[0].length;
      for (; end < src.length; end++) {
        if (src[end] === '{') depth++;
        else if (src[end] === '}') depth--;
        else if (src[end] === '>' && depth === 0) break;
      }
      return /\stone=/.test(src.slice(m.index, end)) ? [] : [`${file}:${src.slice(0, m.index).split('\n').length}`];
    });
  };
  it('none is left to the dark default', () => {
    expect(files.length).toBeGreaterThan(60);
    expect(files.filter((f) => !ELSEWHERE.has(f)).flatMap(silent)).toEqual([]);
  });
});
