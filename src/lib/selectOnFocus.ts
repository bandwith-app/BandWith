// Tapping into a field that already holds a value selects the whole value, so
// typing replaces it instead of adding to it (owner, Dec 15: "this should work
// for the whole app"). One document-level handler, installed once in main.tsx,
// covers every <input> the app renders, with no change to each screen.
//
// Only a tap or click selects: focus moved by code (a field refocused after a
// chip is added) keeps its caret, and so does a second tap inside a field that
// is already focused, so the user can still place the caret to fix one letter.
//
// Never selected: passwords, textareas, contenteditable, read-only/disabled
// fields, and any field that opts out with data-select-on-focus="off" on itself
// or an ancestor (the chat composer, for one).

const SELECTABLE = new Set(['text', 'number', 'email', 'tel', 'url', 'search', '']);
const TAP_WINDOW_MS = 1000;
const MOUSEUP_WINDOW_MS = 800;

let installed = false;

function wantsSelect(el: EventTarget | null): el is HTMLInputElement {
  if (!(el instanceof HTMLInputElement)) return false;
  const type = (el.getAttribute('type') || '').toLowerCase();
  if (!SELECTABLE.has(type)) return false;
  if (el.readOnly || el.disabled) return false;
  if (el.value === '') return false;
  if (el.closest('[data-select-on-focus="off"]')) return false;
  return true;
}

function selectAll(el: HTMLInputElement) {
  try {
    el.select();
  } catch {
    /* some WebViews refuse select() on a number field mid-layout */
  }
  // iOS WKWebView keeps a caret after select() on some versions; a range of the
  // whole value sticks. Number and email fields have no range API (it throws).
  if (hasRange(el)) {
    try {
      el.setSelectionRange(0, el.value.length);
    } catch {
      /* not a text-like field */
    }
  }
}

function hasRange(el: HTMLInputElement) {
  return el.type !== 'number' && el.type !== 'email';
}

function collapsed(el: HTMLInputElement) {
  try {
    return el.selectionStart !== null && el.selectionStart === el.selectionEnd;
  } catch {
    return false;
  }
}

export function installSelectOnFocus() {
  if (installed || typeof document === 'undefined') return;
  installed = true;

  let tapTarget: EventTarget | null = null;
  let tapAt = 0;
  const onDown = (e: Event) => {
    tapTarget = e.target;
    tapAt = Date.now();
  };
  // pointerdown first; touchstart/mousedown for WebViews without pointer events.
  document.addEventListener('pointerdown', onDown, true);
  document.addEventListener('touchstart', onDown, { capture: true, passive: true });
  document.addEventListener('mousedown', onDown, true);

  const tapped = (el: HTMLInputElement) => {
    if (Date.now() - tapAt > TAP_WINDOW_MS) return false;
    if (tapTarget === el) return true;
    // A tap on the field's <label> focuses it too.
    return tapTarget instanceof Element && tapTarget.closest('label')?.control === el;
  };

  document.addEventListener(
    'focusin',
    e => {
      const el = e.target;
      if (!wantsSelect(el) || !tapped(el)) return;
      tapTarget = null;
      const valueAtFocus = el.value;
      const focusedAt = Date.now();

      // The mouseup that ends this tap would collapse the selection to a caret
      // (Chrome, Android WebView, desktop Safari): cancel that one only.
      const onUp = (up: Event) => {
        el.removeEventListener('mouseup', onUp);
        if (Date.now() - focusedAt <= MOUSEUP_WINDOW_MS) up.preventDefault();
      };
      el.addEventListener('mouseup', onUp);
      setTimeout(() => el.removeEventListener('mouseup', onUp), MOUSEUP_WINDOW_MS);

      const stillOurs = () => document.activeElement === el && el.value === valueAtFocus;
      // Deferred: the browser places its caret after focus, on the same tap.
      setTimeout(() => {
        if (!stillOurs()) return;
        selectAll(el);
        // A WebView that places its caret late gets one more try.
        setTimeout(() => {
          if (stillOurs() && hasRange(el) && collapsed(el)) selectAll(el);
        }, 60);
      }, 0);
    },
    true,
  );
}
