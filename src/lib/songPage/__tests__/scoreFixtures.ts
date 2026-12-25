import type { SongChart } from '@/lib/ireal';

/* Two scores for the invented songs: voice, guitar, bass and drums, as a notation app exports them. */
type Bar = [notes: string, ...verses: string[]];
interface Tune { fifths: number; sections: Record<string, Bar[]> }
// Notes: pitch and length in eighths. Words: one syllable a note, "-" joins it to the next, "_" holds.
const TUNES: Record<string, Tune> = {
  'slow-tide': { fifths: 0, sections: {
    Verse: [
      ['A4 2 C5 2 B4 2 A4 2', 'Slow tide com- ing', 'Slow tide go- ing'], ['A4 1 G4 1 A4 2 F4 4', 'up the riv- er', 'down the riv- er'],
      ['G4 2 E4 2 G4 2 E4 2', 'Qui- et as a', 'Tak- ing ev- ery'], ['B4 2 A4 2 G4 4', 'clos- ing door', 'name it knew'],
      ['A4 2 C5 2 B4 2 A4 2', 'Ropes and lan- terns', 'Half the town is'], ['A4 1 G4 1 A4 2 F4 4', 'lean to- geth- er', 'still a- sleep now'],
      ['E4 1 F4 1 G4 2 E4 2 D4 2', 'No- bod- y’s wait- ing', 'Half _ the town is'], ['D4 2 B3 2 D4 4', 'on the shore', 'leav- ing too']],
    Chorus: [
      ['A4 2 A4 2 C5 4', 'Let it rise,'], ['B4 2 B4 2 D5 4', 'let it rise'], ['E5 2 D5 2 C5 2 D5 2', 'Car- ry what we'], ['C5 1 B4 1 A4 6', 'could- n’t hold'],
      ['A4 2 A4 2 C5 4', 'Let it rise,'], ['B4 2 B4 2 D5 4', 'let it rise'], ['E5 2 D5 2 C5 2 D5 2', 'Sil- ver o- ver'], ['C5 8', 'gold']],
    Bridge: [['E4 2 A4 2 C5 2 B4 2', 'If the morn- ing'], ['B4 4 G4 4', 'finds me'], ['A4 2 F4 2 A4 2 C5 2', 'Leave the kitch- en'], ['B4 4 D5 4', 'light on']],
    Coda: [['A4 4 C5 4', 'Slow tide,'], ['A4 4 F4 4', 'slow tide'], ['G4 2 E4 2 D4 4', 'Car- ry me'], ['C4 8', 'home']] } },
  'lantern-street': { fifths: 1, sections: {
    Verse: [
      ['D4 2 G4 2 B4 2 A4 2', 'Pa- per lamps on', 'Shut- ters down and'], ['B4 2 A4 2 G4 4', 'Lan- tern Street', 'cor- ners bright'],
      ['E4 2 G4 2 C5 2 B4 2', 'Rain is keep- ing', 'Tax- is fold- ing'], ['A4 2 G4 2 A4 4', 'time with me', 'up the night'],
      ['D4 2 G4 2 B4 2 A4 2', 'Some- one left the', 'You were hum- ming,'], ['B4 1 B4 1 A4 2 G4 4', 'ra- di- o on', 'I _ was late'],
      ['C5 2 B4 2 A4 2 G4 2', 'Play- ing half of', 'Same old tune, a'], ['A4 2 B4 2 A4 4', 'ev- ery song', 'dif- ferent gate']],
    Chorus: [
      ['C5 2 C5 2 D5 2 C5 2', 'Light one for the'], ['B4 2 D5 2 B4 4', 'ones who stayed'], ['A4 2 A4 2 C5 2 B4 2', 'Light one for the'], ['A4 2 F#4 2 A4 4', 'band that played'],
      ['C5 2 C5 2 D5 2 E5 2', 'Leave one burn- ing'], ['D5 2 B4 2 D5 4', 'down the street'], ['D5 2 C5 2 A4 2 F#4 2', 'Light one there for'], ['G4 8', 'me'],
      ['E5 2 D5 2 C5 2 A4 2', '- Light one there for'], ['G4 8', '- me']] } },
};
const TYPE: Record<number, string> = { 1: '<type>eighth</type>', 2: '<type>quarter</type>', 3: '<type>quarter</type><dot/>', 4: '<type>half</type>', 6: '<type>half</type><dot/>', 8: '<type>whole</type>' };
const pitch = (p: string) => { const [, s, a, o] = p.match(/^([A-G])(#|b)?(\d)$/)!; return `<pitch><step>${s}</step>${a ? `<alter>${a === '#' ? 1 : -1}</alter>` : ''}<octave>${o}</octave></pitch>`; };
interface N { p: string[]; d: number; lyric?: string }
/** Eighths are beamed by half bar. */
function notes(ns: N[], drums = false): string {
  let t = 0; const at = ns.map((n) => { const x = t; t += n.d; return x; }), half = (i: number) => (ns[i]?.d === 1 ? Math.floor(at[i] / 4) : `no${i}`);
  return ns.map((n, i) => {
    const a = half(i) === half(i - 1), z = half(i) === half(i + 1), beam = n.d === 1 && (a || z) ? `<beam number="1">${a ? (z ? 'continue' : 'end') : 'begin'}</beam>` : '';
    return n.p.map((p, k) => `<note>${k ? '<chord/>' : ''}${drums ? `<unpitched><display-step>${p[0]}</display-step><display-octave>${p[1]}</display-octave></unpitched>` : pitch(p)}<duration>${n.d}</duration><voice>1</voice>${TYPE[n.d]}${drums ? '<stem>up</stem>' : ''}${drums && p === 'G5' ? '<notehead>x</notehead>' : ''}${k ? '' : beam}${k ? '' : n.lyric ?? ''}</note>`).join('');
  }).join('');
}
const REST = '<note><rest measure="yes"/><duration>8</duration><voice>1</voice></note>';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
function voice(bar: Bar | undefined): string {
  if (!bar) return REST;
  const [line, ...verses] = bar, x = line.split(' '), ns: N[] = []; for (let i = 0; i < x.length; i += 2) ns.push({ p: [x[i]], d: Number(x[i + 1]) });
  verses.forEach((v, k) => {
    // "- " first: sung the second time only.
    const n = v.startsWith('- ') ? 2 : k + 1; let open = false;
    v.replace(/^- /, '').split(' ').forEach((s, i) => { if (s === '_' || !ns[i]) return; const more = s.endsWith('-'); ns[i].lyric = (ns[i].lyric ?? '') + `<lyric number="${n === 2 && v.startsWith('- ') ? 1 : n}"><syllabic>${more ? (open ? 'middle' : 'begin') : open ? 'end' : 'single'}</syllabic><text>${esc(s.replace(/-$/, ''))}</text></lyric>`; open = more; });
  });
  return notes(ns);
}
const PICK: Record<string, string> = { 'A-': 'A2 E3 A3 C4 E4 C4 A3 E3', F: 'F2 C3 F3 A3 C4 A3 F3 C3', C: 'C3 E3 G3 C4 E4 C4 G3 E3', G: 'G2 D3 G3 B3 D4 B3 G3 D3', 'E-': 'E2 B2 E3 G3 B3 G3 E3 B2', D: 'D3 A3 D4 F#4 A4 F#4 D4 A3', 'G/B': 'B2 D3 G3 B3 D4 B3 G3 D3' };
const STRUM: Record<string, string> = { 'A-': 'A3 C4 E4', F: 'A3 C4 F4', C: 'G3 C4 E4', G: 'G3 B3 D4', 'E-': 'G3 B3 E4', D: 'A3 D4 F#4', 'G/B': 'B3 D4 G4' };
const LOW: Record<string, [string, string]> = { 'A-': ['A2', 'E3'], F: ['F2', 'C3'], C: ['C3', 'G2'], G: ['G2', 'D3'], 'E-': ['E2', 'B2'], D: ['D3', 'A2'], 'G/B': ['B2', 'D3'] };
const drum = (fill: boolean) => notes((fill ? ['G5 F4', 'G5', 'G5 C5', 'G5', 'C5', 'C5', 'E5', 'E5'] : ['G5 F4', 'G5', 'G5 C5', 'G5', 'G5 F4', 'G5 F4', 'G5 C5', 'G5']).map((p) => ({ p: p.split(' '), d: 1 })), true);
const PARTS = ['Voice', 'Guitar', 'Bass', 'Drums'];
const CLEF = ['<clef><sign>G</sign><line>2</line></clef>', '<clef><sign>G</sign><line>2</line><clef-octave-change>-1</clef-octave-change></clef>', '<clef><sign>F</sign><line>4</line></clef>', '<clef><sign>percussion</sign></clef>'];

/** The file, written on the same form as the song's chart. */
export function demoScore(id: string, title: string, chart: SongChart): string | undefined {
  const tune = TUNES[id]; if (!tune) return undefined;
  const body = PARTS.map((_, k) => {
    let n = 0, chord = 'C';
    return `<part id="P${k + 1}">${chart.sections.map((s) => s.bars.map((b, i) => {
      if (b.chords[0] !== '%') chord = b.chords[0];
      const bars = tune.sections[s.label ?? ''], quiet = s.label === 'Intro', big = s.label === 'Chorus' || s.label === 'Coda', first = !n++;
      const own = k === 0 ? voice(bars?.[i]) : k === 1 ? notes(big ? [{ p: STRUM[chord].split(' '), d: 4 }, { p: STRUM[chord].split(' '), d: 2 }, { p: STRUM[chord].split(' '), d: 2 }] : PICK[chord].split(' ').map((p) => ({ p: [p], d: 1 })))
        : k === 2 ? (quiet ? REST : b.final ? notes([{ p: [LOW[chord][0]], d: 8 }]) : notes([3, 1, 2, 2].map((d, j) => ({ p: [LOW[chord][j === 2 ? 1 : 0]], d }))))
        : quiet ? REST : drum(i === s.bars.length - 1 && !b.final);
      const jump = b.text ? `<direction placement="above"><direction-type><words>${b.text}</words></direction-type></direction>` : '';
      return `<measure number="${n}">${b.repeatStart || b.ending ? `<barline location="left">${b.ending ? `<ending number="${b.ending}" type="start"/>` : ''}${b.repeatStart ? '<repeat direction="forward"/>' : ''}</barline>` : ''}`
        + (first ? `<attributes><divisions>2</divisions><key><fifths>${tune.fifths}</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time>${CLEF[k]}</attributes>` : '')
        + (k ? '' : `${i ? '' : `<direction placement="above"><direction-type><rehearsal>${s.label}</rehearsal></direction-type></direction>`}${b.segno ? '<direction placement="above"><direction-type><segno/></direction-type></direction>' : ''}${b.coda ? '<direction placement="above"><direction-type><coda/></direction-type></direction>' : ''}`)
        + own + (k ? '' : jump)
        + (b.repeatEnd || b.final ? `<barline location="right">${b.final ? '<bar-style>light-heavy</bar-style>' : ''}${b.repeatEnd ? '<repeat direction="backward"/>' : ''}</barline>` : '') + '</measure>';
    }).join('')).join('')}</part>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="3.1"><work><work-title>${esc(title)}</work-title></work><part-list>${PARTS.map((p, k) => `<score-part id="P${k + 1}"><part-name>${p}</part-name></score-part>`).join('')}</part-list>${body}</score-partwise>`;
}
