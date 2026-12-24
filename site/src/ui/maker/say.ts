/**
 * What a tool says over its bar, where the finger is. It goes after a while.
 * After a file or a copy it can hold one button after the words, the way to a
 * card that isn't on the screen (invite.ts): then it stays 12 seconds, as long
 * as the keyboard or the mouse is on it, and goes with the next thing done.
 */
const PLAIN = 8000, WITH_BUTTON = 12000, AGAIN = 1500;
const FIELD = 'input,textarea,select';

export type Bubble = ReturnType<typeof openBubble>;

export function openBubble(root: HTMLElement) {
  const box = root.querySelector<HTMLElement>('[data-say]')!;
  let hush = 0, over = false, way: HTMLButtonElement | null = null;

  /** `ms` 0: it stays, there is something to do about it. */
  const say = (msg: string, ms = PLAIN) => {
    clearTimeout(hush);
    // The keyboard was on the button that goes: it stays by the bar.
    const lost = !!way && document.activeElement === way;
    way = null;
    box.textContent = msg;
    if (lost) root.querySelector<HTMLElement>('.pm-dock .btn')?.focus({ preventScroll: true });
    if (ms) hush = window.setTimeout(() => { box.textContent = ''; }, ms);
  };
  /** Somebody is on it, with the keyboard or the mouse. */
  const held = () => over || (!!way && document.activeElement === way);
  const drop = () => { if (way) say(''); };
  const rest = (ms: number) => { clearTimeout(hush); hush = window.setTimeout(() => (held() ? rest(AGAIN) : drop()), ms); };

  /** The field somebody is in, under the bubble. */
  const onField = () => {
    const f = document.activeElement;
    if (!f || !root.contains(f) || !f.matches(FIELD)) return false;
    const a = f.getBoundingClientRect(), b = box.getBoundingClientRect();
    return a.top < b.bottom && a.bottom > b.top && a.left < b.right && a.right > b.left;
  };

  /** One button after what was just said. False when it would sit on the field in use: then the words stay alone, as they were. */
  const offer = (words: string, go: () => void) => {
    const b = document.createElement('button'), space = document.createTextNode(' ');
    b.type = 'button';
    b.setAttribute('data-next-see', '');
    b.textContent = words;
    b.addEventListener('click', go);
    box.append(space, b);
    if (onField()) { b.remove(); space.remove(); return false; }
    way = b;
    rest(WITH_BUTTON);
    return true;
  };

  box.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') over = true; });
  box.addEventListener('pointerleave', () => { over = false; });
  // The next thing done, before the tool answers it: another button, a field, a letter.
  root.addEventListener('click', (e) => { const x = e.target as Element; if (!box.contains(x) && x.closest('button,a,summary')) drop(); }, true);
  root.addEventListener('focusin', (e) => { if ((e.target as Element).matches(FIELD)) drop(); });
  root.addEventListener('input', drop, true);

  return { say, offer, drop, held, onField };
}
