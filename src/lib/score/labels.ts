/** Chord names as BandWith writes them, for the engraver: a score and a chart spell the same chord the same way. */
import { chordLabel } from '../ireal';
import { KIND } from '../musicxml';
import { toToken } from '../songPage/chordToken';
import { putFor, tagsOf } from './tags';
import { decode } from '../xmlData';

/** Engraver's chord kind (the MusicXML kind without hyphens) → what follows the root ("m7", "maj7"). */
export function engraverChordNames(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [kind, quality] of KIND) {
    const label = chordLabel(`C${quality}`).slice(1);
    if (label) out[kind.replace(/-/g, '')] = label;
  }
  return out;
}

/** Its ready-made names that are not ours: "7sus4" is "7sus" on a chart. */
export const engraverRenames = (): Record<string, string> => ({ '7sus4': chordLabel('C7sus').slice(1), mi69: 'm69' });

// A chord it has no name for ("7♭9" in one word, "sus2add13") it draws as the root alone: another chord. Named here,
// one number each, written as a degree of a kind no file has.
const NAMED: string[] = [];
const FIRST = 100;
export const OWN_KIND = '<kind>Tristan</kind>';
export function ownDegree(name: string): string {
  if (!NAMED.includes(name)) NAMED.push(name);
  return `<degree><degree-value>${FIRST + NAMED.indexOf(name)}</degree-value><degree-alter>0</degree-alter><degree-type>add</degree-type></degree>`;
}
const ownChordNames = (kind: number) => NAMED.map((alternateName, i) => ({ alternateName, chordKind: kind, degrees: { adds: [String(FIRST + i)], alts: [], subs: [] } }));

/** A file's chords of kind "other": the name it gives them is what is read, on any screen a score is drawn. */
export function namedChords(xml: string): string {
  if (!/<kind[^<>]*>\s*other\s*</.test(xml)) return xml;
  return putFor(xml, tagsOf(xml, 'harmony'), (h) => {
    const kind = tagsOf(h.text, 'kind')[0];
    if (!kind || kind.inner.trim() !== 'other') return h.text;
    const said = decode(kind.open.match(/\stext\s*=\s*(?:"([^"]*)"|'([^']*)')/)?.slice(1).find((x) => x !== undefined) ?? '').trim();
    if (!said) return h.text;
    const token = toToken(`C${said}`);
    const rest = putFor(h.text, tagsOf(h.text, 'kind', 'degree'), (x) => (x.text === kind.text ? OWN_KIND : ''));
    return rest.replace(/<\/harmony\s*>$/, `${ownDegree(token ? chordLabel(token).slice(1) : said)}</harmony>`);
  });
}

interface Engraver { ChordSymbolEnum: unknown }
interface Rules {
  resetChordAccidentalTexts?: (texts: never, unicode: boolean) => void;
  ChordAccidentalTexts: unknown;
  ChordSymbolLabelTexts: { setValue: (kind: number, text: string) => unknown };
  CustomChords: unknown;
}
/** Every chord name we know, given to the engraver. Before the file is read. */
export function teachChords(lib: Engraver, rules: Rules): void {
  rules.resetChordAccidentalTexts?.(rules.ChordAccidentalTexts as never, true);
  const kinds = lib.ChordSymbolEnum as Record<string, number>;
  for (const [name, text] of Object.entries(engraverChordNames())) {
    if (typeof kinds[name] === 'number') rules.ChordSymbolLabelTexts.setValue(kinds[name], text);
  }
  const renames = engraverRenames();
  const theirs = (rules.CustomChords ?? []) as { alternateName: string }[];
  for (const c of theirs) c.alternateName = renames[c.alternateName] ?? c.alternateName;
  rules.CustomChords = [...theirs, ...ownChordNames(kinds.Tristan)];
}
