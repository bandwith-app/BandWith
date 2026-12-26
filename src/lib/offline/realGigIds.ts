/**
 * A gig made here, by the id it has once it is created: what waits on it may still have the one from
 * before. On its own, so the queue can set it as it loads, whoever loads first.
 */
let real = (id: string): string => id;
export const realGigId = (id: string): string => real(id);
export const setRealGigIds = (fn: (id: string) => string): void => { real = fn; };
