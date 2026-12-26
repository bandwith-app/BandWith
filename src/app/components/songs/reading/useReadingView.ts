import React from 'react';
import { useOptionalAuth } from '@/lib/AuthContext';
import { useSongBand } from '@/lib/songBand';
import { hasInlineChords, type SongContent, type SongView } from '@/lib/songFormat';
import { chose, NONE, readHabit } from '@/lib/songPage/habit';
import { CHORDS_KEY, HABIT_KEY, OPENS_KEY, SONG_PREFS, songPrefsChanged } from '@/lib/songPage/prefs';
import { isSongTab, nearestTab, ROLE_VIEW, roleOf, songTabOf, songTabs, type Role, type SongTab } from '@/lib/songPage/opening';
import { keepSongViews, storedSongView, useSongViewPreference } from '@/app/components/ui/SongViews';

/** "Songs now open on Chart · Undo" stays this long. */
export const LEARNED_MS = 9000;

const get = (k: string): string | null => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const put = (k: string, v: string | null) => {
  try {
    if (v == null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* kept while the page is open */
  }
};
const storedTab = (): SongTab | null => {
  const v = get(OPENS_KEY);
  return isSongTab(v) ? v : null;
};

/** Why songs open where they do, said in My setup. */
export type OpensBecause = 'part' | 'habit' | 'choice' | Role;

export interface ReadingView {
  tabs: SongTab[];
  tab: SongTab | null;
  /** What SongBody draws; null: the song has nothing to read yet. */
  view: SongView | null;
  /** The song has chords over its words: the Am button. */
  chordsHere: boolean;
  chords: boolean;
  setChords: (on: boolean) => void;
  /** A tab picked by hand: for this song while it is open; on the third song it is where songs open. */
  pick: (tab: SongTab) => void;
  /** A notification's own view: shown, never counted as a choice. */
  show: (view: SongView) => void;
  usual: SongTab;
  setUsual: (tab: SongTab) => void;
  because: OpensBecause;
  /** What this person does in this band, from their instrument. */
  role: Role;
  learned: SongTab | null;
  undoLearned: () => void;
}

/**
 * Which view the song page shows. In order: the one picked on this song while it is open, the
 * person's usual one (chosen, or learned after three songs), the one for their instrument.
 * A view the song lacks: the nearest it has. The views Live and Practice open on follow along,
 * as they do with today's page.
 */
export function useReadingView(songId: string, song: SongContent): ReadingView {
  const digital = song.digital ?? null;
  const [preferred, setPreferred] = useSongViewPreference(digital);
  const uid = useOptionalAuth()?.user?.id;
  const instrument = useSongBand()?.selectedBand?.members?.find((m) => m.user_id === uid)?.instrument ?? null;
  const role = roleOf(instrument);
  const [opens, setOpens] = React.useState(storedTab);
  const [chordsKept, setChordsKept] = React.useState(() => get(CHORDS_KEY));
  const [habit, setHabit] = React.useState(() => readHabit(get(HABIT_KEY)));
  const [here, setHere] = React.useState<{ tab?: SongTab; chords?: boolean }>({});
  const [learned, setLearned] = React.useState<{ tab: SongTab; from: SongTab; undo: () => void } | null>(null);

  // Today's page kept one pick for every song: it carries over.
  const before = storedSongView();
  const chords = here.chords ?? (chordsKept ? chordsKept === 'on' : before === 'chords' ? true : before === 'lyrics' ? false : ROLE_VIEW[role].chords);
  const myPart = !!digital && preferred === 'score';
  const usual: SongTab = myPart ? 'score' : opens ?? (before ? songTabOf(before) : ROLE_VIEW[role].tab);
  const because: OpensBecause = myPart ? 'part' : habit.learned ? 'habit' : opens || (before && songTabOf(before) !== ROLE_VIEW[role].tab) ? 'choice' : role;
  const tabs = React.useMemo(() => songTabs(song), [song]);
  const tab = nearestTab(tabs, here.tab ?? usual);
  const chordsHere = tabs.includes('lyrics') && hasInlineChords(song.lyrics);
  const view: SongView | null = tab === 'lyrics' ? (chordsHere && chords ? 'chords' : 'lyrics') : tab;

  // Chosen on another device meanwhile: the next songs open that way; this one stays as it is read.
  const tabNow = React.useRef({ tab, chords });
  tabNow.current = { tab, chords };
  React.useEffect(() => {
    const again = () => {
      const { tab: t0, chords: c0 } = tabNow.current;
      if (t0) setHere((h) => ({ tab: h.tab ?? t0, chords: h.chords ?? c0 }));
      setOpens(storedTab());
      setChordsKept(get(CHORDS_KEY));
      setHabit(readHabit(get(HABIT_KEY)));
    };
    window.addEventListener(SONG_PREFS, again);
    return () => window.removeEventListener(SONG_PREFS, again);
  }, []);

  const keepHabit = (h: typeof habit) => {
    setHabit(h);
    put(HABIT_KEY, JSON.stringify(h));
    songPrefsChanged();
  };
  const keepUsual = (next: SongTab) => {
    setOpens(next);
    put(OPENS_KEY, next);
    songPrefsChanged();
    // Live and Practice read the same choice. A score is one song's, kept there only for the digital ones.
    if (next === 'score') {
      if (digital) setPreferred('score');
    } else setPreferred(next === 'lyrics' && chords ? 'chords' : next);
  };

  React.useEffect(() => {
    if (!learned) return;
    const id = window.setTimeout(() => setLearned(null), LEARNED_MS);
    return () => window.clearTimeout(id);
  }, [learned]);

  const pick = (next: SongTab) => {
    setHere((h) => ({ ...h, tab: next }));
    // Back at once to what was usual, just after the notice: it wasn't a habit, and that song doesn't count.
    if (learned && next === learned.from) {
      learned.undo();
      setLearned(null);
      return;
    }
    // The usual view isn't on this song: what is read instead says nothing about the others.
    if (!tabs.includes(usual)) return;
    const was = habit;
    const got = chose(habit, songId, next, usual);
    keepHabit(got.habit);
    if (!got.learned) return;
    const back = keepSongViews();
    const openedOn = get(OPENS_KEY);
    const to = got.learned as SongTab;
    keepUsual(to);
    setLearned({
      tab: to,
      from: usual,
      undo: () => {
        back();
        put(OPENS_KEY, openedOn);
        setOpens(isSongTab(openedOn) ? openedOn : null);
        keepHabit(was);
      },
    });
  };

  return {
    tabs,
    tab,
    view,
    chordsHere,
    chords,
    setChords: (on) => {
      setHere((h) => ({ ...h, chords: undefined }));
      setChordsKept(on ? 'on' : 'off');
      put(CHORDS_KEY, on ? 'on' : 'off');
      songPrefsChanged();
      if (usual === 'lyrics') setPreferred(on ? 'chords' : 'lyrics');
    },
    pick,
    show: (v) => setHere((h) => ({ tab: songTabOf(v), chords: v === 'chords' ? true : h.chords })),
    usual,
    setUsual: (next) => {
      setLearned(null);
      setHere((h) => ({ ...h, tab: undefined }));
      // The count starts again; what they said no to stays said.
      keepHabit({ ...NONE, no: habit.no });
      keepUsual(next);
    },
    because,
    role,
    learned: learned?.tab ?? null,
    undoLearned: () => {
      if (!learned) return;
      learned.undo();
      // Said no to: never proposed again. The page stays as it is.
      keepHabit({ songs: {}, no: [...habit.no, learned.tab] });
      setLearned(null);
    },
  };
}
