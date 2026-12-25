import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ rpc: vi.fn(), upload: vi.fn(), remove: vi.fn(), note: vi.fn(), rows: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ isDemoMode: false, supabase: { rpc: h.rpc, from: () => ({ select: () => ({ in: h.rows }) }), storage: { from: () => ({ upload: h.upload, remove: h.remove }) } } }));
vi.mock('@/lib/score/store', () => ({ SCORE_BUCKET: 'song-scores', noteScore: h.note }));

import { assignParts, readScoreText, removeScore, saveScore, scoreFilesOf } from '../songScores';

const XML =
  '<score-partwise><part-list><score-part id="P1"><part-name>Bass</part-name></score-part></part-list><part id="P1"><measure number="1"><note><pitch><step>C</step><octave>3</octave></pitch><duration>4</duration></note></measure></part></score-partwise>';
const file = readScoreText(XML, 'song.musicxml').file!;
const who = ['u', 'b', 's'] as const;
const was = { songId: 's', bandId: 'b', path: 'b/s/old.mxl', players: { jonah: 'P1', gone: 'P9' } } as never;

beforeEach(() => {
  h.rpc.mockReset().mockResolvedValue({ data: { unused: ['b/s/old.mxl', 'b/s/half.mxl'] }, error: null });
  h.upload.mockReset().mockResolvedValue({ error: null });
  h.remove.mockReset().mockResolvedValue({ error: null });
  h.note.mockReset().mockResolvedValue(undefined);
});

describe('a song’s digital score', () => {
  it('is uploaded, saved with its players, and the one it replaces goes', async () => {
    const { score } = await saveScore(...who, file, { source: 'file', players: { P1: ['jonah', 'lena'] } });
    expect(score).toMatchObject({ players: { jonah: 'P1', lena: 'P1' }, fileName: 'song.musicxml' });
    expect(score!.path).toMatch(/^b\/s\/.+\.mxl$/);
    expect(h.rpc).toHaveBeenCalledWith('bw_save_score', expect.objectContaining({ p_song_id: 's', p_path: score!.path, p_players: { P1: ['jonah', 'lena'] } }));
    expect(h.remove).toHaveBeenCalledWith(['b/s/old.mxl', 'b/s/half.mxl']);
  });
  it('refused by the server: the old one stays, the new file goes', async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'Not allowed' } });
    expect(await saveScore(...who, file, { source: 'photo', players: {} })).toEqual({ score: null, problem: 'refused' });
    expect(h.remove).toHaveBeenCalledTimes(1);
    expect(h.remove).not.toHaveBeenCalledWith(['b/s/old.mxl']);
    expect(h.note).not.toHaveBeenCalled();
  });
  it('says what went wrong with a file or the connection', async () => {
    expect(readScoreText('hello', null).problem).toBe('not-musicxml');
    h.upload.mockResolvedValue({ error: { message: 'Failed to fetch' } });
    expect((await saveScore(...who, file, { source: 'file', players: {} })).problem).toBe('offline');
    h.rpc.mockRejectedValue(new TypeError('Load failed'));
    expect((await assignParts('u', was, {})).problem).toBe('offline');
    expect(await removeScore('u', was)).toBe('offline');
  });
  it('a song deleted after the flag went off: its file is still known, to be removed', async () => {
    h.rows.mockResolvedValue({ data: [{ song_id: 's', path: 'b/s/old.mxl' }], error: null });
    expect([...(await scoreFilesOf([{ id: 's' }]))]).toEqual([['s', 'b/s/old.mxl']]);
    h.rows.mockRejectedValue(new TypeError('Load failed'));
    expect((await scoreFilesOf([{ id: 's' }])).size).toBe(0);
  });
});
