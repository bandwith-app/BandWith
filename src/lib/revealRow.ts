/**
 * A row that has just lit up is seen whole: its own list moves by what is missing, and nothing else does (not the
 * page, as scrollIntoView would). What is pinned over the list's top or foot counts as covering it.
 */
export function revealRow(row: HTMLElement) {
  let list = row.parentElement;
  while (list && !(/(auto|scroll)/.test(getComputedStyle(list).overflowY) && list.scrollHeight > list.clientHeight)) list = list.parentElement;
  if (!list) return;
  const at = row.getBoundingClientRect();
  const box = list.getBoundingClientRect();
  let top = Math.max(box.top, 0);
  let bottom = Math.min(box.bottom, window.innerHeight);
  list.querySelectorAll<HTMLElement>('.bw-hub-head, .bw-sticky-cta').forEach((pinned) => {
    const p = pinned.getBoundingClientRect();
    if (!p.height) return;
    if (pinned.classList.contains('bw-sticky-cta')) bottom = Math.min(bottom, p.top);
    else top = Math.max(top, p.bottom);
  });
  // A row taller than the room starts at the top of it.
  const by = at.top < top ? at.top - top : at.bottom > bottom ? Math.min(at.bottom - bottom, at.top - top) : 0;
  if (by) list.scrollTop += by;
}
