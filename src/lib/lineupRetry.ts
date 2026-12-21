/**
 * Try again for a lineup that did not save with its gig or rehearsal (Dec 20
 * feedback 78): the lineup first, then what follows it (the invites).
 */
export interface LineupRetry {
  eventId: string;
  /** The lineup this try again writes. */
  ours: { user_id: string; role?: string | null }[];
  /** What was on the server when the save failed (null: it could not be read). A new event: nothing. */
  before: { user_id: string; role?: string | null }[] | null;
  /** When `before` could not be read: the people the server should still have (ids only). */
  expected?: string[];
  /** Writes the lineup. True once saved. */
  write: () => Promise<boolean>;
  /** Once saved: the invites, then the page reloads its members. */
  after: () => Promise<void>;
}

export function lineupRetry({ write, after }: LineupRetry): () => Promise<boolean> {
  return async () => {
    if (!(await write())) return false;
    await after();
    return true;
  };
}
