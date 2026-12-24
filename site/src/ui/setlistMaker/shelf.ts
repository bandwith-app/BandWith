/** The setlists kept in this browser (maker/shelf.ts says how). */
import { shelf } from '../maker/shelf';
import { decode, type Show } from './model';

export const SHELF = 'bw-setlists';
export const SHARED = 'bw-setlist-shared';
export const setlists = shelf<Show>(SHELF, decode);
