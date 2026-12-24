/** The plots kept in this browser (maker/shelf.ts says how). */
import { shelf } from '../maker/shelf';
import { decode, type PlotSheet } from './model';

export { ROOM, type Box, type Kept } from '../maker/shelf';
export const SHELF = 'bw-stage-plots';
export const SHARED = 'bw-stage-plot-shared';
export const plots = shelf<PlotSheet>(SHELF, decode);
export const { kept, keep, drop, open } = plots;
