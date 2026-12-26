import React from 'react';
import { openPages, type PageSource } from '@/lib/pages/draw';
import { pageFile, pageRef } from '@/lib/pages/store';

/** Why a file can't be drawn. */
export type FileTrouble = 'missing' | 'password' | 'unreadable';
export const troubleOf = (e: unknown): FileTrouble => {
  const m = e instanceof Error ? e.message : '';
  return m === 'password' || m === 'missing' ? m : 'unreadable';
};

/** The files of a song's pages, each opened when a page of it is first asked for and kept open while this is on screen. `''`: the song's first file. */
export interface PageFiles {
  open: (file: string | undefined) => Promise<PageSource>;
}

/**
 * `first`: the song's first file, stored (its reference) or just picked. `picked`: files picked and not sent yet, by
 * their name in the draft. Another first file is another set: nothing of the one before is shown.
 */
export function usePageFiles(userId: string | null | undefined, songId: string | null | undefined, first: string | File | null, picked?: Record<string, File>): PageFiles {
  const at = React.useRef(picked);
  at.current = picked;
  const [files, set] = React.useState<PageFiles | null>(null);
  const never = React.useRef<PageFiles>({ open: () => new Promise(() => {}) }).current;
  React.useEffect(() => {
    const opened = new Map<string, Promise<PageSource>>();
    let gone = false;
    const read = async (file: string): Promise<PageSource> => {
      const blob = file ? (at.current?.[file] ?? (await pageFile(userId, pageRef(file)))) : first instanceof File ? first : first ? await pageFile(userId, first, songId) : null;
      if (!blob) throw new Error('missing');
      const source = await openPages(blob);
      // Closed meanwhile: its memory goes at once.
      if (gone) source.close();
      return source;
    };
    set({
      open: (file = '') => {
        const had = opened.get(file);
        if (had) return had;
        const p = read(file);
        opened.set(file, p);
        // One failure is not kept: the next look tries again.
        p.catch(() => opened.delete(file));
        return p;
      },
    });
    return () => {
      gone = true;
      for (const p of opened.values()) void p.then((s) => s.close(), () => undefined);
    };
  }, [userId, songId, first]);
  return files ?? never;
}
