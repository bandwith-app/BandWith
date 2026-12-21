import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { runBack, useSystemBack } from '@/lib/backStack';

const store = vi.hoisted(() => ({
  url: vi.fn(async (_path: string): Promise<string | null> => 'https://files.test/signed'),
  blob: vi.fn(async (_url: string, _mime?: string | null): Promise<Blob | null> => new Blob(['hello'], { type: 'text/plain' })),
}));
vi.mock('@/lib/services/chatFileStorage', () => ({
  chatFileUrl: store.url,
  chatFileBlob: store.blob,
}));
const files = vi.hoisted(() => ({
  download: vi.fn(),
  open: vi.fn(async () => 'opened'),
  share: vi.fn(async () => 'shared'),
}));
vi.mock('@/lib/nativeFiles', () => ({
  downloadBlobOnWeb: files.download,
  openFile: files.open,
  shareFile: files.share,
}));
const platform = vi.hoisted(() => ({ native: false, name: 'web' }));
vi.mock('@capacitor/core', async (orig) => ({
  ...(await orig<typeof import('@capacitor/core')>()),
  Capacitor: { isNativePlatform: () => platform.native, getPlatform: () => platform.name },
}));

import { ChatFileViewer, type ChatFileRef } from '../ChatFileViewer';

const pdf: ChatFileRef = { path: 'c1/me/a.pdf', name: 'Rider.pdf', size: 1200, mime: 'application/pdf' };
const pptx: ChatFileRef = { path: 'c1/me/b.pptx', name: 'Stage plan.pptx', size: 2 * 1024 * 1024, mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };

/** The chat beneath the file: it has its own Back (it closes the chat). */
const Chat: React.FC<{ onBack: () => void; children: React.ReactNode }> = ({ onBack, children }) => {
  useSystemBack(true, () => {
    onBack();
    return true;
  });
  return <>{children}</>;
};

const settle = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

/** Feedback 12-20, case 224: a chat file opens inside the app; Close comes back to the chat. */
describe('ChatFileViewer', () => {
  const ua = navigator.userAgent;
  beforeEach(() => {
    platform.native = false;
    platform.name = 'web';
    store.url.mockClear().mockResolvedValue('https://files.test/signed');
    store.blob.mockClear().mockResolvedValue(new Blob(['hello'], { type: 'text/plain' }));
    files.download.mockClear();
    files.open.mockClear();
  });
  afterEach(() => {
    cleanup();
    Object.defineProperty(navigator, 'userAgent', { value: ua, configurable: true });
  });

  it('Back or Escape closes the file, never the chat beneath; a second Back is the chat’s', async () => {
    const closeChat = vi.fn();
    const onClose = vi.fn();
    // The chat is there first; the file opens over it.
    const { rerender } = render(<Chat onBack={closeChat}>{null}</Chat>);
    rerender(<Chat onBack={closeChat}><ChatFileViewer file={pdf} chatName="Velvet Static" onClose={onClose} /></Chat>);
    await settle();
    expect(screen.getByRole('dialog', { name: 'Rider.pdf' })).toBeTruthy();
    expect(screen.getByText(/From Velvet Static/)).toBeTruthy();
    act(() => { runBack('key'); });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(closeChat).not.toHaveBeenCalled();
    // Still fading out: the next Back goes to the chat.
    act(() => { runBack('native'); });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(closeChat).toHaveBeenCalledTimes(1);
  });

  it('a PDF shows inside the app on a computer', async () => {
    render(<ChatFileViewer file={pdf} chatName="Velvet Static" onClose={() => {}} />);
    await settle();
    const frame = document.querySelector('iframe');
    expect(frame?.getAttribute('src')).toBe('https://files.test/signed');
  });

  it('a PDF on Android (no PDF in a frame there) opens in the phone’s viewer', async () => {
    platform.native = true;
    platform.name = 'android';
    render(<ChatFileViewer file={pdf} chatName="Velvet Static" onClose={() => {}} />);
    await settle();
    expect(document.querySelector('iframe')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    await waitFor(() => expect(files.open).toHaveBeenCalledTimes(1));
  });

  it('a PDF on iPhone or iPad (only its first page in a frame) opens in Quick Look', async () => {
    platform.native = true;
    platform.name = 'ios';
    render(<ChatFileViewer file={pdf} chatName="Velvet Static" onClose={() => {}} />);
    await settle();
    expect(document.querySelector('iframe')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    await waitFor(() => expect(files.open).toHaveBeenCalledTimes(1));
  });

  it('a PDF in a browser on an Android phone: Download, not a blank frame', async () => {
    Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/131', configurable: true });
    render(<ChatFileViewer file={pdf} chatName="Velvet Static" onClose={() => {}} />);
    await settle();
    expect(document.querySelector('iframe')).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Download' }).length).toBeGreaterThan(0);
  });

  it('a PowerPoint file on a computer: a clear Download', async () => {
    render(<ChatFileViewer file={pptx} chatName="Velvet Static" onClose={() => {}} />);
    await settle();
    expect(screen.getByText('Download it to open it.')).toBeTruthy();
    const buttons = screen.getAllByRole('button', { name: 'Download' });
    fireEvent.click(buttons[buttons.length - 1]);
    await waitFor(() => expect(files.download).toHaveBeenCalledWith(expect.any(Blob), 'Stage plan.pptx'));
  });

  it('a picture this device can’t show is offered for download, not left broken', async () => {
    render(<ChatFileViewer file={{ path: 'c1/me/c.heic', name: 'Stage.heic', size: 900, mime: 'image/heic' }} chatName="Velvet Static" onClose={() => {}} />);
    await settle();
    fireEvent.error(screen.getByRole('img', { name: 'Stage.heic' }));
    expect(screen.queryByRole('img', { name: 'Stage.heic' })).toBeNull();
    expect(screen.getByText('Download it to open it.')).toBeTruthy();
  });

  it('a file that can’t be loaded says so with Try again, never the raw error', async () => {
    store.url.mockResolvedValueOnce(null);
    render(<ChatFileViewer file={pptx} chatName="Velvet Static" onClose={() => {}} />);
    await settle();
    expect(screen.getByRole('alert').textContent).toContain('Couldn’t open the file');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await settle();
    expect(store.url).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a download that fails says so in fixed words', async () => {
    store.blob.mockResolvedValueOnce(null);
    render(<ChatFileViewer file={pptx} chatName="Velvet Static" onClose={() => {}} />);
    await settle();
    const buttons = screen.getAllByRole('button', { name: 'Download' });
    fireEvent.click(buttons[buttons.length - 1]);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Couldn’t open the file'));
    expect(files.download).not.toHaveBeenCalled();
    // Try again next to it does the same thing again.
    fireEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(files.download).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
