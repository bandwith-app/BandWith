/** Chord charts as real bands have them saved, with holes in them: old imports, half-written bars. */
const chart = (sections: unknown, more: object = {}) => ({ v: 1, source: 'ireal', title: 'Ferry Lights', key: 'C', time: '4/4', sections, ...more });
export const BROKEN_CHARTS: [string, Record<string, unknown>][] = [
  ['a bar with no chords', chart([{ label: 'Verse', bars: [{}] }])],
  ['one bar with no chords among whole ones', chart([{ label: 'Verse', bars: [{ chords: ['C'] }, { cue: 'Stop' }, { chords: ['G'], repeatEnd: true }] }])],
  ['a null bar', chart([{ label: 'Verse', bars: [null, { chords: ['C'] }] }])],
  ['chords that are not text', chart([{ label: 'Verse', bars: [{ chords: ['C', null, 7] }, { chords: 'G' }] }])],
  ['a section with no bars', chart([{ label: 'Verse' }, { label: 'Chorus', bars: [{ chords: ['F'] }] }])],
  ['a null section', chart([null, { label: 'Chorus', bars: [{ chords: ['F'] }] }])],
  ['a name, a sign, a phrase that are not what they should be', chart([{ label: 3, cue: {}, times: 'x', bars: [{ chords: ['C'], cue: 5, text: {}, time: 4, times: { 1: null }, phrase: {}, rhythm: 8 }] }], { key: 4, time: 4 })],
];
