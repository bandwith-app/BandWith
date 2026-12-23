/** Where the 3D pads may start in a wide hero, in pixels from its left edge. They stay clear of the
 *  headline and, when it reaches further, of the text and buttons under it: in Italian at about
 *  1250 px the lead ran under the pads. `reserve` is for heroes that keep the whole text column free. */
export const padsLeft = (width: number, headRight: number, textRight: number, reserve = 0) =>
  Math.max(headRight + width * 0.035, textRight + width * 0.012, reserve ? reserve + width * 0.035 : 0);
