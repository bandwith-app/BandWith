import React from 'react';

/** What else a member writes, in the place of the song's details. */
export interface SuggestNotes {
  /** A note for everyone's song, with the rest or alone. */
  note: string;
  setNote: (note: string) => void;
  /** To the admins only. */
  message: string;
  setMessage: (message: string) => void;
  /** Goes to that message: what a suggestion can't carry (who sings a line) is asked for in it. */
  toMessage?: () => void;
}

/**
 * The editor open on a suggestion: a member writes it on the song as an admin
 * does, and it goes to the admins, never on the band's song; or an admin
 * corrects it before saying yes. What a suggestion can't carry (colors, styles,
 * shapes, files, signs with no chart to be on) has no tool here.
 */
export interface Suggesting {
  /** A member's own; an admin's review has the words and the chart only. */
  details?: SuggestNotes;
  /** Under the title: what this is. */
  under: string;
  /** The one lime button: whole, and as it is on a phone. */
  act: { label: string; short: string; icon: React.ReactNode };
  /** Something was brought in from a file, or pasted. */
  added: string;
  /** The band's song has a chart: it can be changed, not taken away. */
  hasChart: boolean;
  /** The draft brought back is over a song the band changed since, in the same place. */
  behind: boolean;
}

const Context = React.createContext<Suggesting | null>(null);
export const SuggestingProvider = Context.Provider;
/** Null: the editor saves what is written. */
export const useSuggesting = (): Suggesting | null => React.useContext(Context);
