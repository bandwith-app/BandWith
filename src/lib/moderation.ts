import { supabase } from '@/lib/supabase';

/**
 * Reporting and blocking (App Store guideline 1.2, migration 314). Any screen
 * opens the one sheet for it with `openReport` / `openBlock`; ModerationHost
 * shows it.
 */
export type ReportKind = 'message' | 'band_file' | 'rehearsal_note' | 'song_suggestion' | 'person';
export type ReportReason = 'spam' | 'harassment' | 'sexual_violent' | 'other';

export interface Person {
  id: string;
  name: string;
}

export interface ReportTarget {
  kind: ReportKind;
  id: string;
  /** Who wrote or sent it; none for a former member. */
  person?: Person | null;
}

/** Where a block is made: we are told of it (314), with the band or the chat. */
export type BlockFrom = { from: 'card'; bandId: string } | { from: 'chat'; chatId: string };

export type ModerationRequest = { report: ReportTarget } | { block: Person; where?: BlockFrom };
const EVENT = 'bw:moderation';

export const openReport = (report: ReportTarget) => window.dispatchEvent(new CustomEvent<ModerationRequest>(EVENT, { detail: { report } }));
export const openBlock = (block: Person, where?: BlockFrom) => window.dispatchEvent(new CustomEvent<ModerationRequest>(EVENT, { detail: { block, where } }));

export function onModeration(cb: (r: ModerationRequest) => void): () => void {
  const h = (e: Event) => cb((e as CustomEvent<ModerationRequest>).detail);
  window.addEventListener(EVENT, h);
  return () => window.removeEventListener(EVENT, h);
}

/**
 * Sends a report. The server copies what is reported from its own row.
 * `reportId` is the app's: sent again after a lost answer, it is one report.
 */
export async function sendReport(reportId: string, target: ReportTarget, reason: ReportReason, note: string, block: boolean): Promise<{ blocked: boolean }> {
  const { data, error } = await supabase.rpc('bw_report_content', {
    p_id: reportId,
    p_kind: target.kind,
    p_content_id: target.id,
    p_reason: reason,
    p_note: note.trim() || null,
    p_block: block,
  });
  if (error) throw error;
  return { blocked: !!(data as { blocked?: boolean } | null)?.blocked };
}
