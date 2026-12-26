let pad: CanvasRenderingContext2D | null | undefined;
/** How wide words are when my pencil writes them. */
export const widthOf = (px: number) => (text: string) => {
  try {
    pad ??= document.createElement('canvas').getContext('2d');
  } catch {
    pad = null;
  }
  if (!pad?.measureText) return Math.ceil(text.length * px * 0.55);
  pad.font = `italic 600 ${px}px ${getComputedStyle(document.body).fontFamily}`;
  return Math.ceil(pad.measureText(text).width) + 2;
};
