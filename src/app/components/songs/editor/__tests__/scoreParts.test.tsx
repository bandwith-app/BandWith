// The digital score in the editor: added, given out and taken away where the song's other files are, and
// brought in by Import with the words and the chart of the same file.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('@/lib/supabase', () => {
  const chain: any = new Proxy({}, { get: (_, k: string) => (k === 'then' ? (yes: any) => Promise.resolve({ data: [], error: null }).then(yes) : k === 'maybeSingle' || k === 'single' ? async () => ({ data: null, error: null }) : () => chain) });
  return {
    isDemoMode: false,
    supabase: { from: () => chain, rpc: async () => ({ data: null, error: null }), auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) } },
    getSafeUser: async () => ({ data: { user: { id: 'me' } } }),
  };
});
const at = vi.hoisted(() => ({
  flag: true,
  score: null as unknown,
  band: {
    selectedBand: {
      id: 'band-1',
      name: 'Velvet Static',
      members: [
        { user_id: 'me', role: 'admin', instrument: 'Vocals', profile: { full_name: 'June Park' } },
        { user_id: 'dre', role: 'member', instrument: 'Drums', profile: { full_name: 'Dre Cole' } },
      ],
    },
    isAdmin: true,
  },
}));
vi.mock('@/lib/BandContext', async () => ({ default: (await import('react')).createContext(undefined), useBand: () => at.band, useOptionalBand: () => at.band }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/flags', async (orig) => ({ ...(await orig<typeof import('@/lib/flags')>()), useBandFlag: () => at.flag }));
vi.mock('@/lib/score/store', async (orig) => ({ ...(await orig<typeof import('@/lib/score/store')>()), useSongScore: (_b: string, id?: string) => (id ? at.score : null) }));
const saveScore = vi.hoisted(() => vi.fn(async () => ({ score: {}, problem: null })));
const removeScore = vi.hoisted(() => vi.fn(async () => null));
vi.mock('@/lib/services/songScores', async (orig) => ({ ...(await orig<typeof import('@/lib/services/songScores')>()), saveScore, removeScore }));
const quickAddSong = vi.hoisted(() => vi.fn());
vi.mock('@/lib/services/quickAddSong', () => ({ quickAddSong }));
vi.mock('@/lib/services/songs', async (orig) => ({ ...(await orig<typeof import('@/lib/services/songs')>()), updateSong: vi.fn(async (id: string, c: object) => ({ data: { id, ...c }, error: null })) }));

import type { Song } from '@/lib/services/songs';
import { readScoreText } from '@/lib/services/songScores';
import { SongAddPage } from '../SongAddPage';
import { SongEditorPage } from '../SongEditorPage';

const part = (id: string, words: boolean) =>
  `<part id="${id}">${[1, 2]
    .map((n) => `<measure number="${n}">${n === 1 ? '<attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time></attributes>' : ''}${words ? `<harmony><root><root-step>${n === 1 ? 'C' : 'G'}</root-step></root><kind>major</kind></harmony>` : ''}<note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><type>whole</type>${words ? `<lyric><syllabic>single</syllabic><text>Lamp</text></lyric>` : ''}</note></measure>`)
    .join('')}</part>`;
const XML = `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Voice</part-name></score-part><score-part id="P2"><part-name>Drums</part-name></score-part></part-list>${part('P1', true)}${part('P2', false)}</score-partwise>`;
// jsdom's File has no arrayBuffer().
const file = () => Object.defineProperty(new File([XML], 'Paper Lamps.musicxml'), 'arrayBuffer', { value: async () => new TextEncoder().encode(XML).buffer });

const saved = vi.fn();
const open = (over: object = {}, step: 'files' | 'words' = 'files') =>
  render(<SongEditorPage song={{ id: 's1', band_id: 'band-1', title: 'Paper Lamps', key: 'G', bpm: null, time_signature: null, lyrics: '', chord_chart: null, band_marks: null, status: 'ready', updated_at: 't1', ...over } as unknown as Song} pane={false} step={step} stepRev={0} onDone={vi.fn()} onSaved={saved} onSetStatus={vi.fn(async () => true)} liveV2={false} />);
const read = () => readScoreText(XML, 'Paper Lamps.musicxml').file!;
const stored = (players: Record<string, string> = { me: 'P1' }) => ({ songId: 's1', bandId: 'band-1', path: 'p', fileName: 'x', source: 'file', updatedAt: '', parts: read().parts, form: read().form, players });
const bring = async () => {
  fireEvent.change(document.querySelector('[data-import-file]')!, { target: { files: [file()] } });
  return within(await screen.findByRole('dialog', { name: /What’s inside/ }));
};

beforeEach(() => {
  localStorage.clear();
  at.flag = true;
  at.score = null;
  at.band.isAdmin = true;
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('among the song’s files', () => {
  it('is added there: the file, who plays what from the instruments, shared', async () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: /Add a digital score/ }));
    fireEvent.change(screen.getByTestId('score-file'), { target: { files: [file()] } });
    fireEvent.click(await screen.findByRole('button', { name: 'Share the parts' }));
    await waitFor(() => expect(saveScore).toHaveBeenCalled());
    expect((saveScore.mock.calls[0] as unknown[])[4]).toMatchObject({ source: 'file', players: { P1: ['me'], P2: ['dre'] } });
  });

  it('says how many parts have a player, opens who plays what, and goes away once asked', async () => {
    at.score = stored();
    open();
    const row = screen.getByTestId('score-parts-row');
    expect(row).toHaveTextContent('2 parts · 1 of 2 with a player');
    fireEvent.click(within(row).getByRole('button', { name: 'Who plays what' }));
    expect(await screen.findByRole('dialog', { name: /Who plays what/ })).toHaveTextContent('Voice');
    cleanup();
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Remove the digital score' }));
    expect(removeScore).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: 'Remove the score' }));
    await waitFor(() => expect(removeScore).toHaveBeenCalled());
  });

  it('says when its bars are not the song’s', () => {
    at.score = stored();
    open({ chord_chart: { v: 1, source: 'manual', title: '', key: 'G', time: '4/4', sections: [{ name: 'A', bars: [{ chords: ['G'] }, { chords: ['D'] }, { chords: ['C'] }] }] } });
    expect(screen.getByText(/In Live this score stays still/)).toBeInTheDocument();
  });

  it.each([
    ['the band doesn’t have digital scores', () => (at.flag = false)],
    ['someone who doesn’t run the band', () => (at.band.isAdmin = false)],
  ])('not there: %s', (_, set) => {
    set();
    open();
    expect(screen.queryByText('Add a digital score')).toBeNull();
  });
});

