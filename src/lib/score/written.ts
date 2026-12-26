/**
 * A part as its player reads it. A score can be saved at concert pitch (<concert-score/>): every staff is written as
 * it sounds, a trumpet's too, and the file says only how the trumpet would be written. On the whole score that is what
 * was asked for; on the trumpet's own page the notes, the key and the chords all go where a trumpet player reads them.
 *
 * Pure: text in, text out.
 */
import { atTheEnd, Clock, inForce, type Change, type Place } from './clock';
import { putFor, tagsOf, without, type Tag } from './tags';

const NATURAL = [0, 2, 4, 5, 7, 9, 11];
const STEPS = 'CDEFGAB';
const inner = (xml: string, name: string) => tagsOf(xml, name)[0]?.inner.trim() ?? '';
const number = (s: string) => (s && Number.isFinite(Number(s)) ? Number(s) : null);

/** Written to sounding, as a file says it: two semitones and one letter down for a B♭ trumpet. */
export interface Instrument { chromatic: number; diatonic: number | null; octaves: number }
const instrumentOf = (xml: string): Instrument => ({
  chromatic: Math.round(number(inner(xml, 'chromatic')) ?? 0),
  diatonic: number(inner(xml, 'diatonic')),
  octaves: Math.round(number(inner(xml, 'octave-change')) ?? 0),
});

/** The things of a measure that take time or change something, and when each is heard. */
const THINGS = ['note', 'backup', 'forward', 'harmony', 'attributes'];
const placesOf = (clock: Clock, things: Tag[]): Place[] => {
  clock.bar();
  return things.map((t) => {
    const n = (name: string) => number(inner(t.inner, name)) ?? 0;
    return clock.place({
      name: t.name,
      ...(t.name === 'attributes' ? { divisions: n('divisions') } : t.name === 'harmony' ? { offset: n('offset') } : { duration: n('duration'), chord: tagsOf(t.inner, 'chord').length > 0 }),
    });
  });
};
/** The instrument an <attributes> names, if it does. */
const named = (attributes: string): Instrument | null => {
  const t = tagsOf(attributes, 'transpose')[0] ?? tagsOf(attributes, 'part-transpose')[0];
  return t ? instrumentOf(t.inner) : null;
};

/** For each measure, the instrument in hand at any of its notes: by the note's place in the measure's text. Null: none named yet. */
export function instrumentsOf(measures: string[]): ((from?: number) => Instrument | null)[] {
  const clock = new Clock();
  let before: Instrument | null = null;
  return measures.map((m) => {
    const things = tagsOf(m, ...THINGS), places = placesOf(clock, things), start = before;
    const changes = things.flatMap((t, i): Change<Instrument | null>[] => { const to = t.name === 'attributes' && named(t.inner); return to ? [{ place: places[i], to }] : []; });
    before = atTheEnd(changes, start);
    // Without a place: at its first note.
    return (from) => { const i = things.findIndex((t) => (from === undefined ? t.name === 'note' : t.from === from)); return inForce(changes, start, places[i] ?? { at: 0, i: Infinity, pass: 0 }); };
  });
}

/** From sounding to written: how many semitones, and how many letters. */
interface Move { by: number; letters: number }
const STILL: Move = { by: 0, letters: 0 };
const moveOf = (i: Instrument | null): Move => {
  // A bass or a guitar, an octave away: at concert pitch it is written where its player reads it.
  if (!i || i.chromatic % 12 === 0) return STILL;
  const letters = i.diatonic ?? Math.round((7 * i.chromatic) / 12);
  return { by: -(i.chromatic + 12 * i.octaves), letters: -(letters + 7 * i.octaves) };
};

/** A note moved, with the letter it has in the new key. `most`: the sharps or flats it may have. */
function moved(step: string, alter: number, octave: number, m: Move, most = 2): { step: string; alter: number; octave: number } | null {
  const from = STEPS.indexOf(step.toUpperCase());
  if (from < 0 || !step) return null;
  const sounds = NATURAL[from] + 12 * octave + alter + m.by;
  const at = (d: number) => NATURAL[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7);
  let d = from + 7 * octave + m.letters;
  while (sounds - at(d) > most) d++;
  while (sounds - at(d) < -most) d--;
  return { step: STEPS[((d % 7) + 7) % 7], alter: sounds - at(d), octave: Math.floor(d / 7) };
}

function pitch(t: Tag, m: Move): string {
  const to = moved(inner(t.inner, 'step'), number(inner(t.inner, 'alter')) ?? 0, number(inner(t.inner, 'octave')) ?? 4, m);
  return to ? `<pitch><step>${to.step}</step>${to.alter ? `<alter>${to.alter}</alter>` : ''}<octave>${to.octave}</octave></pitch>` : t.text;
}

