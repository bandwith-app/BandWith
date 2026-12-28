/**
 * The shapes of a stage plot, with nothing to import: src/lib/stagePlot.ts hands them on to the app, and the website's
 * stage plot maker reads them through src/lib/stageLayout.ts.
 */
export type PlotItemKind = 'player' | 'wedge' | 'speaker' | 'di' | ExtraKind;

/**
 * What a venue acts on (plan R4, migration 206): a drum riser, a power drop,
 * a mic stand, an in-ear pack. Drawn and edited like the other items, but
 * stored in event_stage.plot_extras (keyed by plot id), never in `plots`:
 * the apps already installed rebuild `plots` with the kinds they know and
 * would turn a riser into a musician; they never write plot_extras.
 */
export type ExtraKind = 'riser' | 'power' | 'stand' | 'iem';
export const EXTRA_KINDS: readonly ExtraKind[] = ['riser', 'power', 'stand', 'iem'];
export const isExtraKind = (k: PlotItemKind): k is ExtraKind => (EXTRA_KINDS as readonly string[]).includes(k);

export interface PlotItem {
  id: string;
  kind: PlotItemKind;
  /** Two letters, "DR", "VX": drawn by the apps before the icons, and read out. */
  code?: string;
  /** Caption under it: "Drums", "Double bass". */
  label?: string;
  /** 0 = left, 1 = right, seen from the audience side (stage left on the right). */
  x: number;
  /** 0 = back of the stage, 1 = front (the audience is below). */
  y: number;
  /** Highlighted (lead vocal). */
  lead?: boolean;
  /** Instrument key of a player added from a preset ('drums', 'bass'…, src/lib/instruments.ts). */
  instrument?: string;
  /** Sings, whatever they play: has a monitor wherever they stand (src/lib/stageLayout.ts). */
  sings?: boolean;
  /** Wedge: the musician it is for (a player's id); it moves along with them. */
  of?: string;
  /**
   * Riser: size and height in meters (shown in the band's units). A musician, a wedge or the PA: the room they
   * take, when it isn't the usual one (roomOf in src/lib/stageLayout.ts).
   */
  widthM?: number;
  depthM?: number;
  heightM?: number;
  /** Power drop: outlets and the circuit's amps. */
  count?: number;
  amps?: number;
}

export interface StagePlot {
  id: string;
  name: string;
  widthM?: number | null;
  depthM?: number | null;
  items: PlotItem[];
}

export type InputKind = 'mic' | 'di';

export interface InputChannel {
  id: string;
  source: string;
  /** Mic model or "DI". */
  mic: string;
  kind: InputKind;
  /** Who plays it (first name). */
  who: string;
  /** The plot item it was made for: removing the item removes its channels. */
  itemId?: string;
  /**
   * Built from the lineup (lineupKey) and not touched since: "<key>:<index>/<count>".
   * Editing the channel drops it; "<key>:-" marks a list kept after the lineup changed.
   */
  auto?: string;
}
