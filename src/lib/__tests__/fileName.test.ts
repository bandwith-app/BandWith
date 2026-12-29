// Ninth walk F7: a contract for "Café São João" was saved as "Caf_So_Joo". Every file we name keeps its letters.
import { describe, expect, it, vi } from 'vitest';
import { readable } from '@/lib/fileName';
import { contractFileName, type Contract } from '@/lib/services/contracts';
import { statementFileName } from '@/lib/services/statementPdf';
import { invoiceFileName } from '@/lib/services/invoicePdf';
import { exportFileName } from '@/lib/moneyExports';
import { shareCardFileName } from '@/lib/shareCardRender';
import { safeName } from '@/lib/services/songFiles';
import { downloadBlobOnWeb } from '@/lib/nativeFiles';

const name = 'Café São Łódź Ørsted Straße';
const plain = /Cafe.Sao.Lodz.Orsted.Strasse/i;

describe('file names keep readable letters', () => {
  it('é, ã, ł, ø, ß and the capitals', () => expect(readable('Éé ã ŁłŹź Øø ß Æ œ Đ')).toBe('Ee a LlZz Oo ss AE oe D'));
  it('other scripts stay as they are', () => expect(readable('がぎ Ünd')).toBe('がぎ Und'));
  it('contract', () => expect(contractFileName({ title: name, type: 'contract' } as Contract)).toMatch(plain));
  it('statement', () => expect(statementFileName(name, '2026-01-01', '2026-12-31')).toMatch(plain));
  it('invoice', () => expect(invoiceFileName('invoice', null, name, 'en')).toMatch(plain));
  it('money export', () => expect(exportFileName(name, 'income', 2026)).toMatch(plain));
  it('share card', () => expect(shareCardFileName(name, 'feed')).toMatch(plain));
  it('a stored file', () => expect(safeName(`${name}.mp3`)).toMatch(plain));
  it('any download', () => {
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    let saved = '';
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { saved = this.download; });
    downloadBlobOnWeb(new Blob(['x']), `${name}.csv`);
    click.mockRestore();
    expect(saved).toMatch(plain);
  });
});

// The pages and builders that name a file from inside (their own page, or a big PDF).
const SOURCES = import.meta.glob(['/src/rider.ts', '/src/contract.ts', '/src/lib/services/quotePdf.ts', '/src/lib/services/setlistPdf.ts'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
describe('the rider and contract pages, the quote and setlist PDFs', () => {
  it.each(Object.keys(SOURCES).sort())('%s names its files with readable()', (f) => expect(SOURCES[f]).toMatch(/readable\(/));
});
