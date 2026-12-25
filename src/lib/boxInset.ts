/**
 * How far in from its sides a text box draws its letters, with no padding set:
 * 3 px on older iOS, nothing on newer ones and everywhere else. No style says
 * it, so it is measured: the narrowest box that keeps a line whole.
 */
let known: number | null = null;
export function boxInset(): number {
  if (known !== null) return known;
  if (typeof document === 'undefined' || !document.body) return 0;
  const box = document.createElement('textarea');
  box.setAttribute('aria-hidden', 'true');
  box.tabIndex = -1;
  box.style.cssText =
    'position:absolute;left:0;top:0;visibility:hidden;pointer-events:none;box-sizing:content-box;margin:0;padding:0;border:0;height:10px;min-height:0;overflow:hidden;appearance:none;-webkit-appearance:none;font:20px/30px sans-serif;letter-spacing:0;white-space:pre-wrap;word-break:break-all';
  const line = document.createElement('span');
  line.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;font:20px/30px sans-serif;letter-spacing:0;white-space:pre';
  line.textContent = box.value = 'HHHHHHHH';
  document.body.append(box, line);
  const width = line.getBoundingClientRect().width;
  let out = 0;
  for (; out < 5; out++) {
    box.style.width = `${width + out * 2 + 0.3}px`;
    if (box.scrollHeight < 45) break;
  }
  box.remove();
  line.remove();
  known = out < 5 ? out : 0;
  return known;
}
