/** The calculator of /guides/transpose-a-song/: two keys and some chords. The names come from content/keys.ts. Nothing is stored or sent. */
import { MAJORS, MINORS, isMinor, keyPc, pretty, transposePieces, unreadIn } from '../content/keys';

export function initKeyCalc(root: ParentNode = document) {
  const form = root.querySelector<HTMLFormElement>('form[data-keys]');
  if (!form) return;
  const from = form.querySelector<HTMLSelectElement>('[name=from]')!, to = form.querySelector<HTMLSelectElement>('[name=to]')!, text = form.querySelector<HTMLTextAreaElement>('[name=chords]')!;
  const out = (k: string) => form.querySelector<HTMLElement>(`[data-out="${k}"]`)!;
  const say = (k: string, v: string) => { if (out(k).textContent !== v) out(k).textContent = v; };
  /** A minor song goes to a minor key: the list follows, and the distance stays. */
  const list = (up: number) => {
    const keys = isMinor(from.value) ? MINORS : MAJORS;
    if (to.options[0]?.value !== keys[0]) to.replaceChildren(...keys.map((k) => { const o = to.ownerDocument.createElement('option'); o.value = k; o.textContent = pretty(k); return o; }));
    to.value = keys.find((k) => keyPc(k) === (keyPc(from.value) + up) % 12)!;
  };
  const distance = (a: string, b: string) => (keyPc(b) - keyPc(a) + 12) % 12;
  const show = () => {
    const up = distance(from.value, to.value);
    const pieces = transposePieces(text.value, from.value, up);
    // What isn't a chord we can read is marked where it stands, and named under the result.
    out('chords').replaceChildren(...pieces.map((p) => {
      if (!p.unread) return out('chords').ownerDocument.createTextNode(p.text);
      const u = out('chords').ownerDocument.createElement('u');
      u.textContent = p.text;
      return u;
    }));
    const unread = unreadIn(pieces);
    out('unread').textContent = unread.join('  ');
    out('unread').closest<HTMLElement>('[data-row]')!.hidden = !unread.length;
    say('up', String(up));
    say('down', String((12 - up) % 12));
    say('capo', String(up));
    // Past the seventh fret the shapes are too small to play.
    out('capo').closest<HTMLElement>('[data-row]')!.hidden = up === 0 || up > 7;
  };
  let old = from.value;
  from.addEventListener('change', () => {
    if (isMinor(from.value) !== isMinor(old)) list(distance(old, to.value));
    old = from.value;
    show();
  });
  to.addEventListener('change', show);
  text.addEventListener('input', show);
  form.addEventListener('submit', (e) => e.preventDefault());
  // A browser that brings back what was chosen can leave a minor song with the major list.
  if (isMinor(from.value) !== isMinor(to.value)) list(distance(from.value, to.value));
  show();
}
