import React from 'react';
import { useLeftOpen } from '@/app/nav/leftOpen';
import { BandScope, useBand } from '@/lib/BandContext';
import { useAuth } from '@/lib/AuthContext';
import { isRealBand } from '@/lib/bandFeatures';
import { useMySongsOn } from '@/lib/mySongs/flag';
import { listOf, usePlaceLists, withoutThese, type Lists } from '@/lib/mySongs/lists';
import { hasAll, oneList, type OneSong } from '@/lib/mySongs/oneList';
import { stillGone, useDeleteRefused } from '@/lib/heldDeletes';
import type { KeptSetlist } from '@/lib/offline/repertoire';
import type { Song } from '@/lib/services/songs';
import { keepLinks, keepMySpace, keepNoSpace, keptLinks, keptMySpace } from '@/lib/mySongs/kept';
import { getMySpace, getSongLinks, mySpace, MY_SONGS_CHANGED, type SongLink } from '@/lib/services/mySongs';
import type { BandWithMembers } from '@/lib/services/bands';
import { useSpotAsk } from '@/lib/spotlight';

/** Whether a list was read: only then something can be said not to be in it. */
type ReadState = 'read' | 'loading' | 'failed';

/** Whose songs the Repertoire shows: one band's, all of them together (mine too), or mine. */
export type Place = 'band' | 'all' | 'mine';
/** What to open there. */
export interface PlaceTarget {
  kind: 'song' | 'setlist';
  id: string;
}
export interface RepertoirePlace {
  place: Place;
  /** The band shown, or shown last; all of them: null. No band at all: undefined. */
  band: BandWithMembers | null | undefined;
  bands: BandWithMembers[];
  /** The band open in the rest of the app. */
  openBand: BandWithMembers | null;
  /** "All" shows something the other places don't. */
  canAll: boolean;
  /** My own place, once there is one. */
  mineId: string | null;
  /** Show a place (a band's: which one), on one of its things when given. In "all", `bandId` is that thing's place. */
  go: (place: Place, opts?: { bandId?: string; open?: PlaceTarget }) => void;
  open: (PlaceTarget & { n: number }) | null;
  links: SongLink[];
  lists: Lists;
  /** Every song once: mine and the bands' own of it together. Whole once every band was read (`readAll`). */
  one: OneSong[];
  readAll: () => void;
  /** The other place's songs, for a search in both. */
  others: Song[];
  /** Whether they were read: `others` is empty too while they load, or when they couldn't be. */
  othersState: ReadState;
  /** The same for my own place; 'read' too when I have none. */
  mineState: ReadState;
  nameOf: (bandId: string) => string;
  /** Read again what is older than a minute ("All" is opening). */
  refresh: () => void;
  /** A song or a setlist deleted here: out of every place's lists at once; `false`: it is back (Undo). */
  hide: (id: string, hidden: boolean) => void;
  /** What was, until the lists are read again without it. */
  gone: ReadonlySet<string>;
  failed: boolean;
  retry: () => void;
}
const Ctx = React.createContext<RepertoirePlace | null>(null);
export const useRepertoirePlace = () => React.useContext(Ctx);

const NONE: Song[] = [];
const songsOf = (lists: Lists, ids: string[]): Song[] => ids.flatMap((id) => listOf(lists, id)?.songs ?? NONE);
/** Every band's setlists and mine, A–Z: never two as one. */
export const allSetlists = (lists: Lists, bands: BandWithMembers[], mineId: string | null): KeptSetlist[] =>
  [...bands.map((b) => b.id), ...(mineId ? [mineId] : [])].flatMap((id) => listOf(lists, id)?.setlists ?? []).sort((a, b) => a.name.localeCompare(b.name));

/**
 * My songs beside the bands' in the Repertoire (flag `my_songs`): the same
 * screen, working on my own space, or on another of my bands. The band open in
 * the rest of the app never changes from here. Off: the Repertoire as it is.
 */
