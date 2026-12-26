/** The pages in the song's editor, before they are saved. */
import type { FileSlot } from '@/lib/songDraft';
import { newPageId, ownPages, startsOn, type Page, type PageFile, type SongPaper, type Start } from './paper';
import type { PickedFile } from './pick';

/** A page whose `file` starts with "+" is of a file picked and not sent yet (`adds`). */
export interface PagesDraft {
  /** The first file they were made on; null: one just picked, not sent yet. */
  chart: string | null;
  /** null: as the first file has them. */
  pages: Page[] | null;
  starts: Start[];
  files: PageFile[];
  adds: Record<string, File>;
  /** The row's time as it was read (null: there was none). */
  seen: string | null;
}

export const isAdded = (file: string | undefined): file is string => !!file && file.startsWith('+');
/** The picked files a page still shows. */
export const toSend = (d: PagesDraft): string[] => [...new Set((d.pages ?? []).flatMap((p) => (isAdded(p.file) && d.adds[p.file] ? [p.file] : [])))];

/** The draft's pages, if they are of the first file the draft has now: another one was picked or typed, and they are gone. */
export function pagesOf(d: { score: FileSlot; pages?: PagesDraft | null }): PagesDraft | null {
  if (!d.pages || d.score.link.trim()) return null;
  if (d.score.file) return d.pages.chart === null ? d.pages : null;
  return d.score.ref && d.pages.chart === d.score.ref ? d.pages : null;
}

/** What of them the device can keep: files picked can't be. null: nothing. */
export const pagesToKeep = (d: { score: FileSlot; pages?: PagesDraft | null }): PagesDraft | null => {
  const p = pagesOf(d);
  return p && p.chart !== null && !toSend(p).length ? { ...p, adds: {} } : null;
};

/** From what the song has now: its row, or its first file as it is. */
export const draftOfPaper = (score: FileSlot, paper: SongPaper | null, pages: Page[], songId: string): PagesDraft => ({
  chart: score.file ? null : score.ref,
  pages,
  starts: score.file ? [] : (paper?.starts ?? []),
  files: score.file ? [] : (paper?.files ?? []),
  adds: {},
  // The pages of another song on the same file are shown, never written over.
  seen: !score.file && paper?.songId === songId ? paper.updatedAt : null,
});

/** Files just picked, after the pages there are. */
export function withPicked(d: PagesDraft, picked: readonly PickedFile[]): PagesDraft {
  const adds = { ...d.adds };
  const pages = [...(d.pages ?? [])];
  for (const { file, count, w, h } of picked) {
    const key = `+${newPageId()}`;
    adds[key] = file;
    for (let n = 1; n <= count; n++) pages.push({ id: newPageId(), file: key, n, w, h });
  }
  return { ...d, adds, pages };
}

/** The pages of the file just picked as the first one, with those picked after it. null: it alone, as it is. */
export function firstPicked(picked: readonly PickedFile[]): PagesDraft | null {
  const [first, ...rest] = picked;
  if (!rest.length) return null;
  return withPicked({ chart: null, pages: ownPages(first.count, first.w, first.h), starts: [], files: [], adds: {}, seen: null }, rest);
}

/** Without the pages of these files, which are no longer there. `were`: their numbers. */
export function withoutFiles(d: PagesDraft, gone: readonly string[]): { pages: PagesDraft; were: number[] } {
  const lost = (p: Page) => !!p.file && gone.includes(p.file);
  const all = d.pages ?? [];
  const were = all.flatMap((p, i) => (lost(p) ? [i + 1] : []));
  return { were, pages: { ...(were.length ? withPages(d, all.filter((p) => !lost(p))) : d), files: d.files.filter((f) => !gone.includes(f.path)) } };
}

/** These pages instead: a start on one that went goes too. */
export const withPages = (d: PagesDraft, pages: Page[]): PagesDraft => ({ ...d, pages, starts: startsOn(pages, d.starts) });
