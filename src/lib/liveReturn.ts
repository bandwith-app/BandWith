/**
 * Live opened from somewhere else than the gig's page: what Exit Live goes back to. `was` is what was open then
 * (null: nothing), `live` the gig played. A repeating event is one id with many dates: the date is part of both.
 */
export interface OpenGig {
  eventId: string;
  date: string | null;
}

export const backFromLive = (was: OpenGig | null, live: OpenGig): 'close' | 'stay' | OpenGig => {
  if (was === null) return 'close';
  return was.eventId === live.eventId && was.date === live.date ? 'stay' : was;
};
