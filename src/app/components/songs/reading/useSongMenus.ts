import React from 'react';

/** How many times this person opened the menus themselves, and the songs they were shown on (this device). */
export const MENUS_KEY = 'bw-song-menus';
/** Opened by hand this many times: they know the way, the menus aren't shown by themselves any more. */
export const KNOWS_AFTER = 2;
/** Shown by themselves on this many songs at most. */
export const SHOWN_ON = 8;
export const SHOWN_MS = 2200;
export const TIP_MS = 3000;

interface Seen {
  opened: number;
  songs: string[];
}
const read = (): Seen => {
  try {
    const x = JSON.parse(localStorage.getItem(MENUS_KEY) ?? '');
    return { opened: Number(x.opened) || 0, songs: Array.isArray(x.songs) ? x.songs : [] };
  } catch {
    return { opened: 0, songs: [] };
  }
};
const write = (s: Seen) => {
  try {
    localStorage.setItem(MENUS_KEY, JSON.stringify(s));
  } catch {
    /* shown again next time */
  }
};

/** Opened by a keyboard or a screen reader: no finger or mouse made this click. */
export const byAssist = (e: { detail: number }) => e.detail === 0;

/**
 * The song page's two menus. They lie over the music and stay away until a tap on the page;
 * another tap, or scrolling, puts them away; scrolling never brings them back. Whoever moves
 * by keyboard or with a screen reader keeps them. `over` false (two columns, Laptop pose, a
 * song with nothing in it yet): the menus are simply there.
 */
export function useSongMenus(songId: string, over: boolean, /** A sheet is open: what moves under it doesn't count. */ quiet: boolean) {
  const [open, setOpen] = React.useState(false);
  const [tip, setTip] = React.useState(false);
  const [assist, setAssist] = React.useState(false);
  const assisted = React.useRef(false);
  assisted.current = assist;
  const timer = React.useRef<number | null>(null);
  /** Not the reader's scrolling: the size, the view or the key just changed and moved the page. */
  const still = React.useRef(0);
  const from = React.useRef<{ y: number; at: number } | null>(null);
  const stop = () => {
    if (timer.current != null) window.clearTimeout(timer.current);
    timer.current = null;
  };

  // Shown by themselves for a moment, until they have been opened by hand twice.
  React.useEffect(() => {
    if (!over) return;
    const seen = read();
    if (seen.opened >= KNOWS_AFTER || seen.songs.includes(songId) || seen.songs.length >= SHOWN_ON) return;
    setOpen(true);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      write({ ...read(), songs: [...read().songs, songId] });
      setOpen(false);
      setTip(true);
    }, SHOWN_MS);
    return () => {
      stop();
      setOpen(false);
    };
  }, [songId, over]);

  React.useEffect(() => {
    if (!tip) return;
    const id = window.setTimeout(() => setTip(false), TIP_MS);
    return () => window.clearTimeout(id);
  }, [tip]);

  // Tab: somebody is on the keyboard. A finger or the mouse on the page again: they are not.
  React.useEffect(() => {
    if (!over) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      stop();
      setTip(false);
      setAssist(true);
    };
    const pointer = () => {
      if (!assisted.current) return;
      // They stay as they are: the tap itself decides.
      setOpen(true);
      setAssist(false);
    };
    window.addEventListener('keydown', key, true);
    window.addEventListener('pointerdown', pointer, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('pointerdown', pointer, true);
    };
  }, [over]);

  const shown = !over || open || assist;
  const show = (how?: { assist?: boolean }) => {
    stop();
    setTip(false);
    if (how?.assist) setAssist(true);
    if (shown) return;
    const seen = read();
    if (seen.opened < KNOWS_AFTER) write({ ...seen, opened: seen.opened + 1 });
    setOpen(true);
  };
  const hide = () => {
    stop();
    setAssist(false);
    setOpen(false);
  };

  return {
    /** On screen now. */
    shown,
    tip: tip && over && !shown,
    show,
    hide,
    toggle: () => (shown ? hide() : show()),
    /** A finger on a menu shown by itself: it stays. */
    touched: () => {
      if (assist) setOpen(true);
      stop();
    },
    /** Call before a change that moves the page by itself. */
    settle: () => {
      still.current = performance.now() + 300;
    },
    onScroll: (y: number) => {
      const now = performance.now();
      if (!from.current || now - from.current.at > 200) from.current = { y, at: now };
      from.current.at = now;
      if (!over || !open || quiet || now < still.current) {
        from.current.y = y;
        return;
      }
      if (Math.abs(y - from.current.y) > 3) hide();
    },
  };
}
export type SongMenusState = ReturnType<typeof useSongMenus>;
