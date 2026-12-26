import React from 'react';

/** My pencil is in hand on this song page: a tap on the page writes, so nothing on it answers with something else. */
export const PencilInHand = React.createContext(false);
export const usePencilInHand = (): boolean => React.useContext(PencilInHand);
