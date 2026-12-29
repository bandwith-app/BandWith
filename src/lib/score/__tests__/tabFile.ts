/** A small invented part: notes and tab, or the tab alone. Chords as frets from the lowest string, "x" for a string not played. */
const OPEN = { guitar: [40, 45, 50, 55, 59, 64], bass: [28, 33, 38, 43] };
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const pitchXml = (tag: string, m: number) => {
  const n = NAMES[m % 12];
  return tag === 'tuning'
    ? `<tuning-step>${n}</tuning-step><tuning-octave>${Math.floor(m / 12) - 1}</tuning-octave>`
    : `<pitch><step>${n[0]}</step>${n[1] ? '<alter>1</alter>' : ''}<octave>${Math.floor(m / 12) - 1}</octave></pitch>`;
};
/** A bar: its shapes, one after the other in equal time; null rests all of it. `mark`: the section that starts there. */
export interface Bar { shapes: string[] | null; mark?: string }
export interface Opts { on?: 'guitar' | 'bass'; tabOnly?: boolean; /** Something in the <notations> of a note: by bar, shape and string from the lowest. */ also?: (bar: number, shape: number, string: number) => string }

export function tabFile(bars: Bar[], { on = 'guitar', tabOnly = false, also = () => '' }: Opts = {}): string {
  const open = OPEN[on];
  const details = `<staff-lines>${open.length}</staff-lines>${open.map((m, i) => `<staff-tuning line="${i + 1}">${pitchXml('tuning', m)}</staff-tuning>`).join('')}`;
  const clef = on === 'bass' ? '<sign>F</sign><line>4</line>' : '<sign>G</sign><line>2</line>';
  const head = `<divisions>4</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time>${
    tabOnly ? `<clef><sign>TAB</sign><line>5</line></clef><staff-details>${details}</staff-details>`
      : `<staves>2</staves><clef number="1">${clef}<clef-octave-change>-1</clef-octave-change></clef><clef number="2"><sign>TAB</sign><line>5</line></clef><staff-details number="2">${details}</staff-details>`}`;
  const TYPE: Record<number, string> = { 1: '16th', 2: 'eighth', 4: 'quarter', 8: 'half', 16: 'whole' };
  const staff = (b: Bar, bar: number, tab: boolean, n: number) =>
    !b.shapes ? `<note><rest measure="yes"/><duration>16</duration><voice>${n}</voice><staff>${n}</staff></note>`
      : b.shapes.map((shape, k) => {
          const time = 16 / b.shapes!.length;
          let first = true;
          return shape.split(' ').map((f, s) => {
            if (f === 'x') return '';
            const chord = first ? '' : '<chord/>';
            first = false;
            const said = tab ? `<notations>${also(bar, k, s)}<technical><string>${open.length - s}</string><fret>${f}</fret></technical></notations>` : '';
            return `<note>${chord}${pitchXml('pitch', open[s] + Number(f))}<duration>${time}</duration><voice>${n}</voice><type>${TYPE[time]}</type><staff>${n}</staff>${said}</note>`;
          }).join('');
        }).join('');
  const measures = bars.map((b, i) =>
    `<measure number="${i + 1}">${i ? '' : `<attributes>${head}</attributes>`}${b.mark ? `<direction placement="above"><direction-type><rehearsal>${b.mark}</rehearsal></direction-type><staff>1</staff></direction>` : ''}${
      tabOnly ? staff(b, i, true, 1) : `${staff(b, i, false, 1)}<backup><duration>16</duration></backup>${staff(b, i, true, 2)}`}</measure>`);
  return `<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>${on === 'bass' ? 'Bass Guitar' : 'Electric Guitar'}</part-name></score-part></part-list><part id="P1">${measures.join('')}</part></score-partwise>`;
}
export const play = (...shapes: string[]): Bar => ({ shapes });
export const rest = (bars: number, mark: string): Bar[] => Array.from({ length: bars }, (_, i) => ({ shapes: null, mark: i ? undefined : mark }));