export const RepertoirePlaces: React.FC<{
  children: React.ReactNode;
  /** Asked for My songs by name (the Band page, Home with no band): how many times. 0: the band's. */
  askedMine?: number;
}> = ({ children, askedMine = 0 }) => {
  const { selectedBand, bands: all } = useBand();
  const { user } = useAuth();
  const on = useMySongsOn();
  const bands = React.useMemo(() => all.filter(isRealBand), [all]);
  const openBand = selectedBand && isRealBand(selectedBand) ? selectedBand : null;
  const [mine, setMine] = React.useState(askedMine > 0);
  const [mineAsk, setMineAsk] = React.useState(askedMine);
  if (mineAsk !== askedMine) {
    setMineAsk(askedMine);
    if (askedMine > 0) setMine(true);
  }
  /** The bands' half: null, the open band; 'all'; or another band's id. */
  const [picked, setPicked] = React.useState<string | null>(null);
  /** In "all": the place (a band's, or mine) of the song or setlist opened. */
  const [within, setWithin] = React.useState<string | null>(null);
  const [open, setOpen] = React.useState<RepertoirePlace['open']>(null);
  const [space, setSpace] = React.useState<BandWithMembers | null>(null);
  const [links, setLinks] = React.useState<SongLink[]>([]);
  const [failed, setFailed] = React.useState(false);
  /** Whether I have a place of my own is known. */
  const [spaceAsked, setSpaceAsked] = React.useState(false);
  const [tries, setTries] = React.useState(0);
  const userId = user?.id;

  // The app opened another band, or a notification leads here: the open band's, before anything is drawn.
  const asked = useSpotAsk(SPOTS, 'repertoire');
  const from = `${openBand?.id ?? ''}|${asked?.at ?? ''}`;
  const [was, setWas] = React.useState(from);
  if (was !== from) {
    setWas(from);
    if (was.split('|')[0] !== (openBand?.id ?? '') || asked) {
      setPicked(null);
      setWithin(null);
      if (asked) setMine(false);
    }
  }

  // Back on the Repertoire after something opened over it: on the same songs, a band's or mine.
  useLeftOpen('repertoire', 'place', { mine, picked, within }, (at) => {
    setMine(at.mine);
    setPicked(at.picked);
    setWithin(at.within);
  }, { scope: openBand?.id, inList: true, same: (a, b) => a.mine === b.mine && a.picked === b.picked && a.within === b.within });

  const create = !openBand || mine;
  const has = !!space;
  React.useEffect(() => {
    if (!on || !userId || has) return;
    let alive = true;
    setFailed(false);
    setSpaceAsked(false);
    void getMySpace(create).then(async ({ data, error }) => {
      if (data) void keepMySpace(userId, data.id);
      else if (!error) void keepNoSpace(userId);
      // No signal: the place known on this device, with the songs kept there.
      const kept = data ? null : await keptMySpace(userId);
      if (!alive) return;
      setSpaceAsked(true);
      if (data || kept) setSpace(data ?? mySpace(kept!));
      // Known to have none: nothing of mine is missing, unless it is to be made now.
      else if (error && (create || kept === null)) setFailed(true);
    });
    return () => {
      alive = false;
    };
  }, [on, userId, create, has, tries]);

  // Beside what is shown: mine, the band's to search in from My songs, every band once "All" or the list of bands is opened.
  const [every, setEvery] = React.useState(false);
  const besideMine = bands.find((b) => b.id === picked) ?? openBand;
  const bandIds = every || picked === 'all' ? bands.map((b) => b.id) : create && besideMine ? [besideMine.id] : [];
  const { lists: asRead, read } = usePlaceLists(on ? [...(space ? [space.id] : []), ...bandIds] : [], userId, space?.id);
  const [gone, setGone] = React.useState<ReadonlySet<string>>(() => new Set());
  const hide = React.useCallback((id: string, hidden: boolean) => setGone((was) => (was.has(id) === hidden ? was : new Set(hidden ? [...was, id] : [...was].filter((x) => x !== id)))), []);
  const lists = React.useMemo(() => withoutThese(asRead, gone), [asRead, gone]);
  useDeleteRefused(async () => {
    await read(true);
    setGone(stillGone);
  });
  const spaceId = space?.id;
  const mySongs = listOf(lists, spaceId)?.songs ?? NONE;
  const canAll = hasAll(bands.length, mySongs.length);
  const together = picked === 'all' && canAll;
  const place: Place = create ? 'mine' : together ? 'all' : 'band';
  const shown = together ? null : besideMine;
  const one = React.useMemo(() => oneList(mySongs, bands.map((b) => ({ id: b.id, name: b.name, songs: listOf(lists, b.id)?.songs ?? NONE })), links), [mySongs, bands, lists, links]);
  React.useEffect(() => {
    if (!on || !userId || spaceId) return;
    // The first song brought from a band's page makes my place: read it then.
    const again = () => setTries((n) => n + 1);
    window.addEventListener(MY_SONGS_CHANGED, again);
    return () => window.removeEventListener(MY_SONGS_CHANGED, again);
  }, [on, userId, spaceId]);
  React.useEffect(() => {
    if (!on || !userId || !spaceId) return;
    let alive = true;
    const readLinks = async () => {
      const { data } = await getSongLinks();
      const known = data ?? (await keptLinks(userId, spaceId));
      if (alive && known) setLinks((was) => (data || !was.length ? known : was));
      if (data) void keepLinks(userId, spaceId, data);
    };
    void readLinks();
    const again = () => {
      void readLinks();
      void read(true);
    };
    window.addEventListener(MY_SONGS_CHANGED, again);
    return () => {
      alive = false;
      window.removeEventListener(MY_SONGS_CHANGED, again);
    };
  }, [on, userId, spaceId, read]);

  const go = React.useCallback<RepertoirePlace['go']>(
    (to, { bandId, open: target } = {}) => {
      setMine(to === 'mine');
      if (to === 'all') setPicked('all');
      else if (to === 'band' && bandId) setPicked(bandId === openBand?.id ? null : bandId);
      setWithin(to === 'all' ? (bandId ?? null) : null);
      setOpen((o) => (target ? { ...target, n: (o?.n ?? 0) + 1 } : null));
    },
    [openBand?.id],
  );
  const refresh = React.useCallback(() => {
    setEvery(true);
    void read();
  }, [read]);
  const readAll = React.useCallback(() => setEvery(true), []);
  const otherIds = place === 'mine' ? (shown ? [shown.id] : bands.map((b) => b.id)) : place === 'band' && space ? [space.id] : [];
  const others = songsOf(lists, openBand ? otherIds : []);
  const readState = (ids: string[]): ReadState => (ids.some((id) => lists[id] === 'failed') ? 'failed' : ids.some((id) => !lists[id]) ? 'loading' : 'read');
  const mineState: ReadState = space ? readState([space.id]) : failed ? 'failed' : spaceAsked ? 'read' : 'loading';
  const othersState: ReadState = !openBand || place === 'all' ? 'read' : place === 'band' ? mineState : readState(otherIds);
  const value: RepertoirePlace | null = on
    ? { place, band: openBand ? shown : undefined, bands, openBand, canAll, mineId: spaceId ?? null, go, open, links, lists, one, readAll, others, othersState, mineState, hide, gone, nameOf: (id) => bands.find((b) => b.id === id)?.name ?? '', refresh, failed, retry: () => { setTries((n) => n + 1); void read(); } }
    : null;
  const scope = place === 'mine' ? space : place === 'all' ? (within && within === spaceId ? space : (bands.find((b) => b.id === within) ?? openBand)) : shown;
  return (
    <Ctx.Provider value={value}>
      <BandScope on={on && (place === 'mine' || scope?.id !== openBand?.id)} band={scope} role={place === 'mine' || scope === space ? 'admin' : scope?.user_role}>
        {children}
      </BandScope>
    </Ctx.Provider>
  );
};
const SPOTS = ['song', 'setlist'] as const;
