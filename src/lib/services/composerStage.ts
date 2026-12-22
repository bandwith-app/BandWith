/**
 * Rider & stage set in the iPad gig composer (Figma iPad · 04 "New gig"),
 * saved once the gig exists: the stage (092) and, when asked, the rider
 * document linked to the gig (Contracts & docs), as on the gig's Rider &
 * stage tab.
 */
import { getLocale, t } from '@/lib/i18n';
import { errorFrom } from '@/lib/offline/networkErrors';
import { supabase } from '@/lib/supabase';
import type { StageData } from '../stagePlot';
import { saveEventStage } from './eventStage';
import { getBandTerms } from './bandStage';
import { createContract, standardTerms } from './contracts';
import type { StageUnits } from '../stageUnits';

export interface ComposerStagePayload {
  stage: StageData | null;
  createRider: boolean;
}

/** Reads the composer's payload from the create-gig data (`_stage`, `_createRider`). */
export function composerStageOf(data: { _stage?: unknown; _createRider?: unknown }): ComposerStagePayload | null {
  const stage = data._stage && typeof data._stage === 'object' ? (data._stage as StageData) : null;
  const createRider = data._createRider === true;
  return stage || createRider ? { stage, createRider } : null;
}

/**
 * Saves what the composer set. Returns the first error, or null.
 * What saved is taken off the payload, so trying again with it saves only
 * the rest (a second rider was made otherwise).
 */
export async function persistComposerStage(
  eventId: string,
  bandId: string,
  payload: ComposerStagePayload,
  gig: { title: string; date?: string; venue?: string; stageUnits?: StageUnits },
  /** Try again: what was made by hand since stays, no second one. */
  options: { onlyIfNone?: boolean } = {},
): Promise<Error | null> {
  let failed: Error | null = null;
  if (payload.stage) {
    const { error } = options.onlyIfNone
      ? await saveEventStage(eventId, bandId, payload.stage, options)
      : await saveEventStage(eventId, bandId, payload.stage);
    if (error) failed = error;
    else payload.stage = null;
  }
  if (payload.createRider && options.onlyIfNone) {
    const { data, error } = await supabase.from('contracts').select('id').eq('event_id', eventId).eq('type', 'rider').limit(1);
    if (error) return failed ?? errorFrom(error);
    if (Array.isArray(data) && data.length > 0) payload.createRider = false;
  }
  if (payload.createRider) {
    // The band's own hospitality & notes when its rider has them (plan R6).
    const terms = (await getBandTerms(bandId).catch(() => null))?.data;
    const { error } = await createContract({
      bandId,
      type: 'rider',
      title: t('Technical rider · {event}', { event: gig.title }),
      clientName: gig.venue || gig.title,
      eventName: gig.title,
      eventDate: gig.date,
      content: terms || standardTerms('rider', getLocale(), gig.stageUnits ?? 'metric'),
      eventId,
    });
    if (!error) payload.createRider = false;
    else if (!failed) failed = error;
  }
  return failed;
}
