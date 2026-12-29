/**
 * Partner feedback 12-02 (#2): the sent contract's "PDF" button did nothing
 * visible on Android. It wrote the file to Documents and showed a line of
 * text for 3 s, while "Resend" opened the share sheet. The PDF buttons now
 * open the file in a viewer (Android ACTION_VIEW, iOS Quick Look) through
 * the app-local BwFileOpener plugin, and fall back to the share sheet.
 *
 * Why it escaped: every test mocked nativeFiles away and no test ran the
 * native branch, so "saved silently" looked the same as "opened".
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => ({
  native: true,
  platform: 'android' as 'android' | 'ios' | 'web',
  writeFile: vi.fn(async (o: { path: string; directory: string }) => ({ uri: `file:///cache/${o.path}` })),
  share: vi.fn(async (_o: unknown) => {}),
  open: vi.fn(async (_o: unknown) => {}),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => calls.native, getPlatform: () => calls.platform },
  registerPlugin: (name: string) => (name === 'BwFileOpener' ? { open: calls.open } : {}),
}));
vi.mock('@capacitor/filesystem', () => ({
  Filesystem: { writeFile: calls.writeFile },
  Directory: { Cache: 'CACHE', Documents: 'DOCUMENTS' },
}));
vi.mock('@capacitor/share', () => ({ Share: { share: calls.share } }));

import { openFile } from '@/lib/nativeFiles';

const pdf = () => new Blob(['%PDF-1.4'], { type: 'application/pdf' });

describe('openFile (the PDF / Download buttons)', () => {
  beforeEach(() => {
    calls.native = true;
    calls.platform = 'android';
    calls.writeFile.mockClear();
    calls.share.mockClear();
    calls.open.mockReset();
    calls.open.mockResolvedValue(undefined);
  });

  it.each(['android', 'ios'] as const)('%s: writes the PDF to the cache and opens it in a viewer', async (platform) => {
    calls.platform = platform;
    const result = await openFile(pdf(), 'Contract_Test.pdf');
    expect(result).toBe('opened');
    expect(calls.writeFile).toHaveBeenCalledWith(expect.objectContaining({ path: 'Contract_Test.pdf', directory: 'CACHE' }));
    expect(calls.open).toHaveBeenCalledWith({ path: 'file:///cache/Contract_Test.pdf', mimeType: 'application/pdf' });
    // Never only a silent copy in Documents (what Android users saw as "nothing happens").
    expect(calls.writeFile).not.toHaveBeenCalledWith(expect.objectContaining({ directory: 'DOCUMENTS' }));
  });

  it('falls back to the share sheet when no app can view it (or the app predates the opener)', async () => {
    calls.open.mockRejectedValue(Object.assign(new Error('No app can open this file'), { code: 'NO_APP' }));
    const result = await openFile(pdf(), 'Quote.pdf');
    expect(result).toBe('shared');
    expect(calls.share).toHaveBeenCalledWith(expect.objectContaining({ files: ['file:///cache/Quote.pdf'] }));
  });

  it('web: downloads the file', async () => {
    calls.native = false;
    calls.platform = 'web';
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const createUrl = vi.fn(() => 'blob:x');
    Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: vi.fn() });
    expect(await openFile(pdf(), 'Rider.pdf')).toBe('downloaded');
    expect(click).toHaveBeenCalled();
    expect(calls.open).not.toHaveBeenCalled();
    click.mockRestore();
  });
});

describe('the native opener ships in both apps', async () => {
  const NODE_FS = 'node:fs';
  const { readFileSync } = (await import(/* @vite-ignore */ NODE_FS)) as { readFileSync: (path: string, enc: 'utf8') => string };
  const { process } = globalThis as unknown as { process: { cwd(): string } };
  const read = (path: string) => readFileSync(`${process.cwd()}/${path}`, 'utf8');

  it('Android registers BwFileOpener and views the file through the FileProvider', () => {
    expect(read('android/app/src/main/java/com/bandwith/app/MainActivity.java')).toContain('registerPlugin(FileOpenerPlugin.class)');
    const plugin = read('android/app/src/main/java/com/bandwith/app/FileOpenerPlugin.java');
    expect(plugin).toContain('@CapacitorPlugin(name = "BwFileOpener")');
    expect(plugin).toContain('Intent.ACTION_VIEW');
    expect(plugin).toContain('FLAG_GRANT_READ_URI_PERMISSION');
  });

  it('iOS registers BwFileOpener (Quick Look)', () => {
    const swift = read('ios/App/App/BandWithBridgeViewController.swift');
    expect(swift).toContain('registerPluginInstance(FileOpenerPlugin())');
    expect(swift).toContain('public let jsName = "BwFileOpener"');
    expect(swift).toContain('QLPreviewController');
  });

  it('every PDF / download button goes through openFile or shareFile, never the old silent save', () => {
    for (const f of ['src/app/views/ContractsView.tsx', 'src/app/components/quotes/QuoteShareModal.tsx']) {
      const src = read(f);
      expect(src, f).not.toMatch(/\bsaveFile\(/);
      expect(src, f).toMatch(/\bopenFile\(/);
    }
  });
});

describe('the name a shared file carries', () => {
  it('keeps accents, other scripts and emoji; only what a file system refuses goes', async () => {
    const { safeFileName } = await import('@/lib/nativeFiles');
    expect(safeFileName('Prova città 🎸.m4a')).toBe('Prova città 🎸.m4a');
    expect(safeFileName('Łódź Straße ñ.pdf')).toBe('Łódź Straße ñ.pdf');
    expect(safeFileName('AC/DC: "Live"?.pdf')).toBe('AC_DC_ _Live_.pdf');
    expect(safeFileName('..')).toBe('document');
  });
});
