/** decodeURIComponent that never throws: a stray "%" (".../100%.mp3") gives the text as it is. */
export function safeDecode(v: string): string {
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}
