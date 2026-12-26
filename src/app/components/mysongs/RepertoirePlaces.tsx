import React from 'react';
import { BandScope, useBand } from '@/lib/BandContext';
import { useAuth } from '@/lib/AuthContext';
import { isRealBand } from '@/lib/bandFeatures';
import { useMySongsOn } from '@/lib/mySongs/flag';
import { listOf, usePlaceLists, type Lists } from '@/lib/mySongs/lists';
import type { Setlist, Song } from '@/lib/services/songs';
import { keepLinks, keepMySpace, keptLinks, keptMySpace } from '@/lib/mySongs/kept';
import { getMySpace, getSongLinks, mySpace, MY_SONGS_CHANGED, type SongLink } from '@/lib/services/mySongs';
import type { BandWithMembers } from '@/lib/services/bands';
import { useSpotAsk } from '@/lib/spotlight';

/** Whose songs the Repertoire shows: one band's, all my bands' together, or mine. */
export type Place = 'band' | 'all' | 'mine';
/** What to open there. */
export interface PlaceTarget {
  kind: 'song' | 'setlist';
  id: string;
}
export interface RepertoirePlace {
  place: Place;
  /** What the band half says and leads to: a band, or all of them (null). No band at all: undefined. */
  band: BandWithMembers | null | undefined;
  bands: BandWithMembers[];
  /** The band open in the rest of the app. */
  openBand: BandWithMembers | null;
  /** Show a place (a band's: which one), on one of its things when given. In "all", `bandId` is that thing's band. */
  go: (place: Place, opts?: { bandId?: string; open?: PlaceTarget }) => void;
  open: (PlaceTarget & { n: number }) | null;
  links: SongLink[];
  lists: Lists;
  /** The other place's songs, for a search in both. */
  others: Song[];
  nameOf: (bandId: string) => string;
  /** Read again what is older than a minute (the list of bands is opening). */
  refresh: () => void;
  failed: boolean;
  retry: () => void;
}
const Ctx = React.createContext<RepertoirePlace | null>(null);
export const useRepertoirePlace = () => React.useContext(Ctx);

const NONE: Song[] = [];
const songsOf = (lists: Lists, ids: string[]): Song[] => ids.flatMap((id) => listOf(lists, id)?.songs ?? NONE);
/** Every band's songs or setlists, A–Z; the same one in two bands is there twice. */
export const allSongs = (lists: Lists, bands: BandWithMembers[]): Song[] =>
  songsOf(lists, bands.map((b) => b.id)).sort((a, b) => a.title.localeCompare(b.title));
export const allSetlists = (lists: Lists, bands: BandWithMembers[]): Setlist[] =>
  bands.flatMap((b) => listOf(lists, b.id)?.setlists ?? []).sort((a, b) => a.name.localeCompare(b.name));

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
  const on = useMySongsOn(selectedBand?.id);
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
  /** In "all": the band of the song or setlist opened. */
  const [within, setWithin] = React.useState<string | null>(null);
  const [open, setOpen] = React.useState<RepertoirePlace['open']>(null);
  const [space, setSpace] = React.useState<BandWithMembers | null>(null);
  const [links, setLinks] = React.useState<SongLink[]>([]);
  const [failed, setFailed] = React.useState(false);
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

  const place: Place = !openBand || mine ? 'mine' : picked === 'all' && bands.length > 1 ? 'all' : 'band';
  const shown = picked === 'all' && bands.length > 1 ? null : (bands.find((b) => b.id === picked) ?? openBand);

  const create = place === 'mine';
  const has = !!space;
  React.useEffect(() => {
    if (!on || !userId || has) return;
    let alive = true;
    setFailed(false);
    void getMySpace(create).then(async ({ data, error }) => {
      if (data) void keepMySpace(userId, data.id);
      // No signal: the place known on this device, with the songs kept there.
      const kept = data ? null : await keptMySpace(userId);
      if (!alive) return;
      if (data || kept) setSpace(data ?? mySpace(kept!));
      else if (error) setFailed(true);
    });
    return () => {
      alive = false;
    };
  }, [on, userId, create, has, tries]);

  // Beside what is shown: mine, the band's to search in from My songs, every band once "All" or the list of bands is opened.
  const [every, setEvery] = React.useState(false);
  const bandIds = every || picked === 'all' ? bands.map((b) => b.id) : place === 'mine' && shown ? [shown.id] : [];
  const { lists, read } = usePlaceLists(on ? [...(space ? [space.id] : []), ...bandIds] : [], userId, space?.id);
  const spaceId = space?.id;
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
  const otherIds = place === 'mine' ? (shown ? [shown.id] : bands.map((b) => b.id)) : space ? [space.id] : [];
  const others = songsOf(lists, openBand ? otherIds : []);
  const value: RepertoirePlace | null = on
    ? { place, band: openBand ? shown : undefined, bands, openBand, go, open, links, lists, others, nameOf: (id) => bands.find((b) => b.id === id)?.name ?? '', refresh, failed, retry: () => setTries((n) => n + 1) }
    : null;
  const scope = place === 'mine' ? space : place === 'all' ? (bands.find((b) => b.id === within) ?? openBand) : shown;
  return (
    <Ctx.Provider value={value}>
      <BandScope on={on && (place === 'mine' || scope?.id !== openBand?.id)} band={scope} role={place === 'mine' ? 'admin' : scope?.user_role}>
        {children}
      </BandScope>
    </Ctx.Provider>
  );
};
const SPOTS = ['song', 'setlist'] as const;