describe('Import', () => {
  it('a MusicXML file brings its parts too: who plays what comes next', async () => {
    open({}, 'words');
    fireEvent.click(screen.getByRole('button', { name: /^Import/ }));
    const sheet = await bring();
    expect(sheet.getByRole('switch', { name: 'Digital score' })).toBeChecked();
    fireEvent.click(sheet.getByRole('button', { name: 'Add to the song' }));
    expect(await screen.findByRole('dialog', { name: /2 parts found/ })).toBeInTheDocument();
    expect(saveScore).not.toHaveBeenCalled();
  });

  it('its chart left out: the score is said to stay still, with what puts it right', async () => {
    open({ lyrics: '# Verse\nPaper lamps' }, 'words');
    fireEvent.click(screen.getByRole('button', { name: /^Import/ }));
    const sheet = await bring();
    expect(sheet.queryByText(/stays still/)).toBeNull();
    fireEvent.click(sheet.getByRole('switch', { name: 'Chart, by bars' }));
    expect(sheet.getByText(/stays still.*Take its chart too/)).toBeInTheDocument();
  });

  it('where digital scores are off, words and chart only', async () => {
    at.flag = false;
    open({}, 'words');
    fireEvent.click(screen.getByRole('button', { name: /^Import/ }));
    expect((await bring()).queryByRole('switch', { name: 'Digital score' })).toBeNull();
  });
});

describe('a song being added', () => {
  const add = () => render(<SongAddPage open onClose={vi.fn()} bandId="band-1" pane={false} songs={[]} initialTitle="Paper Lamps" onSaved={saved} onKept={vi.fn()} />);
  const give = async () => {
    fireEvent.click(screen.getByRole('button', { name: /Add a digital score/ }));
    fireEvent.change(screen.getByTestId('score-file'), { target: { files: [file()] } });
    fireEvent.click(await screen.findByRole('button', { name: 'Add to the song' }));
    expect(await screen.findByTestId('score-parts-row')).toHaveTextContent('2 parts');
  };

  it('its parts wait, and go up once the song is there', async () => {
    quickAddSong.mockResolvedValue({ song: { id: 'new-1', band_id: 'band-1', title: 'Paper Lamps' } });
    add();
    await give();
    expect(saveScore).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(saved).toHaveBeenCalled());
    expect((saveScore.mock.calls[0] as unknown[]).slice(1, 3)).toEqual(['band-1', 'new-1']);
  });

  it('taken away before it is added: nothing goes up', async () => {
    quickAddSong.mockResolvedValue({ song: { id: 'new-1', band_id: 'band-1', title: 'Paper Lamps' } });
    add();
    await give();
    fireEvent.click(screen.getByRole('button', { name: 'Remove the digital score' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(saved).toHaveBeenCalled());
    expect(saveScore).not.toHaveBeenCalled();
  });
});
