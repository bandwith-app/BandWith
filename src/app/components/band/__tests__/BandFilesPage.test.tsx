/**
 * Audit 12-15 D-20: the band had no place for its files (the venue's load-in
 * PDF, a stage plot, the W-9). "Band files": every member opens them; admins
 * add, rename and delete; offline the last list stays readable and opening
 * says it needs internet. Made-up New York area files.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, cleanup } from '@testing-library/react';

const svc = vi.hoisted(() => ({
  files: [] as any[],
  cachedError: null as string | null,
  uploaded: [] as string[],
  deleted: [] as string[],
  renamed: [] as string[],
  opened: [] as string[],
  swept: [] as string[],
}));
vi.mock('@/lib/services/bandFiles', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/bandFiles')>()),
  listBandFiles: async () => ({ files: svc.files, cached: !!svc.cachedError, error: svc.cachedError }),
  uploadBandFile: async (_b: string, f: File) => (
    svc.uploaded.push(f.name),
    { file: { id: 'new', band_id: 'b1', name: f.name, mime: 'application/pdf', size: f.size, ref: 'sb://band-files/b1/x', uploaded_by: 'u1', created_at: '2026-12-15T15:00:00Z' }, error: null }
  ),
  deleteBandFile: async (f: { id: string }) => (svc.deleted.push(f.id), { error: null }),
  renameBandFile: async (id: string, name: string) => (svc.renamed.push(`${id}:${name}`), { error: null }),
  sweepBandFileOrphans: async (b: string) => (svc.swept.push(b), { removed: 0, error: null }),
}));
vi.mock('@/lib/services/songFiles', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/songFiles')>()),
  openSongResource: async (ref: string) => (svc.opened.push(ref), true),
}));
const who = vi.hoisted(() => ({ role: 'member' }));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/lib/BandContext', () => ({
  useOptionalBand: () => ({ selectedBand: { id: 'b1', name: 'Velvet Static', user_role: who.role }, bands: [{ id: 'b1', name: 'Velvet Static', user_role: who.role }] }),
}));

import { FilesScreen } from '../BandFilesPage';
import { reportNetworkStatus } from '@/lib/offline/networkState';

const LOAD_IN = { id: 'f1', band_id: 'b1', name: 'The Loft load-in.pdf', mime: 'application/pdf', size: 245_000, ref: 'sb://band-files/b1/f1-load-in.pdf', uploaded_by: 'a1', created_at: '2026-12-10T15:00:00Z' };

beforeEach(() => {
  Object.assign(svc, { files: [LOAD_IN], cachedError: null, uploaded: [], deleted: [], renamed: [], opened: [], swept: [] });
  who.role = 'member';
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

  // Codex re-review 3 (12-17, H6): an admin's visit sweeps rollbacks that
  // failed; a member's never does.
  it('an admin opening the files sweeps the band\'s orphaned uploads; a member does not', async () => {
    render(<FilesScreen bandId="b1" />);
    await screen.findByRole('button', { name: 'Open The Loft load-in.pdf' });
    expect(svc.swept).toEqual([]);
    cleanup();
    who.role = 'admin';
    render(<FilesScreen bandId="b1" />);
    await waitFor(() => expect(svc.swept).toEqual(['b1']));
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
});
