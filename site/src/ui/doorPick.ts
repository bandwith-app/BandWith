import { doorOrder, type Door } from '../core/device';

/**
 * Get page: the device picker above the doors. The inline script already put
 * the guessed device's door first; a pick here does the same for the device
 * the visitor names (the guess can be wrong: a desktop browser asking for a
 * phone, an iPad that says Mac). Without this script the picks are plain
 * links to each door.
 */
export function initDoorPick(scrollTo: (el: HTMLElement) => void) {
  const nav = document.querySelector<HTMLElement>('[data-door-pick]');
  const grid = document.querySelector<HTMLElement>('[data-doors]');
  if (!nav || !grid) return;
  const picks = Array.from(nav.querySelectorAll<HTMLAnchorElement>('[data-pick]'));
  picks.forEach((a) => a.addEventListener('click', (e) => {
    const d = a.dataset.pick as Door;
    e.preventDefault();
    orderDoors(grid, doorOrder(d));
    picks.forEach((p) => (p === a ? p.setAttribute('aria-current', 'true') : p.removeAttribute('aria-current')));
    const first = grid.querySelector<HTMLElement>('.gdoor');
    if (first) {
      scrollTo(first);
      first.querySelector<HTMLElement>('.gdoor__btn')?.focus({ preventScroll: true });
    }
  }));
}

/** Puts the doors in this order and hands "Door 01, 02, 03" out again; the trust line stays where it was. */
export function orderDoors(grid: HTMLElement, ids: Door[]) {
  const numbers = Array.from(grid.querySelectorAll('[data-door-no]')).map((n) => n.textContent);
  const trust = grid.querySelector('[data-trust]');
  const trustAfterFirst = !!trust && trust.previousElementSibling?.classList.contains('gdoor') && trust.nextElementSibling?.classList.contains('gdoor');
  ids.forEach((id, i) => {
    const door = document.getElementById(id);
    if (!door || door.parentNode !== grid) return;
    grid.appendChild(door);
    const n = door.querySelector('[data-door-no]');
    if (n && numbers[i] != null) n.textContent = numbers[i];
  });
  if (trust) {
    const second = grid.querySelectorAll('.gdoor')[1];
    if (trustAfterFirst && second) grid.insertBefore(trust, second);
    else grid.appendChild(trust);
  }
}