/** A chord's root and bass. Its diagram is of the chord it was: it goes. */
function harmony(t: Tag, m: Move): string {
  let out = without(t.text, 'frame');
  for (const name of ['root', 'bass']) {
    out = putFor(out, tagsOf(out, name), (x) => {
      const to = moved(inner(x.inner, `${name}-step`), number(inner(x.inner, `${name}-alter`)) ?? 0, 4, m, 1);
      return to ? `<${name}><${name}-step>${to.step}</${name}-step>${to.alter ? `<${name}-alter>${to.alter}</${name}-alter>` : ''}</${name}>` : x.text;
    });
  }
  return out;
}

/** A key's signature moved, never past six: past them it is the same key with the other name, and its notes follow. */
function signature(fifths: number, m: Move): { fifths: number; letters: number } {
  let to = fifths + 7 * m.by - 12 * m.letters;
  let letters = m.letters;
  if (!m.by) return { fifths, letters };
  while (to > 6) { to -= 12; letters++; }
  while (to < -6) { to += 12; letters--; }
  return { fifths: to, letters };
}

/** The measures of a part of a concert-pitch score, as the part's player reads them. */
export function asPlayerReads(measures: string[]): string[] {
  const clock = new Clock();
  let hand: Instrument | null = null;
  // The key as it sounds, to write it again where the instrument changes and the key doesn't.
  let key: Tag | null = null;
  let clef: string | null = null;
  return measures.map((text) => {
    const things = tagsOf(text, ...THINGS), places = placesOf(clock, things), hands: Change<Instrument | null>[] = [], keys: Change<Tag | null>[] = [];
    things.forEach((t, i) => {
      if (t.name !== 'attributes') return;
      const to = named(t.inner), k = tagsOf(t.inner, 'key');
      if (to) hands.push({ place: places[i], to });
      if (k.length) keys.push({ place: places[i], to: k[k.length - 1] });
    });
    const [firstHand, firstKey]: [Instrument | null, Tag | null] = [hand, key];
    let was = moveOf(firstHand);
    const out = putFor(text, things, (t, i) => {
      if (t.name === 'backup' || t.name === 'forward') return t.text;
      const m = moveOf(inForce(hands, firstHand, places[i])), k = inForce(keys, firstKey, places[i]);
      if (t.name === 'attributes') {
        const own = tagsOf(t.inner, 'part-clef')[0];
        if (own) clef = own.inner;
        const changes = m.by !== was.by || m.letters !== was.letters;
        was = m;
        const said = keys.some((c) => Math.abs(c.place.at - places[i].at) < 1e-6);
        const its = putFor(t.text, tagsOf(t.text, 'key', 'clef'), (x) => {
          if (x.name === 'key') return signed(x, m);
          if (clef && m.by) return x.open.replace(/\/>$/, '>') + clef + '</clef>';
          // A saxophone at concert pitch may be in the bass clef: its own page is an octave or two up, in the treble.
          return m.by >= 12 && inner(x.inner, 'sign') === 'F' ? `${x.open}<sign>G</sign><line>2</line></clef>` : x.text;
        });
        return withInstrument(changes && !said && k ? putKey(its, signed(k, m)) : its);
      }
      if (!m.by) return t.text;
      // The letters of the key in force: a key past six sharps got its other name.
      const now = { by: m.by, letters: k ? signature(number(inner(k.inner, 'fifths')) ?? 0, m).letters : m.letters };
      if (t.name === 'harmony') return harmony(t, now);
      // The accidental is said again by the engraver, for the new key.
      return putFor(t.text, tagsOf(t.text, 'pitch', 'accidental'), (x) => (x.name === 'pitch' ? pitch(x, now) : ''));
    });
    hand = atTheEnd(hands, firstHand);
    key = atTheEnd(keys, firstKey);
    return out;
  });
}

/** A key as this player reads it. */
function signed(k: Tag, m: Move): string {
  const fifths = number(inner(k.inner, 'fifths'));
  if (!m.by || fifths === null) return k.text;
  const bare = without(k.text, 'cancel', 'key-octave');
  return putFor(bare, tagsOf(bare, 'fifths'), () => `<fifths>${signature(fifths, m).fifths}</fifths>`);
}

/** <for-part> says how its part is written: it is written that way now. */
const withInstrument = (measure: string) =>
  putFor(measure, tagsOf(measure, 'for-part'), (f) => { const t = tagsOf(f.inner, 'part-transpose')[0]; return t && !/<transpose[\s>]/.test(measure) ? `<transpose>${t.inner}</transpose>` : ''; });

/** A key among a measure's attributes: after the divisions, before the rest. */
function putKey(measure: string, key: string): string {
  const a = tagsOf(measure, 'attributes')[0];
  if (!a) return measure;
  const d = tagsOf(a.inner, 'divisions')[0];
  const at = a.from + a.open.length + (d?.to ?? 0);
  return measure.slice(0, at) + key + measure.slice(at);
}
