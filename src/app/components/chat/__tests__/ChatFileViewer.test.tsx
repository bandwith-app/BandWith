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

// pdf.js (the pages of a PDF on Android and in phone browsers): a fake
// document, and a count of how often its code was loaded at all.
const pdfjs = vi.hoisted(() => {
  const state = { imports: 0, fail: false, destroy: vi.fn(async () => {}) };
  const page = {
    getViewport: ({ scale }: { scale: number }) => ({ width: 300 * scale, height: 200 * scale }),
    render: () => ({ promise: Promise.resolve(), cancel: () => {} }),
    cleanup: () => {},
  };
  const getDocument = vi.fn((_params: Record<string, unknown>) => ({
    promise: state.fail ? Promise.reject(new Error('InvalidPDFException')) : Promise.resolve({ numPages: 2, getPage: async () => page }),
    destroy: state.destroy,
  }));
  return { state, getDocument };
});
vi.mock('pdfjs-dist/legacy/build/pdf.mjs', () => {
  pdfjs.state.imports += 1;
  return { getDocument: pdfjs.getDocument, GlobalWorkerOptions: {} };
});
vi.mock('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url', () => ({ default: '/assets/pdf.worker.test.mjs' }));

import { ChatFileViewer, type ChatFileRef } from '../ChatFileViewer';

// jsdom's Blob has no arrayBuffer (every browser the app runs in has it).
Blob.prototype.arrayBuffer ??= function (this: Blob) {
  return new Promise<ArrayBuffer>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.readAsArrayBuffer(this);
  });
};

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
    // The shared setup's IntersectionObserver can't be constructed; this one can, and sees every page.
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(private seen: (entries: { isIntersecting: boolean }[]) => void) {}
        observe() {
          this.seen([{ isIntersecting: true }]);
        }
        disconnect() {}
      },
    );
    pdfjs.state.fail = false;
    pdfjs.state.destroy.mockClear();
    pdfjs.getDocument.mockClear();
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    Object.defineProperty(navigator, 'userAgent', { value: ua, configurable: true });
  });

  // Stays first: once a PDF has opened, the module is cached.
  it('a picture never loads pdf.js', async () => {
    platform.native = true;
    platform.name = 'android';
    render(<ChatFileViewer file={{ path: 'c1/me/p.jpg', name: 'Stage.jpg', size: 900, mime: 'image/jpeg' }} chatName="Velvet Static" onClose={() => {}} />);
    await settle();
    expect(screen.getByRole('img', { name: 'Stage.jpg' })).toBeTruthy();
    expect(pdfjs.state.imports).toBe(0);
    expect(pdfjs.getDocument).not.toHaveBeenCalled();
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
    expect(pdfjs.getDocument).not.toHaveBeenCalled();
  });

  it('a PDF in the Android app shows its pages inside the viewer, no Open button', async () => {
    platform.native = true;
    platform.name = 'android';
    const { unmount } = render(<ChatFileViewer file={pdf} chatName="Velvet Static" onClose={() => {}} />);
    expect(await screen.findByText('Page 1 of 2')).toBeTruthy();
    expect(screen.getByText('Page 2 of 2')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Open' })).toBeNull();
    expect(document.querySelector('iframe')).toBeNull();
    expect(screen.getByRole('button', { name: 'Zoom in' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Zoom out' })).toBeTruthy();
    // Sharing stays one tap away.
    expect(screen.getByRole('button', { name: 'Share' })).toBeTruthy();
    expect(pdfjs.getDocument).toHaveBeenCalledWith(expect.objectContaining({ isEvalSupported: false, data: expect.any(Uint8Array) }));
    unmount();
    expect(pdfjs.state.destroy).toHaveBeenCalled();
  });

  it('zoom in makes the pages wider, zoom out brings them back', async () => {
    platform.native = true;
    platform.name = 'android';
    render(<ChatFileViewer file={pdf} chatName="Velvet Static" onClose={() => {}} />);
    await screen.findByText('Page 1 of 2');
    const sheet = () => (document.querySelector('[data-pdf-page="1"]') as HTMLElement).style.width;
    const fit = parseFloat(sheet());
    expect(fit).toBeGreaterThan(0);
    expect((screen.getByRole('button', { name: 'Zoom out' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(parseFloat(sheet())).toBeGreaterThan(fit);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    expect(parseFloat(sheet())).toBe(fit);
  });

  it('a broken or locked PDF on Android: the file panel with Open in another app', async () => {
    platform.native = true;
    platform.name = 'android';
    pdfjs.state.fail = true;
    render(<ChatFileViewer file={pdf} chatName="Velvet Static" onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open in another app' }));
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
    expect(pdfjs.getDocument).not.toHaveBeenCalled();
  });

  it('a PDF in a browser on an Android phone: its pages, not a blank frame', async () => {
    Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/131', configurable: true });
    render(<ChatFileViewer file={pdf} chatName="Velvet Static" onClose={() => {}} />);
    expect(await screen.findByText('Page 1 of 2')).toBeTruthy();
    expect(document.querySelector('iframe')).toBeNull();
    expect(screen.getByRole('button', { name: 'Download' })).toBeTruthy();
  });

  it('a PDF a phone browser can’t read: the file panel with Download', async () => {
    Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', configurable: true });
    pdfjs.state.fail = true;
    render(<ChatFileViewer file={pdf} chatName="Velvet Static" onClose={() => {}} />);
    expect(await screen.findByText('Download it to open it.')).toBeTruthy();
    const buttons = screen.getAllByRole('button', { name: 'Download' });
    fireEvent.click(buttons[buttons.length - 1]);
    await waitFor(() => expect(files.download).toHaveBeenCalledTimes(1));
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
