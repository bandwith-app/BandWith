import React from 'react';

/** How many times this person opened the menus themselves (this device). */
export const MENUS_KEY = 'bw-song-menus';
/** Opened by hand this many times: they know the way, the button that opens them no longer says it in words. */
export const KNOWS_AFTER = 2;
/** While the song plays they stay this long after the last touch. */
export const PLAYING_MS = 4000;

const read = (): number => {
  try {
    return Number(JSON.parse(localStorage.getItem(MENUS_KEY) ?? '').opened) || 0;
  } catch {
    return 0;
  }
};
const write = (opened: number) => {
  try {
    localStorage.setItem(MENUS_KEY, JSON.stringify({ opened }));
  } catch {
    /* said in words again next time */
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
export function useSongMenus(over: boolean, /** A sheet is open: what moves under it doesn't count. */ quiet: boolean, /** The song plays: they go by themselves, and the page scrolls by itself. */ playing = false, /** As the page before left them (the setlist's next song). */ from0: { open?: boolean; assist?: boolean } = {}) {
  const [open, setOpen] = React.useState(!!from0.open);
  const [opened, setOpened] = React.useState(read);
  const [assist, setAssist] = React.useState(!!from0.assist);
  const assisted = React.useRef(false);
  assisted.current = assist;
  /** Not the reader's scrolling: the size, the view or the key just changed and moved the page. */
  const still = React.useRef(0);
  const from = React.useRef<{ y: number; at: number } | null>(null);
  // Tab: somebody is on the keyboard. A finger or the mouse on the page again: they are not.
  React.useEffect(() => {
    if (!over) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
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

  const [touches, setTouches] = React.useState(0);
  React.useEffect(() => {
    if (!playing || !over || !open || assist || quiet) return;
    const id = window.setTimeout(() => setOpen(false), PLAYING_MS);
    return () => window.clearTimeout(id);
  }, [playing, over, open, assist, quiet, touches]);

  const shown = !over || open || assist;
  const show = (how?: { assist?: boolean }) => {
    if (how?.assist) setAssist(true);
    if (shown) return;
    const n = read() + 1;
    if (n <= KNOWS_AFTER) {
      write(n);
      setOpened(n);
    }
    setOpen(true);
  };
  const hide = () => {
    setAssist(false);
    setOpen(false);
  };

  return {
    /** On screen now. */
    shown,
    /** The first times: the way in is said in words. */
    words: opened < KNOWS_AFTER,
    /** Kept for a keyboard or a screen reader. */
    assist,
    show,
    /** Back by themselves (the song stopped): not one of the times they were called by hand. */
    bring: () => {
      setOpen(true);
    },
    hide,
    toggle: () => (shown ? hide() : show()),
    /** A finger on a menu: it stays a while longer. */
    touched: () => {
      if (assist) setOpen(true);
        setTouches((n) => n + 1);
    },
    /** Call before a change that moves the page by itself. */
    settle: (ms = 300) => {
      still.current = performance.now() + ms;
    },
    onScroll: (y: number) => {
      const now = performance.now();
      if (!from.current || now - from.current.at > 200) from.current = { y, at: now };
      from.current.at = now;
      if (!over || !open || quiet || playing || now < still.current) {
        from.current.y = y;
        return;
      }
      if (Math.abs(y - from.current.y) > 3) hide();
    },
  };
}
export type SongMenusState = ReturnType<typeof useSongMenus>;
