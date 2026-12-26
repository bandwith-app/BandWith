/**
 * My version beside a band's: what could go to the band, if I say so and its admin does. Saving mine changes nothing
 * there. What goes is what I changed, never a part the band changed meanwhile (someone has to pick that one first).
 */
import type { SongLink } from '@/lib/services/mySongs';
import { changedParts, changesFor, type SongFields, type SongPart } from './versions';
import { parseKey, prefersFlats, transposeChart, transposeLyrics } from '@/lib/transpose';

export interface BandAsk {
  bandId: string;
  name: string;
  /** I decide there: it goes straight in. Else its admins do. */
  admin: boolean;
  /** The band's song as it is compared here; the server refuses if it changed meanwhile. */
  now: SongFields;
  parts: SongPart[];
  /** One of mine is waiting for their answer: this one takes its place. */
  waiting: boolean;
  /** The last one of mine they had. */
  proposal?: string;
}

export function bandAsk(mine: SongFields, link: SongLink | null, now: SongFields | null, band: { id: string; name: string; user_role?: string | null }): BandAsk | null {
  const theirs = link ? link.song : now;
  if (!theirs || (link && !link.member)) return null;
  const parts = link ? changesFor(link.base, mine, theirs) : changedParts(theirs, mine).map((part) => ({ part, clash: false }));
  if (!parts.length || parts.some((p) => p.clash)) return null;
  return { bandId: band.id, name: band.name, admin: band.user_role === 'admin', now: theirs, parts: parts.map((p) => p.part), waiting: link?.proposal?.status === 'pending', ...(link?.proposal ? { proposal: link.proposal.id } : {}) };
}

/** What we both changed since I took the band's song: someone picks one of the two before mine can go there. Not while they decide on mine. */
export const clashOf = (mine: SongFields, link: SongLink | null | undefined): SongPart[] =>
  !link?.song || !link.member || link.proposal?.status === 'pending' ? [] : changesFor(link.base, mine, link.song).filter((p) => p.clash).map((p) => p.part);

/** The song brought to another's key: a whole tone up, every chord differs and not a word does. */
export function inKeyOf(song: SongFields, other: SongFields): SongFields {
  const [from, to] = [parseKey(song.key), parseKey(other.key)];
  if (!from || !to || from.minor !== to.minor || from.pc === to.pc) return song;
  const n = to.pc - from.pc;
  return { ...song, lyrics: song.lyrics && transposeLyrics(song.lyrics, n, prefersFlats(song.key, n)), chord_chart: song.chord_chart && transposeChart(song.chord_chart, n) };
}
