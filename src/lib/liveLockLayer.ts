/**
 * What is drawn by Live (its sheets and layers on <body> included) stays usable while Live is locked
 * (lib/liveLock.ts): everything else is put out of reach (lib/liveLockWall.ts). Portals keep React's
 * context, so a sheet knows it is Live's without being told.
 */
import { createContext, useContext } from 'react';

export const LiveLayerContext = createContext(false);

/** Spread on the root of a layer that may be drawn on <body>. */
export const LOCK_OK = { 'data-bw-lock-ok': '' } as const;
const NONE = {} as { 'data-bw-lock-ok'?: string };
export const useLockOk = (): { 'data-bw-lock-ok'?: string } => (useContext(LiveLayerContext) ? LOCK_OK : NONE);
