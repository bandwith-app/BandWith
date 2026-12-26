import { isChordToken } from '@/lib/lyrics';

/** A chord as typed ("Cmaj7", "F#m") in the chart's own spelling ("C^7", "F#-"). null: not a chord. */
export function toToken(x: string): string | null {
  const c = x.replace(/♭/g, 'b').replace(/♯/g, '#');
  if (c === '%' || c === 'N.C.') return c;
  if (!isChordToken(c)) return null;
  const [, root, q, bass = ''] = c.match(/^([A-G][b#]?)(.*?)(\/[A-G][b#]?)?$/)!;
  return root + q.replace(/^(?:min|m(?!aj)|-)\(?(?:maj7|M7)\)?/, '-^7').replace(/^(?:maj7|M7)/, '^7').replace(/^maj/, '^').replace(/^(?:m7b5|min7b5|ø7?)/, 'h7').replace(/^(?:dim|°)/, 'o').replace(/^(?:min|m)/, '-') + bass;
}
