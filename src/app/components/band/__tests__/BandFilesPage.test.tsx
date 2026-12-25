/**
 * Audit 12-15 D-20: the band had no place for its files (the venue's load-in
 * PDF, a stage plot, the W-9). "Band files": every member opens them; admins
 * add, rename and delete; offline the last list stays readable and opening
 * says it needs internet. Made-up New York area files.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';

const svc = vi.hoisted(() => ({
  files: [] as any[],
  cachedError: null as string | null,
  uploaded: [] as string[],
  deleted: [] as string[],
  renamed: [] as string[],
  opened: [] as string[],
  lists: 0,
  unconfirmed: false,
  // Re-review 7: per file name, how its upload ends.
  outcome: {} as Record<string, 'unconfirmed' | 'failed'>,
  // Re-review 11: other bands' lists, and a list read held until released.
  byBand: {} as Record<string, any[]>,
  gate: null as null | Promise<void>,
  // Re-review 15: how many reads answer stale (a file landed meanwhile).
  stale: 0,
  uploadGate: null as null | Promise<void>,
  // Re-review 16: like the service, a file added makes reads begun before it stale.
  generation: 0,
  // Re-review 23: this device's changes the service still carries.
  device: [] as any[],
  // Dec 20 feedback 254: how a rename ends.
  renameError: null as string | null,
}));
vi.mock('@/lib/services/bandFiles', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/bandFiles')>()),
  listBandFiles: async (bandId: string) => {
    svc.lists++;
    const began = svc.generation;
    // What the server had when asked (re-review 13), answered when released.
    const files = svc.byBand[bandId] ?? svc.files;
    const gate = svc.gate;
    if (gate && bandId === 'b1') {
      svc.gate = null;
      await gate;
    }
    const stale = svc.stale > 0 ? (svc.stale--, { stale: true as const }) : began !== svc.generation ? { stale: true as const } : {};
    return { files, cached: !!svc.cachedError, error: svc.cachedError, ...stale };
  },
  uploadBandFile: async (_b: string, f: File) => {
    if (svc.uploadGate) await svc.uploadGate;
    svc.uploaded.push(f.name);
    if (svc.outcome[f.name] === 'failed') return { file: null, error: 'denied' };
    if (svc.unconfirmed || svc.outcome[f.name] === 'unconfirmed') return { file: null, error: 'Failed to fetch', unconfirmed: true };
    const file = { id: `new-${f.name}`, band_id: 'b1', name: f.name, mime: 'application/pdf', size: f.size, ref: 'sb://band-files/b1/x', uploaded_by: 'u1', created_at: '2026-12-15T15:00:00Z' };
    svc.files = [file, ...svc.files.filter((x) => x.id !== file.id)];
    svc.generation++;
    return { file, error: null };
  },
  deleteBandFile: async (f: { id: string }) => {
    svc.deleted.push(f.id);
    svc.files = svc.files.filter((x) => x.id !== f.id);
    svc.generation++;
    return { error: null };
  },
  withDeviceChanges: (_b: string, _u: string | null, list: any[]) => [...svc.device.filter((f) => !list.some((x) => x.id === f.id)), ...list],
  renameBandFile: async (id: string, name: string, scope?: { bandId: string }) => {
    svc.renamed.push(`${id}:${name}`);
    if (svc.renameError) return { error: svc.renameError };
    svc.files = svc.files.map((x) => (x.id === id ? { ...x, name } : x));
    if (scope?.bandId) svc.generation++;
    return { error: null };
  },
}));
vi.mock('@/lib/services/songFiles', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/songFiles')>()),
  openSongResource: async (ref: string) => (svc.opened.push(ref), true),
}));
const who = vi.hoisted(() => ({ role: 'member', band: 'b1' }));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/lib/BandContext', () => ({
  useOptionalBand: () => ({
    selectedBand: who.band === 'b1' ? { id: 'b1', name: 'Velvet Static', user_role: who.role } : { id: 'b2', name: 'Hudson Line', user_role: who.role },
    bands: [{ id: 'b1', name: 'Velvet Static', user_role: who.role, members: [{ user_id: 'a1', profile: { full_name: 'Marta C.', email: 'marta@example.com' } }] }, { id: 'b2', name: 'Hudson Line', user_role: who.role }],
  }),
}));

import { FilesScreen } from '../BandFilesPage';
import { onModeration } from '@/lib/moderation';
import { reportNetworkStatus } from '@/lib/offline/networkState';
import { askSpot, clearSpot, onSpotGone } from '@/lib/spotlight';

const LOAD_IN = { id: 'f1', band_id: 'b1', name: 'The Loft load-in.pdf', mime: 'application/pdf', size: 245_000, ref: 'sb://band-files/b1/f1-load-in.pdf', uploaded_by: 'a1', created_at: '2026-12-10T15:00:00Z' };

beforeEach(() => {
  Object.assign(svc, { files: [LOAD_IN], cachedError: null, uploaded: [], deleted: [], renamed: [], opened: [], lists: 0, unconfirmed: false, outcome: {}, byBand: {}, gate: null, stale: 0, uploadGate: null, generation: 0, device: [], renameError: null });
  who.role = 'member';
  who.band = 'b1';
});
afterEach(() => reportNetworkStatus(true));

describe('Band files (D-20)', () => {
  it('a member sees and opens the band files, with no add, rename or delete', async () => {
    render(<FilesScreen bandId="b1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open The Loft load-in.pdf' }));
    await waitFor(() => expect(svc.opened).toEqual(['sb://band-files/b1/f1-load-in.pdf']));
    expect(screen.queryByRole('button', { name: 'Add files' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Rename / })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Delete / })).toBeNull();
  });

  it('a report names who added the file, so they can be blocked with it', async () => {
    const asked = vi.fn();
    const off = onModeration(asked);
    render(<FilesScreen bandId="b1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Report The Loft load-in.pdf' }));
    expect(asked).toHaveBeenCalledWith({ report: { kind: 'band_file', id: 'f1', person: { id: 'a1', name: 'Marta C.' } } });
    off();
  });

  it('an admin adds, renames and deletes', async () => {
    who.role = 'admin';
    render(<FilesScreen bandId="b1" />);
    await screen.findByText('The Loft load-in.pdf');
    const pdf = new File(['%PDF'], 'Stage plot.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByTestId('band-files-input'), { target: { files: [pdf] } });
    expect(await screen.findByText('Stage plot.pdf')).toBeTruthy();
    expect(svc.uploaded).toEqual(['Stage plot.pdf']);

    fireEvent.click(screen.getByRole('button', { name: 'Rename The Loft load-in.pdf' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Load-in, The Loft.pdf' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Load-in, The Loft.pdf')).toBeTruthy();
    expect(svc.renamed).toEqual(['f1:Load-in, The Loft.pdf']);

    fireEvent.click(screen.getByRole('button', { name: 'Delete Load-in, The Loft.pdf' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByText('Load-in, The Loft.pdf')).toBeNull());
    expect(svc.deleted).toEqual(['f1']);
  });

  // Codex re-review 6 (12-17): an upload whose row may have saved is not
  // "wasn't added" (a retry would add it twice): the list is read again.
  it('an upload that can\'t be confirmed says so and reads the list again', async () => {
    who.role = 'admin';
    render(<FilesScreen bandId="b1" />);
    await screen.findByText('The Loft load-in.pdf');
    const before = svc.lists;
    svc.unconfirmed = true;
    svc.files = [LOAD_IN, { ...LOAD_IN, id: 'f2', name: 'Stage plot.pdf', ref: 'sb://band-files/b1/f2-stage-plot.pdf' }];
    fireEvent.change(screen.getByTestId('band-files-input'), { target: { files: [new File(['%PDF'], 'Stage plot.pdf', { type: 'application/pdf' })] } });
    expect(await screen.findByText('We couldn’t confirm Stage plot.pdf was added. Check the list before adding it again.')).toBeTruthy();
    expect(screen.queryByText(/wasn’t added/)).toBeNull();
    await waitFor(() => expect(svc.lists).toBeGreaterThan(before));
    expect(await screen.findByText('Stage plot.pdf')).toBeTruthy();
  });

  // Codex re-review 7 (12-17): the re-read after an unconfirmed upload
  // must not drop a file added in the same batch when it falls back to the
  // cached list; and every file's problem stays on screen.
  it('a re-read that only gets the cached list keeps the files just added', async () => {
    who.role = 'admin';
    render(<FilesScreen bandId="b1" />);
    await screen.findByText('The Loft load-in.pdf');
    svc.outcome = { 'B.pdf': 'unconfirmed' };
    svc.cachedError = 'Failed to fetch';
    const a = new File(['%PDF'], 'Stage plot.pdf', { type: 'application/pdf' });
    const b = new File(['%PDF'], 'B.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByTestId('band-files-input'), { target: { files: [a, b] } });
    expect(await screen.findByText('We couldn’t confirm B.pdf was added. Check the list before adding it again.')).toBeTruthy();
    await waitFor(() => expect(svc.lists).toBeGreaterThan(1));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(screen.getByText('Stage plot.pdf')).toBeTruthy();
  });

  it('a re-read whose error has no words still keeps the files just added', async () => {
    who.role = 'admin';
    render(<FilesScreen bandId="b1" />);
    await screen.findByText('The Loft load-in.pdf');
    svc.outcome = { 'B.pdf': 'unconfirmed' };
    svc.cachedError = '';
    svc.files = [];
    const a = new File(['%PDF'], 'Stage plot.pdf', { type: 'application/pdf' });
    const b = new File(['%PDF'], 'B.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByTestId('band-files-input'), { target: { files: [a, b] } });
    expect(await screen.findByText('We couldn’t confirm B.pdf was added. Check the list before adding it again.')).toBeTruthy();
    await waitFor(() => expect(svc.lists).toBeGreaterThan(1));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(screen.getByText('Stage plot.pdf')).toBeTruthy();
  });

  // Codex re-review 10 (12-17): going offline after an upload re-reads the
  // list; a refresh that only gets the cached list keeps what is on screen.
  it('going offline after an upload keeps the file just added', async () => {
    who.role = 'admin';
    render(<FilesScreen bandId="b1" />);
    await screen.findByText('The Loft load-in.pdf');
    const pdf = new File(['%PDF'], 'Stage plot.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByTestId('band-files-input'), { target: { files: [pdf] } });
    expect(await screen.findByText('Stage plot.pdf')).toBeTruthy();
    const before = svc.lists;
    svc.cachedError = 'Failed to fetch';
    act(() => reportNetworkStatus(false));
    await waitFor(() => expect(svc.lists).toBeGreaterThan(before));
    await act(async () => {});
    expect(screen.getByText('Stage plot.pdf')).toBeTruthy();
    expect(screen.getByText('The Loft load-in.pdf')).toBeTruthy();
  });

  // Codex re-review 11 (12-17): a re-read of one band answering after the
  // screen moved to another band never shows the first band's files.
  it('a late re-read of the band left behind does not replace the new band\'s files', async () => {
    who.role = 'admin';
    svc.byBand = { b2: [{ ...LOAD_IN, id: 'g1', band_id: 'b2', name: 'Hoboken set list.pdf', ref: 'sb://band-files/b2/g1.pdf' }] };
    const { rerender } = render(<FilesScreen />);
    await screen.findByText('The Loft load-in.pdf');
    let release!: () => void;
    svc.gate = new Promise<void>((r) => (release = r));
    svc.outcome = { 'B.pdf': 'unconfirmed' };
    fireEvent.change(screen.getByTestId('band-files-input'), { target: { files: [new File(['%PDF'], 'B.pdf', { type: 'application/pdf' })] } });
    await waitFor(() => expect(svc.gate).toBeNull());
    who.band = 'b2';
    rerender(<FilesScreen />);
    expect(await screen.findByText('Hoboken set list.pdf')).toBeTruthy();
    await act(async () => {
      release();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(screen.getByText('Hoboken set list.pdf')).toBeTruthy();
    expect(screen.queryByText('The Loft load-in.pdf')).toBeNull();
  });

  // Codex re-review 12 (12-17): an upload made while the first list read
  // is still out would be wiped by that read failing; adding waits for it.
  it('adding waits for the first list read', async () => {
    who.role = 'admin';
    let release!: () => void;
    svc.gate = new Promise<void>((r) => (release = r));
    svc.cachedError = 'Failed to fetch';
    svc.files = [];
    render(<FilesScreen bandId="b1" />);
    expect((screen.getByRole('button', { name: 'Add files' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByTestId('band-files-input'), { target: { files: [new File(['%PDF'], 'Stage plot.pdf', { type: 'application/pdf' })] } });
    await act(async () => {
      release();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(svc.uploaded).toEqual([]);
    // The read failed with no copy: it says so, with no Add files (Dec 20 feedback 252).
    expect(await screen.findByText('Couldn’t load your files')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add files' })).toBeNull();
  });

  // Codex re-review 13 (12-17): the re-read after an unconfirmed upload
  // answering late, after a newer read already showed the file, is dropped.
  it('a late re-read never replaces a newer list', async () => {
    who.role = 'admin';
    render(<FilesScreen bandId="b1" />);
    await screen.findByText('The Loft load-in.pdf');
    let release!: () => void;
    svc.gate = new Promise<void>((r) => (release = r));
    svc.outcome = { 'B.pdf': 'unconfirmed' };
    fireEvent.change(screen.getByTestId('band-files-input'), { target: { files: [new File(['%PDF'], 'B.pdf', { type: 'application/pdf' })] } });
    await waitFor(() => expect(svc.gate).toBeNull());
    // Its row saved after all; the reconnect read shows it.
    svc.files = [{ ...LOAD_IN, id: 'b', name: 'B.pdf', ref: 'sb://band-files/b1/b.pdf' }, LOAD_IN];
    act(() => reportNetworkStatus(false));
    expect(await screen.findByText('B.pdf')).toBeTruthy();
    await act(async () => {
      release();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(screen.getByText('B.pdf')).toBeTruthy();
  });

  // Codex re-review 14 (12-17): a file a refresh already shows is not
  // listed twice when its upload is confirmed after.
  it('a confirmed upload already on screen is listed once', async () => {
    who.role = 'admin';
    svc.files = [{ ...LOAD_IN, id: 'new-Stage plot.pdf', name: 'Stage plot.pdf', ref: 'sb://band-files/b1/x' }, LOAD_IN];
    render(<FilesScreen bandId="b1" />);
    await screen.findByText('Stage plot.pdf');
    fireEvent.change(screen.getByTestId('band-files-input'), { target: { files: [new File(['%PDF'], 'Stage plot.pdf', { type: 'application/pdf' })] } });
    await waitFor(() => expect(svc.uploaded).toEqual(['Stage plot.pdf']));
    await act(async () => {});
    expect(screen.getAllByText('Stage plot.pdf')).toHaveLength(1);
  });

  // ... and a refresh asked before the upload landed doesn't take it away.
  it('a refresh asked before an upload landed does not take the file away', async () => {
    who.role = 'admin';
    render(<FilesScreen bandId="b1" />);
    await screen.findByText('The Loft load-in.pdf');
    act(() => reportNetworkStatus(false));
    await waitFor(() => expect(svc.lists).toBe(2));
    let release!: () => void;
    svc.gate = new Promise<void>((r) => (release = r));
    act(() => reportNetworkStatus(true));
    await waitFor(() => expect(svc.gate).toBeNull());
    fireEvent.change(screen.getByTestId('band-files-input'), { target: { files: [new File(['%PDF'], 'Stage plot.pdf', { type: 'application/pdf' })] } });
    expect(await screen.findByText('Stage plot.pdf')).toBeTruthy();
    await act(async () => {
      release();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(screen.getByText('Stage plot.pdf')).toBeTruthy();
  });

  // Codex re-review 15 (12-17): a first read made stale by an upload that
  // landed meanwhile (from a screen closed before) reads again.
  it('a stale first read reads the list again instead of staying blank', async () => {
    who.role = 'admin';
    svc.stale = 1;
    render(<FilesScreen bandId="b1" />);
    expect(await screen.findByText('The Loft load-in.pdf')).toBeTruthy();
    expect(svc.lists).toBe(2);
    expect((screen.getByRole('button', { name: 'Add files' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('a file that fails after the page closed (a notification, Back) is said over the app', async () => {
    who.role = 'admin';
    const { unmount } = render(<FilesScreen bandId="b1" />);
    await screen.findByText('The Loft load-in.pdf');
    let release!: () => void;
    svc.uploadGate = new Promise<void>((r) => (release = r));
    svc.outcome = { 'C.pdf': 'failed' };
    const said: string[] = [];
    const hear = (e: Event) => said.push((e as CustomEvent<{ message: string }>).detail.message);
    window.addEventListener('bw:toast', hear);
    fireEvent.change(screen.getByTestId('band-files-input'), { target: { files: [new File(['%PDF'], 'C.pdf', { type: 'application/pdf' })] } });
    unmount();
    await act(async () => {
      release();
      await new Promise((r) => setTimeout(r, 0));
    });
    window.removeEventListener('bw:toast', hear);
    expect(said).toEqual([expect.stringContaining('C.pdf wasn’t added')]);
  });

  it('a screen closed during an unconfirmed upload reads nothing after', async () => {
    who.role = 'admin';
    const { unmount } = render(<FilesScreen bandId="b1" />);
    await screen.findByText('The Loft load-in.pdf');
    let release!: () => void;
    svc.uploadGate = new Promise<void>((r) => (release = r));
    svc.outcome = { 'B.pdf': 'unconfirmed' };
    fireEvent.change(screen.getByTestId('band-files-input'), { target: { files: [new File(['%PDF'], 'B.pdf', { type: 'application/pdf' })] } });
    const before = svc.lists;
    unmount();
    await act(async () => {
      release();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(svc.uploaded).toEqual(['B.pdf']);
    expect(svc.lists).toBe(before);
  });

  // Codex re-review 16 (12-17): a reconnect refresh an upload overtook is
  // asked again, so other admins' changes still show.
  it('a refresh overtaken by an upload is asked again', async () => {
    who.role = 'admin';
    render(<FilesScreen bandId="b1" />);
    await screen.findByText('The Loft load-in.pdf');
    act(() => reportNetworkStatus(false));
    await waitFor(() => expect(svc.lists).toBe(2));
    let release!: () => void;
    svc.gate = new Promise<void>((r) => (release = r));
    // Meanwhile another admin replaced the load-in with a stage plot.
    const plot = { ...LOAD_IN, id: 'p1', name: 'Hoboken stage plot.pdf', ref: 'sb://band-files/b1/p1.pdf' };
    act(() => reportNetworkStatus(true));
    await waitFor(() => expect(svc.gate).toBeNull());
    svc.files = [plot];
    fireEvent.change(screen.getByTestId('band-files-input'), { target: { files: [new File(['%PDF'], 'Stage plot.pdf', { type: 'application/pdf' })] } });
    expect(await screen.findByText('Stage plot.pdf')).toBeTruthy();
    await act(async () => {
      release();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(await screen.findByText('Hoboken stage plot.pdf')).toBeTruthy();
    expect(screen.getByText('Stage plot.pdf')).toBeTruthy();
    expect(screen.queryByText('The Loft load-in.pdf')).toBeNull();
  });

  // Codex re-review 17 (12-17): a stale answer that lands anyway (the third)
  // keeps the uploads confirmed meanwhile; and an upload a refresh already
  // shows keeps the refreshed row (another admin may have renamed it).
  it('a stale third answer keeps the uploads confirmed meanwhile', async () => {
    who.role = 'admin';
    render(<FilesScreen bandId="b1" />);
    await screen.findByText('The Loft load-in.pdf');
    act(() => reportNetworkStatus(false));
    await waitFor(() => expect(svc.lists).toBe(2));
    let release!: () => void;
    svc.gate = new Promise<void>((r) => (release = r));
    act(() => reportNetworkStatus(true));
    await waitFor(() => expect(svc.gate).toBeNull());
    fireEvent.change(screen.getByTestId('band-files-input'), { target: { files: [new File(['%PDF'], 'C.pdf', { type: 'application/pdf' })] } });
    expect(await screen.findByText('C.pdf')).toBeTruthy();
    svc.files = [LOAD_IN];
    svc.stale = 2;
    await act(async () => {
      release();
      await new Promise((r) => setTimeout(r, 0));
    });
    await waitFor(() => expect(svc.lists).toBe(5));
    await act(async () => {});
    expect(screen.getByText('C.pdf')).toBeTruthy();
  });

  it('an upload a refresh already shows keeps the refreshed row', async () => {
    who.role = 'admin';
    svc.files = [{ ...LOAD_IN, id: 'new-Stage plot.pdf', name: 'Stage plot (revised).pdf', ref: 'sb://band-files/b1/x' }, LOAD_IN];
    render(<FilesScreen bandId="b1" />);
    await screen.findByText('Stage plot (revised).pdf');
    fireEvent.change(screen.getByTestId('band-files-input'), { target: { files: [new File(['%PDF'], 'Stage plot.pdf', { type: 'application/pdf' })] } });
    await waitFor(() => expect(svc.uploaded).toEqual(['Stage plot.pdf']));
    await act(async () => {});
    expect(screen.getByText('Stage plot (revised).pdf')).toBeTruthy();
    expect(screen.queryByText('Stage plot.pdf')).toBeNull();
  });

  // Codex re-review 18 (12-17): a file uploaded and then deleted here while
  // a refresh was out does not come back with that refresh.
  it('a file uploaded and deleted during a refresh stays deleted', async () => {
    who.role = 'admin';
    render(<FilesScreen bandId="b1" />);
    await screen.findByText('The Loft load-in.pdf');
    act(() => reportNetworkStatus(false));
    await waitFor(() => expect(svc.lists).toBe(2));
    let release!: () => void;
    svc.gate = new Promise<void>((r) => (release = r));
    act(() => reportNetworkStatus(true));
    await waitFor(() => expect(svc.gate).toBeNull());
    fireEvent.change(screen.getByTestId('band-files-input'), { target: { files: [new File(['%PDF'], 'A.pdf', { type: 'application/pdf' })] } });
    expect(await screen.findByText('A.pdf')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Delete A.pdf' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(svc.deleted).toEqual(['new-A.pdf']));
    await act(async () => {
      release();
      await new Promise((r) => setTimeout(r, 0));
    });
    await waitFor(() => expect(svc.lists).toBe(4));
    await act(async () => {});
    expect(screen.queryByText('A.pdf')).toBeNull();
  });

  // Codex re-review 19 (12-17): what this screen deleted or renamed while
  // a read was out is applied to whatever answer lands, the stale third too.
  it('a stale answer that lands never brings back a file deleted here', async () => {
    who.role = 'admin';
    render(<FilesScreen bandId="b1" />);
    await screen.findByText('The Loft load-in.pdf');
    act(() => reportNetworkStatus(false));
    await waitFor(() => expect(svc.lists).toBe(2));
    let release!: () => void;
    svc.gate = new Promise<void>((r) => (release = r));
    act(() => reportNetworkStatus(true));
    await waitFor(() => expect(svc.gate).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Delete The Loft load-in.pdf' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(svc.deleted).toEqual(['f1']));
    // Every answer still lists it (stale, the third lands anyway).
    svc.files = [LOAD_IN];
    svc.stale = 2;
    await act(async () => {
      release();
      await new Promise((r) => setTimeout(r, 0));
    });
    await waitFor(() => expect(svc.lists).toBe(5));
    await act(async () => {});
    expect(screen.queryByText('The Loft load-in.pdf')).toBeNull();
  });

  it('a read out during a rename here never shows the old name', async () => {
    who.role = 'admin';
    render(<FilesScreen bandId="b1" />);
    await screen.findByText('The Loft load-in.pdf');
    act(() => reportNetworkStatus(false));
    await waitFor(() => expect(svc.lists).toBe(2));
    let release!: () => void;
    svc.gate = new Promise<void>((r) => (release = r));
    act(() => reportNetworkStatus(true));
    await waitFor(() => expect(svc.gate).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Rename The Loft load-in.pdf' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Load-in, The Loft.pdf' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Load-in, The Loft.pdf')).toBeTruthy();
    await act(async () => {
      release();
      await new Promise((r) => setTimeout(r, 0));
    });
    await act(async () => {});
    expect(screen.getByText('Load-in, The Loft.pdf')).toBeTruthy();
    expect(screen.queryByText('The Loft load-in.pdf')).toBeNull();
  });

  // Codex re-review 23 (12-17): a failed refresh of the list on screen
  // still shows the changes this device made (an upload from a closed screen).
  it('a failed refresh adds this device\'s changes to the list on screen', async () => {
    render(<FilesScreen bandId="b1" />);
    await screen.findByText('The Loft load-in.pdf');
    svc.device = [{ ...LOAD_IN, id: 'a1', name: 'Hoboken stage plot.pdf', ref: 'sb://band-files/b1/a1.pdf' }];
    svc.cachedError = 'Failed to fetch';
    act(() => reportNetworkStatus(false));
    expect(await screen.findByText('Hoboken stage plot.pdf')).toBeTruthy();
    expect(screen.getByText('The Loft load-in.pdf')).toBeTruthy();
  });

  it('a failed re-read after an unconfirmed upload adds this device\'s changes too', async () => {
    who.role = 'admin';
    render(<FilesScreen bandId="b1" />);
    await screen.findByText('The Loft load-in.pdf');
    svc.device = [{ ...LOAD_IN, id: 'a1', name: 'Hoboken stage plot.pdf', ref: 'sb://band-files/b1/a1.pdf' }];
    svc.outcome = { 'B.pdf': 'unconfirmed' };
    svc.cachedError = 'Failed to fetch';
    fireEvent.change(screen.getByTestId('band-files-input'), { target: { files: [new File(['%PDF'], 'B.pdf', { type: 'application/pdf' })] } });
    expect(await screen.findByText('Hoboken stage plot.pdf')).toBeTruthy();
  });

  it('every file that had a problem is named, the unconfirmed one too', async () => {
    who.role = 'admin';
    render(<FilesScreen bandId="b1" />);
    await screen.findByText('The Loft load-in.pdf');
    svc.outcome = { 'B.pdf': 'unconfirmed', 'C.pdf': 'failed' };
    const b = new File(['%PDF'], 'B.pdf', { type: 'application/pdf' });
    const c = new File(['%PDF'], 'C.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByTestId('band-files-input'), { target: { files: [b, c] } });
    const alert = await screen.findByText(/C\.pdf wasn’t added/);
    expect(alert.textContent).toContain('We couldn’t confirm B.pdf was added. Check the list before adding it again.');
  });

  it('a file type the band can’t share is refused before upload', async () => {
    who.role = 'admin';
    render(<FilesScreen bandId="b1" />);
    await screen.findByText('The Loft load-in.pdf');
    fireEvent.change(screen.getByTestId('band-files-input'), { target: { files: [new File(['x'], 'setup.exe', { type: 'application/x-msdownload' })] } });
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(svc.uploaded).toEqual([]);
  });

  it('offline: the last list stays, opening and adding say they need internet', async () => {
    who.role = 'admin';
    act(() => reportNetworkStatus(false));
    svc.cachedError = 'Failed to fetch';
    render(<FilesScreen bandId="b1" />);
    const open = (await screen.findByRole('button', { name: 'Open The Loft load-in.pdf' })) as HTMLButtonElement;
    expect(open.disabled).toBe(true);
    expect(screen.getByText('You’re offline. Files open and upload when you’re back online.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Add files' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('no files yet: the member is told the admins add them', async () => {
    svc.files = [];
    render(<FilesScreen bandId="b1" />);
    expect(await screen.findByText('No files yet. Your admins add them here.')).toBeTruthy();
  });

  // Dec 20 feedback 252: two files on the server, the read fails while
  // online: no "No files yet", no Add files, the error with Try again; Try
  // again shows the files once the server answers.
  it('a failed read says it couldn’t load, with Try again, never "No files yet" (252)', async () => {
    who.role = 'admin';
    svc.files = [];
    svc.cachedError = 'Failed to fetch';
    render(<FilesScreen bandId="b1" />);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Couldn’t load your files');
    expect(screen.queryByText(/No files yet/)).toBeNull();
    expect(screen.queryByText('Showing the last list on this device.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add files' })).toBeNull();
    svc.cachedError = null;
    svc.files = [LOAD_IN, { ...LOAD_IN, id: 'f2', name: 'Stage plot.pdf', ref: 'sb://band-files/b1/f2.pdf' }];
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Stage plot.pdf')).toBeTruthy();
    expect(screen.getByText('The Loft load-in.pdf')).toBeTruthy();
    expect(screen.queryByText('Couldn’t load your files')).toBeNull();
    expect(screen.getByRole('button', { name: 'Add files' })).toBeTruthy();
  });

  it('a failed read with a saved copy shows it, says it is a saved copy, with Try again (252)', async () => {
    svc.cachedError = 'Failed to fetch';
    render(<FilesScreen bandId="b1" />);
    expect(await screen.findByText('The Loft load-in.pdf')).toBeTruthy();
    expect(screen.getByText(/^Couldn’t update\./)).toBeTruthy();
    expect(screen.queryByText('Showing the last list on this device.')).toBeNull();
    svc.cachedError = null;
    svc.files = [LOAD_IN, { ...LOAD_IN, id: 'f2', name: 'Stage plot.pdf', ref: 'sb://band-files/b1/f2.pdf' }];
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Stage plot.pdf')).toBeTruthy();
    expect(screen.queryByText(/^Couldn’t update\./)).toBeNull();
  });

  // Dec 20 feedback 254: a refused rename says so inside the rename sheet,
  // by its Save, in words, with Try again; the typed name stays.
  it('a failed rename says "Not renamed" in the sheet, with Ask an admin (254)', async () => {
    who.role = 'admin';
    render(<FilesScreen bandId="b1" />);
    await screen.findByText('The Loft load-in.pdf');
    fireEvent.click(screen.getByRole('button', { name: 'Rename The Loft load-in.pdf' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Rider 2027.pdf' } });
    svc.renameError = 'new row violates row-level security policy';
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    const sheet = screen.getByRole('dialog', { name: 'Rename file' });
    const alert = await within(sheet).findByRole('alert');
    expect(alert.textContent).toContain('Not renamed.');
    expect(alert.textContent).not.toMatch(/row-level/);
    expect(screen.queryByText(/The new name wasn’t saved/)).toBeNull();
    // Not theirs to rename any more (219)? Only a refusal shows the saved name, read-only.
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Rider 2027.pdf');
    svc.renameError = null;
    // Hub review of 316: a permission refusal offers Ask an admin; retrying it never helps.
    expect(within(alert).getByRole('button', { name: 'Ask an admin' })).toBeTruthy();
    expect(within(alert).queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('a rename that changed no row (no longer an admin, 219): the saved name, read-only, no Save', async () => {
    who.role = 'admin';
    render(<FilesScreen bandId="b1" />);
    await screen.findByText('The Loft load-in.pdf');
    fireEvent.click(screen.getByRole('button', { name: 'Rename The Loft load-in.pdf' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Rider 2027.pdf' } });
    svc.renameError = 'not allowed';
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    const sheet = screen.getByRole('dialog', { name: 'Rename file' });
    expect((await within(sheet).findByRole('alert')).textContent).toContain('You can’t change this anymore');
    const name = screen.getByLabelText('Name') as HTMLInputElement;
    expect(name.value).toBe('The Loft load-in.pdf');
    expect(name.readOnly).toBe(true);
    expect(within(sheet).queryByRole('button', { name: 'Save' })).toBeNull();
    svc.renameError = null;
  });

  it('the rename sheet asks before losing a typed name; untouched it closes at once', async () => {
    who.role = 'admin';
    render(<FilesScreen bandId="b1" />);
    await screen.findByText('The Loft load-in.pdf');
    fireEvent.click(screen.getByRole('button', { name: 'Rename The Loft load-in.pdf' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Rename file' })).getAllByRole('button', { name: 'Close' })[0]);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Rename file' })).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Rename The Loft load-in.pdf' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Rider 2027.pdf' } });
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Rename file' })).getAllByRole('button', { name: 'Close' })[0]);
    const q = await screen.findByRole('dialog', { name: 'Save your changes?' });
    fireEvent.click(within(q).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Rename file' })).toBeNull());
    expect(svc.renamed).toEqual([]);
  });
});

describe('"2 new band files" opens on the new files, lit (owner, Dec 22)', () => {
  const lit = () => [...document.querySelectorAll('[data-spotlight]')].map((el) => el.textContent);
  afterEach(() => clearSpot());
  it('only the new ones are lit, and focus is on the first to open', async () => {
    svc.files = [{ ...LOAD_IN, id: 'f3', name: 'Stage plot.pdf' }, { ...LOAD_IN, id: 'f2', name: 'W-9.pdf' }, LOAD_IN];
    render(<FilesScreen bandId="b1" />);
    act(() => askSpot({ kind: 'files', parts: ['f2', 'f3'] }));
    await waitFor(() => expect(lit()).toHaveLength(2));
    expect(lit().join()).not.toContain('The Loft');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Open Stage plot.pdf' }));
  });
  it('open from before they were added: the list is read again, the new one is there and lit', async () => {
    const said: string[] = [];
    const off = onSpotGone((line) => said.push(line));
    render(<FilesScreen bandId="b1" />);
    await screen.findByText('The Loft load-in.pdf');
    svc.files = [{ ...LOAD_IN, id: 'f2', name: 'W-9.pdf' }, LOAD_IN];
    act(() => askSpot({ kind: 'files', parts: ['f2'] }));
    await screen.findByText('W-9.pdf');
    await waitFor(() => expect(lit().join()).toContain('W-9.pdf'));
    await new Promise((r) => setTimeout(r, 3000));
    expect(said).toEqual([]);
    off();
  }, 10_000);
  it('deleted since: one line says so; from a saved copy it is never claimed', async () => {
    const said: string[] = [];
    const off = onSpotGone((line) => said.push(line));
    svc.cachedError = 'offline';
    const page = render(<FilesScreen bandId="b1" />);
    await screen.findByText('The Loft load-in.pdf');
    act(() => askSpot({ kind: 'files', parts: ['gone'] }));
    await new Promise((r) => setTimeout(r, 3000));
    expect(said).toEqual([]);
    page.unmount();
    svc.cachedError = null;
    render(<FilesScreen bandId="b1" />);
    await waitFor(() => expect(said).toEqual(['This file is no longer there.']), { timeout: 4000 });
    off();
  }, 10_000);
});
