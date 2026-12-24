/**
 * What a tool says over its bar, where the finger is. It goes after a while.
 * After a file or a copy it can hold one button after the words, the way to a
 * card that isn't on the screen (invite.ts): then it stays 12 seconds, as long
 * as the keyboard or the mouse is on it, and goes with the next thing done.
 * It never lies on what the card has to be read and pressed for: it goes to the
 * other side of the bar, over the card, or is only heard.
 */
const PLAIN = 8000, WITH_BUTTON = 12000, AGAIN = 1500, GAP = 8;
const FIELD = 'input,textarea,select';

export type Bubble = ReturnType<typeof openBubble>;

export function openBubble(root: HTMLElement) {
  const box = root.querySelector<HTMLElement>('[data-say]')!;
  /** `until`: when the words go, had they no button. */
  let hush = 0, until = Infinity, over = false, acts = 0, last = '';
  let way: HTMLButtonElement | null = null, space: Text | null = null;
  /** What it keeps off, title first; none without a card on the page. */
  let clear = (): Element[] => [];

  const lies = (on: Element | null) => {
    if (!on) return false;
    const a = on.getBoundingClientRect(), b = box.getBoundingClientRect();
    return a.top < b.bottom && a.bottom > b.top && a.left < b.right && a.right > b.left;
  };
  const move = (right: boolean, up = 0) => { box.style.left = right ? 'auto' : ''; box.style.right = right ? '0' : ''; box.style.translate = up ? `0 ${up}px` : ''; };
  /** Where it can be read without covering the card; `lift`: over the card too. Out of sight, but heard, when there is no such place. */
  const place = (lift = true) => {
    box.classList.remove('vh');
    move(false);
    const off = clear(), bad = () => off.some(lies);
    if (!box.textContent || !bad()) return;
    move(true);
    if (!bad()) return;
    move(false);
    if (lift || held()) {
      const top = off[0].closest('[data-next]')!.getBoundingClientRect().top, up = top - GAP - box.getBoundingClientRect().bottom;
      move(false, up);
      if (!bad() && box.getBoundingClientRect().top >= (document.querySelector('.nav')?.getBoundingClientRect().bottom ?? 0)) return;
      move(false);
    }
    // The field to copy from is in it, or the keyboard is on its button: that stays in sight.
    if (!box.contains(document.activeElement)) box.classList.add('vh');
  };

  /** `ms` 0: it stays, there is something to do about it. */
  const say = (msg: string, ms = PLAIN) => {
    clearTimeout(hush);
    // The keyboard was on the button that goes: it stays by the bar.
    const lost = !!way && document.activeElement === way;
    way = space = null;
    box.textContent = last = msg;
    if (lost) root.querySelector<HTMLElement>('.pm-dock .btn')?.focus({ preventScroll: true });
    until = ms ? Date.now() + ms : Infinity;
    if (msg && ms) hush = window.setTimeout(() => say(''), ms);
    place();
  };
  /** Somebody is on it, with the keyboard or the mouse. */
  const held = () => over || box.contains(document.activeElement);
  /** All of it goes, if it has the button. */
  const drop = () => { if (way) say(''); };
  /** Only the button goes: the words keep the time they have without it. */
  const words = () => {
    if (!way) return;
    way.remove(); space?.remove();
    way = space = null;
    clearTimeout(hush);
    const left = until - Date.now();
    if (left <= 0) say(''); else { if (left < Infinity) hush = window.setTimeout(() => say(''), left); place(); }
  };
  const rest = (ms: number) => { clearTimeout(hush); hush = window.setTimeout(() => (held() ? rest(AGAIN) : drop()), ms); };

  /** The field somebody is in, under the bubble. */
  const onField = () => {
    const f = document.activeElement;
    return !!f && root.contains(f) && f.matches(FIELD) && !box.classList.contains('vh') && lies(f);
  };

  /** One button after what was just said. False when it would sit on the field in use, or nowhere: then the words stay alone, as they were. */
  const offer = (text: string, go: () => void) => {
    words();
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('data-next-see', '');
    b.textContent = text;
    b.addEventListener('click', go);
    way = b; space = document.createTextNode(' ');
    box.append(space, b);
    place();
    if (onField() || box.classList.contains('vh')) { words(); return false; }
    rest(WITH_BUTTON);
    return true;
  };

  let due = 0;
  const again = (e: Event) => { if (box.textContent) due ||= requestAnimationFrame(() => { due = 0; place(e.type === 'resize'); }); };
  addEventListener('scroll', again, { passive: true, capture: true });
  addEventListener('resize', again);
  box.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') over = true; });
  box.addEventListener('pointerleave', () => { over = false; });
  // The next thing done, before the tool answers it: another button takes all of it, a field or a letter only the button.
  root.addEventListener('click', (e) => { const x = e.target as Element; if (!box.contains(x) && x.closest('button,a,summary')) { acts++; drop(); } }, true);
  box.addEventListener('focusin', () => place());
  root.addEventListener('focusin', (e) => { if (!box.contains(e.target as Element) && (e.target as Element).matches(FIELD)) { acts++; words(); } });
  root.addEventListener('input', () => { acts++; words(); }, true);

  return {
    say, offer, drop, words, held, onField, place,
    /** The words on it now, without the button's, and how many things were done in the tool so far: the same number means nobody did anything since. */
    get said() { return last; },
    get acts() { return acts; },
    get offered() { return !!way; },
    keepOff: (f: () => Element[]) => { clear = f; },
  };
}
