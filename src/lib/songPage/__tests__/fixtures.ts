// Invented songs for the song page's tests: made-up words, no real lyrics.
import type { ChartBar, SongChart } from '@/lib/ireal';
import { parseLyrics } from '@/lib/lyrics';
import { toXml, type Phrase } from '@/lib/phrase';
import { normalizeLyrics } from '@/lib/songFormat';
import { clockOf, type Clock, type Sign } from '../bandSigns';

export interface Song { id: string; t: string; k: string; bpm: number; signs?: Sign[]; lyrics: string; own?: SongChart | null; chart: SongChart; clock: Clock; bars: number }
// {v2} is the second voice, {all} everyone; one chord is one bar.
const CH1 = '{all}[F]Hold the rail [G]and sing it\n{all}[Am]Hold the rail and [Am]sing it home\n{all}[F]Hold the rail [G]and sing it\n{all}[C]All the way [C]back home';
const LS = '{all}[C]Light one for the [G]ones who stayed\n{all}[Am]Light one for the [D]band that played\n{all}[C]Leave one burning [G]down the street\n{all}[D]Light one there for [G]me';
const RO = '{all}[C]Ride on, [D]ride on\n{all}[Em]Till the river [Em]lets us go\n{all}[C]Ride on, [D]ride on\n{all}[G]Slow, conductor, [G]slow';
type Raw = { id: string; t: string; k: string; bpm: number; signs?: Sign[]; s: [string, string][] };
const RAW: Raw[] = [
  { id: 'ferry-lights', t: 'Ferry Lights', k: 'C', bpm: 120, s: [
    ['Verse 1', '[C]Ferry lights [G]across the water\n[Am]Staten Island [F]fading slow\n[C]Every horn [G]a little louder\n[Am]Calling [F]everyone I know'], ['Chorus', CH1],
    ['Verse 2', '{v2}[C]Coffee going [G]cold beside you\n{v2}[Am]Salt is drying [F]on the glass\n[C]Every tower [G]someone’s window\n[Am]Every window [F]going past'], ['Chorus', CH1],
    ['Bridge', '[Am]If the engine [Em]stops tonight\n[F]We can drift by [G]city light'], ['Chorus', CH1]] },
  { id: 'lantern-street', t: 'Lantern Street', k: 'G', bpm: 104, s: [
    ['Verse 1', '{v2}[G]Paper lamps on [Em]Lantern Street\n{v2}[C]Rain is keeping [D]time with me\n{v2}[G]Someone left the [Em]radio on\n{v2}[C]Playing half of [D]every song'], ['Chorus', LS],
    ['Verse 2', '[G]Shutters down and [Em]corners bright\n[C]Taxis folding [D]up the night\n{v2}[G]You were humming, [Em]I was late\n{v2}[C]Same old tune, a [D]different gate'], ['Chorus', LS.replace('[D]Light one there', '[C]Light one there')]] },
  { id: 'last-train', t: 'Last Train to Bay Ridge', k: 'Em', bpm: 108, signs: [{ l: 0, w: -1, t: 'Guitar only' }, { l: 9, w: 1, t: 'Soft' }, { l: 14, w: 3, t: 'Stop' }], s: [
    ['Verse 1', '[Em]Last train down to [C]Bay Ridge, and\n[G]I’m the only [D]one awake\n[Em]Counting every [C]empty platform\n[G]Every stop we [D]didn’t make'], ['Chorus', RO],
    ['Verse 2', '{v2}[Em]Guitar case across [C]two seats\n{v2}[G]Setlist folded [D]in my shoe\n[Em]If you’re waiting [C]at the station\n[G]Save the final [D]song for two'], ['Chorus', RO]] },
  { id: 'slow-tide', t: 'Slow Tide', k: 'Am', bpm: 84, s: [
    ['Verse 1', '[Am]Slow tide coming [F]up the river\n[C]Quiet as a [G]closing door\n[Am]Ropes and lanterns [F]lean together\n[C]Nobody’s waiting [G]on the shore'],
    ['Chorus', '{all}[F]Let it rise, [G]let it rise\n{all}[Am]Carry what we [Am]couldn’t hold\n{all}[F]Let it rise, [G]let it rise\n{all}[C]Silver over [C]gold'],
    ['Bridge', '[Am]If the morning [Em]finds me\n[F]Leave the kitchen [G]light on'],
    ['Verse 2', '[Am]Slow tide going [F]down the river\n[C]Taking every [G]name it knew\n[Am]Half the town is [F]still asleep now\n[C]Half the town is [G]leaving too'],
    ['Chorus', '{all}[F]Let it rise, [G]let it rise\n{all}[Am]Carry what we [Am]couldn’t hold\n{all}[F]Let it rise, [G]let it rise'], ['Outro', '{all}[Am]Slow tide, [F]slow tide\n{all}[C]Carry me [C]home']] },
];
const ireal = (c: string) => c.replace(/m$/, '-');
const CH = /\[([A-G][^\]]*)\]/g;
/** A song from its words: lines, bars and chart all follow them. */
const build = (r: Omit<Song, 'chart' | 'clock' | 'bars'>): Song => {
  const chart = { v: 1, source: 'audio-analysis', title: r.t, key: ireal(r.k), bpm: r.bpm, time: '4/4', sections: parseLyrics(r.lyrics).map((x) => ({ label: x.name ?? '', bars: x.lines.flatMap((l) => [...l.matchAll(CH)].map((m) => ({ chords: [ireal(m[1])] }))) })).filter((x) => x.bars.length) } as SongChart;
  const clock = clockOf(r.own, r.lyrics);
  return { ...r, chart, clock, bars: clock.bars };
};
export const SONGS: Song[] = RAW.map(({ s, ...r }) => build({ ...r, lyrics: normalizeLyrics(s.map(([n, x]) => `[${n}]\n${x.split('\n').map((l) => { const m = l.match(/^\{(\w+)\}(.*)$/); return m ? `{${m[1]}}${m[2]}{/${m[1]}}` : l; }).join('\n')}`).join('\n\n')) }));
export const songOf = (id: string) => SONGS.find((s) => s.id === id)!;
// The guitar's answer at the end of the verse, in G: written as the editor writes it.
const LICK: Phrase = { bars: 2, name: 'Guitar', xml: toXml([[12, 6, 37], [18, 6, 36], [24, 6, 35], [30, 6, 37], [36, 12, 39], [48, 6, 38], [54, 6, 37], [60, 12, 36], [72, 24, 33]].map(([t, len, p]) => ({ t, len, p })), { bars: 2, beats: 4, type: 4, fifths: 1, clef: 'G' }, 'Guitar') };
// Three songs come with a chart, written short as on paper. iReal Pro's plays G/B where the words of Lantern Street say Em.
const b = (c: string, p: Partial<ChartBar> = {}): ChartBar => ({ chords: c.split(' '), ...p }), row = (c: string) => c.split('  ').map((x) => b(x));
const own = (id: string, x: Partial<SongChart>, sections: SongChart['sections']) => { const i = SONGS.findIndex((s) => s.id === id), s = SONGS[i]; SONGS[i] = build({ ...s, own: { v: 1, title: s.t, key: ireal(s.k), bpm: s.bpm, time: '4/4', source: 'ireal', ...x, sections } }); };
own('ferry-lights', { source: 'musicxml', file: 'ferry-lights.musicxml' }, [
  { label: 'Verse', bars: [b('C', { repeatStart: true }), ...row('G  A-  F  C  G  A-  F')] },
  { label: 'Chorus', bars: [b('F', { segno: true }), ...row('G  A-  %  F  G  C'), b('%', { repeatEnd: true, text: 'Fine' })] },
  { label: 'Bridge', bars: [...row('A-  E-  F'), b('G', { doubleEnd: true, text: 'D.S. al Fine' })] },
]);
own('lantern-street', {}, [
  { label: 'Verse', times: { 2: 'Bass and voice' }, bars: [b('G', { repeatStart: true }), ...row('G/B  C  D  G  G/B'), b('C', { phrase: LICK }), b('D', { times: { 1: 'Stop', 2: 'Build' } })] },
  { label: 'Chorus', bars: [b('C', { rhythm: '8 4' }), b('G'), b('A-', { rhythm: '4. 8' }), ...row('D  C  G'), b('D', { ending: 1 }), b('G', { repeatEnd: true }), b('C', { ending: 2 }), b('G', { final: true })] },
]);
own('slow-tide', {}, [
  { label: 'Intro', bars: [...row('A-  F  C'), b('G', { doubleEnd: true })] },
  { label: 'Verse', bars: [b('A-', { segno: true }), ...row('F  C  G  A-  F  C  G')] },
  { label: 'Chorus', bars: [...row('F  G  A-  %  F'), b('G', { coda: true }), ...row('C  %')] },
  { label: 'Bridge', bars: [...row('A-  E-  F'), b('G', { doubleEnd: true, text: 'D.S. al Coda' })] },
  { label: 'Coda', bars: [b('A-', { coda: true }), ...row('F  C'), b('%', { final: true })] },
]);
