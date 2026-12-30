import { supabase } from '../supabase';
import { englishWhen } from '@/lib/noticeText';
import { lockedInRepeat, repeatNoticeText, type PollRepeat } from '@/lib/pollRepeat';
import { keepPollSongs, lockedInMessage } from '@/lib/pollSongsRetry';
import { createEvent } from './events';
import { inviteRehearsalSubs, linkPollToGig, listGigSubsForRehearsal, readPollGig } from './rehearsalSubs';
import { openRehearsalTell, readPollCalledOff, rehearsalWhen } from '@/lib/rehearsalTell';
import { createSetlist, deleteSetlist } from './songs';
import { createBulkNotifications } from './notifications';
import { personName } from '@/lib/personName';
import { t } from '@/lib/i18n';
import { builtinText } from '@/lib/i18n/builtins';
import { pollNotifyTargets } from '@/lib/pollPermissions';
import { isPollSurelyOver } from '@/lib/pollDates';
import { isSurelyOver } from '@/lib/gigTiming';
import { isProposalExpired } from '@/lib/proposalExpiry';
import { inviteRowId } from '@/lib/inviteIds';
import { dropLockedInNotice, keepLockedInNotice, leaveLockedInNotice, lockedInMade } from '@/lib/offline/lockedInNotice';
import { dropPollNotice, keepPollNotice, leavePollNotice } from '@/lib/offline/pollNotice';
import { isNoAnswer, isOfflineError } from '@/lib/offline/networkErrors';
import { saveQueuedLineup, tellNobodyTold } from '@/lib/offline/queuedInvite';
import type { LineupRow } from './eventMemberMoney';
import { newUuid } from '@/lib/uuid';
import { showAppToast, type AppToast } from '@/lib/appToast';
import { mergeRecurrenceRule } from '@/lib/recurrenceSkips';
import { withSeriesEnd, type SeriesEnd } from '@/lib/seriesEnds';
import { syncEventTasks, withTaskClientIds, type EventTaskDraft } from './eventTasks';
import { throwIfRehearsalOff } from '@/lib/rehearsalRefusal';
import { putUnsavedPart } from '@/lib/unsavedEventParts';
import { accountEpoch, deviceAccount } from '@/lib/deviceAccount';

export interface RehearsalPollOption {
  id: string;
  poll_id: string;
  proposed_date: string; // YYYY-MM-DD
  start_time: string; // e.g. "19:00"
  end_time?: string | null; // e.g. "22:00"
  created_at: string;
  // Computed / joined
  votes?: RehearsalPollVote[];
  vote_count?: number;
  has_voted?: boolean;
}

export interface RehearsalPollVote {
  id: string;
  poll_id: string;
  option_id: string;
  user_id: string;
  created_at: string;
  profile?: {
    id: string;
    full_name?: string | null;
    avatar_url?: string | null;
    email?: string | null;
  } | null;
}

export interface RehearsalPoll {
  id: string;
  band_id: string;
  created_by: string;
  creator_role: 'admin' | 'member';
  title: string;
  notes?: string | null;
  status: 'proposed' | 'polling' | 'confirmed' | 'cancelled' | 'expired';
  confirmed_event_id?: string | null;
  created_at: string;
  updated_at: string;
  // Joined
  options: RehearsalPollOption[];
  creator_profile?: {
    id: string;
    full_name?: string | null;
    avatar_url?: string | null;
    email?: string | null;
  } | null;
  preferred_days?: string[];
  total_members_count?: number;
  /** 097: rehearsal place, room cost and focus songs set in the poll. */
  location?: string | null;
  /** The room's total: admins only (bw_rehearsal_poll_costs, 114). */
  room_cost?: number | string | null;
  /** Each person's share of the room cost, for everyone who sees the poll (114). */
  room_cost_share?: number | null;
  focus_song_ids?: string[] | null;
  /** 058: the day members should vote by. */
  vote_by?: string | null;
  /** 098: members asked to vote (empty = everyone) and the vote-by time. */
  invited_user_ids?: string[] | null;
  vote_by_time?: string | null;
  /**
   * When voting closes, as the database enforces it (creator's time zone,
   * bw_poll_vote_deadlines, 195): an absolute ISO time, null without a
   * deadline, undefined when not loaded (older database).
   */
  vote_deadline?: string | null;
  /** 288: the to-dos and the repeat it takes to the rehearsal (pollRepeat.ts says the repeat). */
  carry?: PollCarry | null;
  /** 102: members who answered "None of these work", with their profile. */
  unavailable?: { user_id: string; profile?: RehearsalPollVote['profile'] }[];
  /** The viewer answered "None of these work" (102). */
  declined_all?: boolean;
}

/** Members who answered the poll: a vote for a date, or "None of these work" (102). */
export const pollAnsweredCount = (poll: Pick<RehearsalPoll, 'options' | 'unavailable'>): number => {
  const answered = new Set<string>();
  (poll.options || []).forEach((o) => o.votes?.forEach((v) => answered.add(v.user_id)));
  (poll.unavailable || []).forEach((u) => answered.add(u.user_id));
  return answered.size;
};

/**
 * rehearsal_polls columns the app reads directly: every column except
 * room_cost, which comes from bw_rehearsal_poll_costs() (114), so step 2
 * (119) can revoke it. New columns go here and in 119's GRANT.
 */
export const POLL_COLUMNS =
  'id, band_id, created_by, creator_role, title, notes, status, confirmed_event_id, created_at, updated_at, vote_by, location, focus_song_ids, invited_user_ids, vote_by_time';

/** Database before the RPC: read the column directly, as before. */
const isMissingRpc = (err: { code?: string; message?: string } | null | undefined): boolean =>
  !!err && (err.code === 'PGRST202' || err.code === '42883' || /could not find the function/i.test(err.message || ''));

export interface PollCost {
  poll_id: string;
  /** Admins only; null for members. */
  room_cost: number | null;
  /** Per-person share, null without a cost. */
  cost_share: number | null;
}

const toNumber = (v: unknown): number | null => (v == null || v === '' ? null : Number(v));

/**
 * Room cost of these polls: the total for the band's admins, each person's
 * share for everyone (bw_rehearsal_poll_costs, 114). Before 114 the total is
 * read from the table and the share worked out here.
 */
export async function getPollCosts(
  polls: { id: string; invited_user_ids?: string[] | null }[],
  fallbackMembers = 1,
): Promise<Map<string, PollCost>> {
  const out = new Map<string, PollCost>();
  const ids = [...new Set(polls.map((p) => p.id).filter(Boolean))];
  if (ids.length === 0) return out;
  try {
    const res = await supabase.rpc('bw_rehearsal_poll_costs', { p_poll_ids: ids });
    const { data, error } = res ?? { data: null, error: null };
    if (error && isMissingRpc(error)) {
      const legacy = await supabase.from('rehearsal_polls').select('id, room_cost').in('id', ids);
      for (const r of (legacy?.data || []) as { id: string; room_cost: unknown }[]) {
        const total = toNumber(r.room_cost);
        const poll = polls.find((p) => p.id === r.id);
        const n = Math.max(1, pollInvitees(poll || {})?.length || fallbackMembers);
        out.set(r.id, {
          poll_id: r.id,
          room_cost: total,
          cost_share: total && total > 0 ? Math.round((total / n) * 100) / 100 : null,
        });
      }
      return out;
    }
    if (error) {
      console.warn('Failed to load the poll room cost:', error);
      return out;
    }
    for (const r of (Array.isArray(data) ? data : []) as { poll_id: string; room_cost: unknown; cost_share: unknown }[]) {
      out.set(r.poll_id, { poll_id: r.poll_id, room_cost: toNumber(r.room_cost), cost_share: toNumber(r.cost_share) });
    }
  } catch (err) {
    console.warn('Failed to load the poll room cost:', err);
  }
  return out;
}

/**
 * When voting closes (117): the database's own deadline when loaded
 * (vote_deadline, 195: vote_by at vote_by_time in the creator's time zone,
 * audit 05 #11), else vote_by at vote_by_time (end of that day without a
 * time) in this device's time zone. Null when the poll has no deadline.
 */
export const pollVoteDeadline = (
  poll: { vote_by?: string | null; vote_by_time?: string | null; vote_deadline?: string | null } | null | undefined,
): Date | null => {
  if (poll && poll.vote_deadline !== undefined) {
    if (poll.vote_deadline === null) return null;
    const at = new Date(poll.vote_deadline);
    if (!isNaN(at.getTime())) return at;
  }
  const day = String(poll?.vote_by || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const time = String(poll?.vote_by_time || '').slice(0, 5);
  const d = new Date(`${day}T${/^\d{2}:\d{2}$/.test(time) ? `${time}:00` : '23:59:59'}`);
  return isNaN(d.getTime()) ? null : d;
};

/** The vote-by deadline has passed: votes can no longer change (117). */
export const isPollVotingClosed = (
  poll: { vote_by?: string | null; vote_by_time?: string | null; vote_deadline?: string | null } | null | undefined,
  now: Date = new Date(),
): boolean => {
  const deadline = pollVoteDeadline(poll);
  return !!deadline && now.getTime() > deadline.getTime();
};

/**
 * The deadline each poll's votes are checked against on the server (195).
 * Empty map on an older database or a failed request: the app then reads
 * vote_by / vote_by_time itself, as before.
 */
export async function getPollVoteDeadlines(pollIds: string[]): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  const ids = [...new Set(pollIds.filter(Boolean))];
  if (ids.length === 0) return out;
  try {
    const res = await supabase.rpc('bw_poll_vote_deadlines', { p_poll_ids: ids });
    const { data, error } = res ?? { data: null, error: null };
    if (error) {
      if (!isMissingRpc(error)) console.warn('Failed to load the poll deadlines:', error);
      return out;
    }
    for (const r of (Array.isArray(data) ? data : []) as { poll_id: string; vote_deadline: string | null }[]) {
      out.set(r.poll_id, r.vote_deadline ?? null);
    }
  } catch (err) {
    console.warn('Failed to load the poll deadlines:', err);
  }
  return out;
}

/** Table for "None of these work" answers (migration 102). */
const UNAVAILABLE_TABLE = 'rehearsal_poll_unavailable';

/** The database is before 102: the table is not there yet. */
const isMissingTable = (err: { code?: string; message?: string } | null | undefined): boolean =>
  !!err && (err.code === '42P01' || err.code === 'PGRST205' || /could not find the table|does not exist/i.test(err.message || ''));

/** The poll's invited members, or null when every member is asked (098). */
export const pollInvitees = (poll: { invited_user_ids?: string[] | null }): string[] | null =>
  Array.isArray(poll.invited_user_ids) && poll.invited_user_ids.length > 0 ? poll.invited_user_ids : null;

/**
 * Whether the viewer sees a poll: a poll with an invite list (098) is for
 * those members, its creator and the band's admins (any admin may lock it in
 * or delete it).
 */
export const canSeePoll = (
  poll: { invited_user_ids?: string[] | null; created_by?: string | null },
  userId: string | null | undefined,
  viewerIsAdmin = false,
): boolean => {
  const invited = pollInvitees(poll);
  return !invited || !userId || viewerIsAdmin || poll.created_by === userId || invited.includes(userId);
};

export interface ProposalEligibility {
  canPropose: boolean;
  nextAvailableDate: Date | null;
  daysRemaining?: number;
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * 1. Check if a band member is eligible to propose a rehearsal (max 1 per 7 days).
 * Admins are always eligible.
 */
export const checkMemberProposalEligibility = async (
  bandId: string,
  userId: string
): Promise<ProposalEligibility> => {
  try {
    // 1. Check if user is an admin of the band
    const { data: memberRole, error: roleError } = await supabase
      .from('band_members')
      .select('role')
      .eq('band_id', bandId)
      .eq('user_id', userId)
      .maybeSingle();

    if (roleError) throw roleError;
    if (memberRole?.role === 'admin') {
      return { canPropose: true, nextAvailableDate: null };
    }

    // 2. Query latest proposal submitted by this user in this band
    const { data: latestProposal, error: pollError } = await supabase
      .from('rehearsal_polls')
      .select('id, created_at')
      .eq('band_id', bandId)
      .eq('created_by', userId)
      .eq('creator_role', 'member')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (pollError) throw pollError;

    if (!latestProposal) {
      return { canPropose: true, nextAvailableDate: null };
    }

    const proposalTime = new Date(latestProposal.created_at).getTime();
    const now = Date.now();
    const elapsed = now - proposalTime;

    if (elapsed < SEVEN_DAYS_MS) {
      const nextAvailableDate = new Date(proposalTime + SEVEN_DAYS_MS);
      const daysRemaining = Math.max(1, Math.ceil((nextAvailableDate.getTime() - now) / (24 * 60 * 60 * 1000)));
      return { canPropose: false, nextAvailableDate, daysRemaining };
    }

    return { canPropose: true, nextAvailableDate: null };
  } catch (err) {
    console.error('Error checking proposal eligibility:', err);
    // On unexpected error, default to allowed to avoid hard-locking UI
    return { canPropose: true, nextAvailableDate: null };
  }
};

/**
 * Notices that could not be written (Dec 20 feedback 272): what was saved
 * stays saved, the screen says the band (or the admin) wasn't told, and
 * "Send it again" writes the same notices again.
 */
export interface UnsentNotices {
  /** Writes the notices again: true once they are stored. */
  retry: () => Promise<boolean>;
}

/**
 * Saved, nobody told, and the screen closes (a rehearsal locked in): the
 * app toast says so, with Send it again (Dec 20 feedback 272).
 */
export const offerToTellAgain = (unsent: UnsentNotices, message: string): void => {
  showAppToast(message, 'error', {
    label: t('Send it again'),
    onClick: async () => {
      if (await unsent.retry().catch(() => false)) showAppToast(t('The band is told.'), 'success');
      else offerToTellAgain(unsent, message);
    },
  });
};

/**
 * After a lock-in, one toast that says all of it: what was not saved (119:
 * the songs, the poll's link), nobody told, with Send it again (272), or both.
 * `done` only when everything went. `open`: the rehearsal's page, where what was not saved
 * is tried again: the toast that says "Open it" has the button that does.
 */
export const sayLockedIn = (
  { unsaved, unsent }: { unsaved?: { songs: number; link: boolean; tasks?: number; subs?: boolean }; unsent?: UnsentNotices | null },
  done: string,
  onShowToast?: (message: string, type: 'success' | 'error' | 'info', action?: AppToast['action']) => void,
  open?: () => void,
): void => {
  const missing = !!unsaved && (unsaved.songs > 0 || unsaved.link || !!unsaved.tasks || !!unsaved.subs);
  const said = lockedInMessage(unsaved);
  if (unsent) {
    offerToTellAgain(unsent, missing ? `${said.text} ${t('The band wasn’t told.')}` : t('Rehearsal scheduled. The band wasn’t told.'));
  } else if (missing) {
    const again = !!unsaved && (unsaved.songs > 0 || !!unsaved.tasks || !!unsaved.subs);
    if (open && again) onShowToast?.(said.text, said.type, { label: t('Open', { context: 'verb' }), onClick: open });
    else onShowToast?.(said.text, said.type);
  }
  else onShowToast?.(done, 'success');
};

const sendNotices = async (
  payload: Parameters<typeof createBulkNotifications>[0],
): Promise<UnsentNotices | null> => {
  const send = async () => {
    const { error } = await createBulkNotifications(payload, { sendPush: true });
    if (error) console.warn('Failed to send notifications:', error);
    return !error;
  };
  return (await send()) ? null : { retry: send };
};

/**
 * 2. Member creates a rehearsal proposal.
 * Inserts with status='proposed', creator_role='member'.
 * Notifies ONLY band admins.
 */
export const createMemberRehearsalProposal = async ({
  bandId,
  userId,
  title,
  notes,
  preferredDays = [],
}: {
  bandId: string;
  userId: string;
  title: string;
  notes?: string;
  preferredDays?: string[];
}): Promise<{ data: RehearsalPoll | null; error: Error | null; unsent?: UnsentNotices }> => {
  try {
    // Format notes with preferred days metadata if provided
    let combinedNotes = notes?.trim() || '';
    if (preferredDays && preferredDays.length > 0) {
      const daysHeader = `[Preferred Days: ${preferredDays.join(', ')}]`;
      combinedNotes = combinedNotes ? `${daysHeader}\n\n${combinedNotes}` : daysHeader;
    }

    const { data: newPoll, error: insertError } = await supabase
      .from('rehearsal_polls')
      .insert({
        band_id: bandId,
        created_by: userId,
        creator_role: 'member',
        title: title.trim() || 'Rehearsal Proposal',
        notes: combinedNotes || null,
        status: 'proposed',
      })
      .select(POLL_COLUMNS)
      .single();

    if (insertError) throw insertError;

    // Get creator name for notification
    const { data: creatorProfile } = await supabase
      .from('profiles')
      .select('full_name, email')
      .eq('id', userId)
      .maybeSingle();

    const creatorName = personName(creatorProfile, 'A band member');

    // Tells the band's admins. A notice that fails never undoes the
    // proposal: the form says the admin wasn't told and sends it again,
    // reading the admins again (Dec 20 feedback 272).
    const notifyAdmins = async (): Promise<boolean> => {
      const { data: admins, error: adminError } = await supabase
        .from('band_members')
        .select('user_id')
        .eq('band_id', bandId)
        .eq('role', 'admin')
        .eq('is_active', true);
      if (adminError) {
        console.warn('Failed to read the band admins:', adminError);
        return false;
      }
      // Deduplicate admin IDs (in case of duplicate member rows in DB)
      const rawAdminIds = Array.from(
        new Set(((admins ?? []) as { user_id: string }[]).map((a) => a.user_id).filter(Boolean))
      );
      // If there are other admins, notify them; if proposer is the only admin, notify them once
      const otherAdmins = rawAdminIds.filter((id) => id !== userId);
      const targetAdminIds = otherAdmins.length > 0 ? otherAdmins : rawAdminIds;
      if (targetAdminIds.length === 0) return true;
      const notifications = targetAdminIds.map((adminId: string) => ({
        user_id: adminId,
        band_id: bandId,
        type: 'rehearsal_proposal' as const,
        title: 'New Rehearsal Proposal',
        body: `${creatorName} proposed: "${newPoll.title}". Set up an availability poll to schedule it!`,
        data: {
          poll_id: newPoll.id,
          band_id: bandId,
          type: 'rehearsal_proposal',
          preferred_days: preferredDays,
        },
      }));
      return !(await sendNotices(notifications));
    };
    const unsent: UnsentNotices | null = (await notifyAdmins()) ? null : { retry: notifyAdmins };

    return {
      data: {
        ...newPoll,
        options: [],
        preferred_days: preferredDays,
      },
      error: null,
      ...(unsent ? { unsent } : {}),
    };
  } catch (error: any) {
    console.error('Failed to create rehearsal proposal:', error);
    return { data: null, error };
  }
};

/**
 * What "New rehearsal" set that a poll has no column for (Dec 20 feedback 104,
 * rehearsal_polls.carry, migration 288): the to-dos and the repeat with its
 * end. Stored with the published poll, put back on the rehearsal when the
 * date is locked in.
 */
export interface PollCarry {
  /** `assignedTo`: the first one, for older builds. */
  tasks?: { title: string; dueOffset?: number; dueDate?: string | null; assignedTo?: string | null; assigneeIds?: string[]; required?: boolean; notes?: string | null }[];
  recurrence?: 'weekly' | 'biweekly' | 'monthly' | 'custom';
  seriesEnd?: SeriesEnd;
}

/**
 * The poll's carry; null when it has none (or the database is before 288). A
 * read that fails throws: never a rehearsal without its to-dos and repeat in
 * silence.
 */
async function readPollCarry(pollId: string): Promise<PollCarry | null> {
  const { data, error } = await supabase.from('rehearsal_polls').select('carry').eq('id', pollId).maybeSingle();
  if (error) {
    const code = (error as { code?: string }).code;
    if (code === '42703' || code === 'PGRST204') return null;
    throw error;
  }
  const carry = (data as { carry?: unknown } | null)?.carry;
  return carry && typeof carry === 'object' && !Array.isArray(carry) ? (carry as PollCarry) : null;
}

/** The carry of several polls, for what the poll says ("Repeats every week"). Not read: the poll without it. */
async function readPollCarries(pollIds: string[]): Promise<Map<string, PollCarry>> {
  const out = new Map<string, PollCarry>();
  const { data, error } = await supabase.from('rehearsal_polls').select('id, carry').in('id', pollIds);
  if (error) {
    const code = (error as { code?: string }).code;
    if (code !== '42703' && code !== 'PGRST204') console.warn('Failed to read what the polls carry:', error);
    return out;
  }
  for (const row of (data || []) as { id: string; carry?: unknown }[]) {
    if (row.carry && typeof row.carry === 'object' && !Array.isArray(row.carry)) out.set(row.id, row.carry as PollCarry);
  }
  return out;
}

/** Another admin published (or declined) this proposal while the form was open. */
export const POLL_ALREADY_PUBLISHED = 'poll_already_published';
const alreadyPublishedError = (status?: string | null) =>
  Object.assign(
    new Error(
      status && status !== 'polling' && status !== 'confirmed'
        ? // Declined, expired or cancelled: it never became a poll (Claude #297 round 3).
          t('This proposal is no longer open. Close and reopen it to see where it stands.')
        : t('Another admin already turned this proposal into a poll. Close and reopen it to see the votes.'),
    ),
    { code: POLL_ALREADY_PUBLISHED },
  );

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Slot = { proposed_date: string; start_time: string; end_time?: string | null };
const slotKey = (o: { proposed_date?: unknown; start_time?: unknown; end_time?: unknown }) =>
  `${String(o.proposed_date ?? '').slice(0, 10)}|${String(o.start_time ?? '').slice(0, 5)}|${o.end_time ? String(o.end_time).slice(0, 5) : ''}`;

/** A new id for one publish request (kept by the form for its retries). */
export const newPublishRequestId = (): string => newUuid();

/**
 * This device's "publish attempted" marker for a database before 195: the
 * request id and the proposal's own suggestions, written before the status
 * change. Only a retry of that same request may finish the publish.
 */
type PublishMarker = { clientId: string; suggestionIds: string[] };
const markerKey = (pollId: string) => `bw-poll-publish:${pollId}`;
function readMarker(pollId: string): PublishMarker | null {
  try {
    const raw = localStorage.getItem(markerKey(pollId));
    const m = raw ? (JSON.parse(raw) as PublishMarker) : null;
    return m && typeof m.clientId === 'string' && Array.isArray(m.suggestionIds) ? m : null;
  } catch {
    return null;
  }
}
function writeMarker(pollId: string, m: PublishMarker | null) {
  try {
    if (m) localStorage.setItem(markerKey(pollId), JSON.stringify(m));
    else localStorage.removeItem(markerKey(pollId));
  } catch {
    /* no storage: a cut-off publish then reads as "already published" */
  }
}

/**
 * A proposal that is already a poll, seen by a retry on a database before
 * 195 (Codex B4 + Claude, #297 round 3). Only this device's own request
 * (marker with the same id) is finished:
 * - no option yet (cut off after the status change): add them;
 * - only the suggestions it saw before the status change, with no vote
 *   (cut off before it cleared them): clear them, then add the poll's;
 * - exactly the options it sent, none of the suggestions (the answer was
 *   lost): just notify.
 * Anything else, or another request: null ("already published").
 */
async function resumePublish(
  pollId: string,
  slots: Slot[],
  clientId: string,
): Promise<{ band_id?: string; insert: boolean; clear: boolean } | { status: string } | null> {
  const { data: poll } = await supabase
    .from('rehearsal_polls')
    .select('id, band_id, status')
    .eq('id', pollId)
    .maybeSingle();
  const row = poll as { band_id?: string; status?: string } | null;
  if (!row) return null;
  if (row.status !== 'polling') return { status: String(row.status) };
  const marker = readMarker(pollId);
  if (!marker || marker.clientId !== clientId) return null;
  const { data: options, error } = await supabase
    .from('rehearsal_poll_options')
    .select('id, proposed_date, start_time, end_time')
    .eq('poll_id', pollId);
  if (error) return null;
  const list = (options ?? []) as Array<{ id?: string; proposed_date?: string; start_time?: string; end_time?: string | null }>;
  if (list.length === 0) return { band_id: row.band_id, insert: true, clear: false };
  const seen = new Set(marker.suggestionIds);
  if (list.every((o) => o.id && seen.has(o.id))) {
    const { count, error: votesError } = await supabase
      .from('rehearsal_poll_votes')
      .select('id', { count: 'exact', head: true })
      .eq('poll_id', pollId);
    if (votesError || count !== 0) return null;
    return { band_id: row.band_id, insert: true, clear: true };
  }
  const mineOnly = list.every((o) => !o.id || !seen.has(o.id));
  if (mineOnly && list.map(slotKey).sort().join(',') === slots.map(slotKey).sort().join(',')) {
    return { band_id: row.band_id, insert: false, clear: false };
  }
  return null;
}

/**
 * 3. Admin creates a new poll or converts an existing member proposal into a poll.
 * Bulk-inserts candidate time slots into `rehearsal_poll_options`.
 * Notifies ALL band members.
 */
/** A poll being published, kept on the device until its dates are there and the band is asked (pollNotice.ts). */
export interface KeptPoll {
  pollId: string;
  bandId: string;
  adminId: string;
  title: string;
  /** A new poll's dates: saved after it, they may be missing. (A proposal's go with it.) */
  slots?: { proposed_date: string; start_time: string; end_time?: string | null }[];
  forEventId?: string;
}

/** One notice per person and poll, however often it is sent. */
const pollRows = (pollId: string, bandId: string, title: string, to: readonly string[]) =>
  to.map((memberId) => ({
    id: inviteRowId(pollId, memberId, 'poll'),
    user_id: memberId,
    band_id: bandId,
    type: 'rehearsal_poll' as const,
    // The poll's name leads: the pop-up, the notice and the push show the title.
    title: `Vote on "${title}"`,
    body: 'New availability poll. Tap to select your available dates!',
    data: { poll_id: pollId, band_id: bandId, type: 'rehearsal_poll' },
  }));

/**
 * A poll published when the app was closed before the band was asked: its dates saved if they are
 * missing, then whoever is still to answer is asked. Nothing for one closed since, never published,
 * or whose dates have all gone by.
 */
export async function tellPollNow(p: KeptPoll): Promise<{ error: unknown }> {
  const { data, error } = await supabase.from('rehearsal_polls').select('band_id, title, status, invited_user_ids').eq('id', p.pollId).maybeSingle();
  if (error) return { error };
  const poll = data as { band_id: string; title?: string | null; status?: string | null; invited_user_ids?: string[] | null } | null;
  if (!poll || poll.status !== 'polling') return { error: null };
  const read = await supabase.from('rehearsal_poll_options').select('proposed_date').eq('poll_id', p.pollId);
  if (read.error) return { error: read.error };
  let dates = (read.data ?? []) as { proposed_date: string }[];
  if (dates.length === 0) {
    if (!p.slots?.length) return { error: null };
    const { error: saveError } = await supabase.from('rehearsal_poll_options').insert(p.slots.map((s) => ({ ...s, end_time: s.end_time || null, poll_id: p.pollId })));
    if (saveError) return { error: saveError };
    dates = p.slots;
  }
  const over = isPollSurelyOver({ band_id: poll.band_id, options: dates });
  if (!over && p.forEventId) {
    const { error: linkError } = await linkPollToGig(p.pollId, p.forEventId);
    if (linkError) return { error: linkError };
  }
  const [members, votes, out] = await Promise.all([
    supabase.from('band_members').select('user_id').eq('band_id', poll.band_id).eq('is_active', true),
    supabase.from('rehearsal_poll_votes').select('user_id').eq('poll_id', p.pollId),
    supabase.from('rehearsal_poll_unavailable').select('user_id').eq('poll_id', p.pollId),
  ]);
  const failed = members.error || votes.error || (out.error && !isMissingTable(out.error) ? out.error : null);
  if (failed) return { error: failed };
  const answered = new Set([...(votes.data ?? []), ...(out.data ?? [])].map((r) => (r as { user_id: string }).user_id));
  const to = pollNotifyTargets((members.data ?? []).map((m) => (m as { user_id: string }).user_id), poll.invited_user_ids ?? [], p.adminId).filter((id) => !answered.has(id));
  if (to.length === 0) return { error: null };
  if (over) {
    tellNobodyTold(poll.title || p.title);
    return { error: null };
  }
  return createBulkNotifications(pollRows(p.pollId, poll.band_id, poll.title || p.title, to), { sendPush: true });
}

/** The poll is published but its notices could not be sent (Codex #297 B2). */
const notifyFailedError = (): Error =>
  Object.assign(new Error(t("The poll is published, but the band couldn't be notified. Try again.")), { code: 'poll_notify_failed' });

export const createOrPublishAdminPoll = async ({
  pollId,
  bandId,
  adminId,
  title,
  notes,
  timeSlots,
  voteBy,
  location,
  roomCost,
  focusSongIds,
  invitedUserIds,
  voteByTime,
  carry,
  forEventId,
  clientId,
}: {
  pollId?: string;
  /** The publish request's id: the form keeps one per opening, so its own retry is recognised (Codex #297 round 3). */
  clientId?: string;
  /** 285: the gig the rehearsal prepares; its booked subs are asked for dates too. */
  forEventId?: string | null;
  bandId: string;
  adminId: string;
  title: string;
  notes?: string;
  /** rehearsal_polls.vote_by (058): the day members should vote by. Left out when not given. */
  voteBy?: string | null;
  /** 097 (iPad composer): place, room cost and focus songs. Left out when not given. */
  location?: string | null;
  roomCost?: number | null;
  focusSongIds?: string[];
  /** 098: members asked to vote; empty = everyone. The admin is always added. */
  invitedUserIds?: string[];
  voteByTime?: string | null;
  /** 288: the to-dos and the repeat set in New rehearsal, kept for the lock-in. Left out when none. */
  carry?: PollCarry | null;
  timeSlots: Array<{ proposed_date: string; start_time: string; end_time?: string | null }>;
}): Promise<{ data: RehearsalPoll | null; error: Error | null }> => {
  /** Kept on the device, from before it is published until the band is asked (pollNotice.ts). */
  let keptId: string | null = null;
  const noSignal = (e: unknown) => isOfflineError(e) || isNoAnswer(e);
  try {
    if (!timeSlots || timeSlots.length === 0) {
      throw new Error('At least one date/time option is required to publish a poll.');
    }

    let activePollId = pollId;
    const invitees =
      invitedUserIds && invitedUserIds.length > 0 ? Array.from(new Set([...invitedUserIds, adminId])) : [];
    const details = {
      ...(location !== undefined ? { location: location?.trim() || null } : {}),
      ...(roomCost !== undefined ? { room_cost: roomCost != null && roomCost > 0 ? roomCost : null } : {}),
      ...(focusSongIds !== undefined ? { focus_song_ids: focusSongIds } : {}),
      ...(invitedUserIds !== undefined ? { invited_user_ids: invitees } : {}),
      ...(voteByTime !== undefined ? { vote_by_time: voteBy && voteByTime ? voteByTime : null } : {}),
      ...(carry ? { carry } : {}),
    };

    /** The band whose members are told: a proposal's own band, never the selected one (audit 05 #1). */
    let notifyBandId = bandId;
    /** Options already saved with the poll (one-step publish). */
    let optionsSaved = false;
    /**
     * Who is told: the invite list stored with the poll (empty = the band).
     * A publish that leaves invitedUserIds out keeps the stored list, so
     * the form's value alone could tell uninvited members (Claude #297 r5).
     */
    let storedInvitees: string[] | null = invitedUserIds !== undefined ? invitees : null;

    const newId = clientId && UUID_RE.test(clientId) ? clientId : newUuid();
    const keptPollId = pollId ?? newId;
    await keepPollNotice({
      pollId: keptPollId,
      bandId,
      adminId,
      title,
      ...(pollId ? {} : { slots: timeSlots.map((s) => ({ proposed_date: s.proposed_date, start_time: s.start_time, end_time: s.end_time || null })) }),
      ...(forEventId ? { forEventId } : {}),
    });
    keptId = keptPollId;

    if (pollId) {
      // Converting a member's proposal: one transaction, only while it is
      // still a proposal, so a second admin's stale form never deletes the
      // options members voted on (195, audit 05 #8).
      const fields = {
        title: title.trim() || t('Rehearsal'),
        notes: notes?.trim() || null,
        ...(voteBy !== undefined ? { vote_by: voteBy || null } : {}),
        ...details,
      };
      const requestId = clientId || newPublishRequestId();
      const res = await supabase.rpc('bw_publish_rehearsal_proposal', {
        p_poll_id: pollId,
        p_fields: fields,
        p_options: timeSlots.map((slot) => ({
          proposed_date: slot.proposed_date,
          start_time: slot.start_time,
          end_time: slot.end_time || null,
        })),
        p_client_id: requestId,
      });
      if (res?.error && !isMissingRpc(res.error)) throw res.error;
      const out = (res?.error ? null : res?.data) as { published?: boolean; band_id?: string; status?: string; invited_user_ids?: unknown } | null;
      if (out && typeof out.published === 'boolean') {
        // published: this request did it (replayed: its answer was lost,
        // the database knows its id). Not published: another request did,
        // or the proposal was declined; nothing is sent (Codex #297 round 3).
        if (!out.published) throw alreadyPublishedError(out.status);
        if (out.band_id) notifyBandId = out.band_id;
        if (Array.isArray(out.invited_user_ids)) storedInvitees = out.invited_user_ids.filter((u): u is string => typeof u === 'string');
        optionsSaved = true;
      } else {
        // Database before 195: the step-by-step publish, still only while it
        // is a proposal. This device notes the request and the suggestions
        // it saw first, so only its own retry finishes a cut-off try.
        // An earlier try of this same request changed the status: only then may it be finished.
        const triedBefore = readMarker(pollId)?.clientId === requestId;
        if (!triedBefore) {
          const { data: seen } = await supabase.from('rehearsal_poll_options').select('id').eq('poll_id', pollId);
          writeMarker(pollId, { clientId: requestId, suggestionIds: ((seen ?? []) as { id: string }[]).map((o) => o.id) });
        }
        const { data: updated, error: updateError } = await supabase
          .from('rehearsal_polls')
          .update({ ...fields, status: 'polling', updated_at: new Date().toISOString() })
          .eq('id', pollId)
          .eq('status', 'proposed')
          .select('id, band_id');
        if (updateError) throw updateError;
        const row = (Array.isArray(updated) ? updated[0] : updated) as { id: string; band_id?: string } | undefined;
        if (row) {
          if (row.band_id) notifyBandId = row.band_id;
          // Clean up the proposal's own suggestions (nobody votes on a proposal).
          await supabase.from('rehearsal_poll_options').delete().eq('poll_id', pollId);
        } else {
          // Not a proposal any more: finish this admin's own cut-off or
          // lost publish (Codex #297); any other poll: another admin's.
          // This try did not change the status: unless an earlier try of
          // the same request did, someone else published it.
          if (!triedBefore) writeMarker(pollId, null);
          const mine = triedBefore ? await resumePublish(pollId, timeSlots, requestId) : null;
          if (!mine) {
            const { data: now } = await supabase.from('rehearsal_polls').select('status').eq('id', pollId).maybeSingle();
            throw alreadyPublishedError((now as { status?: string } | null)?.status);
          }
          if ('status' in mine) throw alreadyPublishedError(mine.status);
          if (mine.band_id) notifyBandId = mine.band_id;
          if (mine.clear) await supabase.from('rehearsal_poll_options').delete().eq('poll_id', pollId);
          optionsSaved = !mine.insert;
        }
      }
      activePollId = pollId;
    } else {
      // Brand new poll from admin. Its id is the form's request id, so a
      // retry (its notices failed, or the answer was lost) finds it and only
      // finishes the job: no second poll, no second set of options (Codex
      // #297 r7 B4).
      const { data: created, error: createError } = await supabase
        .from('rehearsal_polls')
        .insert({
          id: newId,
          band_id: bandId,
          created_by: adminId,
          creator_role: 'admin',
          title: title.trim() || t('Rehearsal'),
          notes: notes?.trim() || null,
          status: 'polling',
          ...(voteBy !== undefined ? { vote_by: voteBy || null } : {}),
          ...details,
        })
        .select('id')
        .single();

      if (createError) {
        if (String((createError as { code?: unknown }).code) !== '23505') throw createError;
        // Already there: this admin's own poll in this band is a replay.
        const { data: existing, error: readError } = await supabase
          .from('rehearsal_polls')
          .select('id, band_id, created_by, status, invited_user_ids')
          .eq('id', newId)
          .maybeSingle();
        const row = existing as { band_id?: string; created_by?: string; status?: string; invited_user_ids?: unknown } | null;
        if (readError || !row || row.created_by !== adminId || row.band_id !== bandId) throw createError;
        if (row.status !== 'polling') throw alreadyPublishedError(row.status);
        if (Array.isArray(row.invited_user_ids)) storedInvitees = row.invited_user_ids.filter((u): u is string => typeof u === 'string');
        const { data: had, error: optionsReadError } = await supabase.from('rehearsal_poll_options').select('id').eq('poll_id', newId);
        if (optionsReadError) throw optionsReadError;
        optionsSaved = Array.isArray(had) && had.length > 0;
        activePollId = newId;
      } else {
        activePollId = created.id;
      }
    }

    if (!activePollId) throw new Error('Failed to resolve poll ID');

    if (!optionsSaved) {
      // Bulk insert options
      const optionsPayload = timeSlots.map((slot) => ({
        poll_id: activePollId,
        proposed_date: slot.proposed_date,
        start_time: slot.start_time,
        end_time: slot.end_time || null,
      }));

      const { error: optionsError } = await supabase
        .from('rehearsal_poll_options')
        .insert(optionsPayload)
        .select();

      if (optionsError) throw optionsError;
    }

    // The gig it is for (285): its booked subs are asked too, once the dates
    // are there. Refused: said, and Try again finishes this same poll.
    if (forEventId) {
      const { error: linkErr } = await linkPollToGig(activePollId, forEventId);
      if (linkErr) {
        console.warn('Failed to link the poll to its gig:', linkErr);
        return { data: { id: activePollId } as RehearsalPoll, error: Object.assign(new Error(t('The poll is published, but the gig’s subs were not asked. Try again.')), { code: 'poll_notify_failed', subs: true }) };
      }
    }

    // Notify all active band members
    try {
      if (storedInvitees === null) {
        // Before 195, or no answer: the list as stored now. A failed read is
        // never "everyone": the poll may be invite-only, and its title would
        // reach members who are not on it (Codex #297 B2). Only a read that
        // works and finds no list (a poll from before 098) means the band.
        const { data: row, error: readErr } = await supabase.from('rehearsal_polls').select('invited_user_ids').eq('id', activePollId).maybeSingle();
        if (readErr || !row) throw notifyFailedError();
        const list = (row as { invited_user_ids?: unknown }).invited_user_ids;
        if (list != null && !Array.isArray(list)) throw notifyFailedError();
        storedInvitees = Array.isArray(list) ? list.filter((u): u is string => typeof u === 'string') : [];
      }
      const { data: members, error: membersErr } = await supabase
        .from('band_members')
        .select('user_id')
        .eq('band_id', notifyBandId)
        .eq('is_active', true);
      if (membersErr) throw notifyFailedError();

      if (members && members.length > 0) {
        // Only the invited members when the poll has a list (098), never the
        // admin who published it.
        const uniqueMemberIds = pollNotifyTargets(
          members.map((m: { user_id: string }) => m.user_id),
          storedInvitees,
          adminId,
        );

        const notifPayload = pollRows(activePollId, notifyBandId, title, uniqueMemberIds);

        // An error is returned, not thrown (Dec 20 feedback 272): never "published to band!" when nobody was told.
        if (notifPayload.length > 0) {
          const { error: notifyErr } = await createBulkNotifications(notifPayload, { sendPush: true });
          if (notifyErr) {
            console.warn('Failed to send poll notifications:', notifyErr);
            // The signal went: it goes by itself once it is back.
            if (noSignal(notifyErr)) leavePollNotice(activePollId);
            throw notifyFailedError();
          }
        }
      }
    } catch (notifErr) {
      // Published, nobody told: say so and keep this device's marker, so
      // Publish again finishes the job (it notifies, adds nothing).
      if ((notifErr as { code?: string })?.code === 'poll_notify_failed') {
        const { data: published } = await getRehearsalPoll(activePollId);
        return { data: published, error: notifErr as Error };
      }
      console.warn('Failed to send poll notifications:', notifErr);
    }

    // Done: this device has nothing left to finish.
    if (pollId) writeMarker(pollId, null);
    await dropPollNotice(activePollId);
    const { data: fullPoll } = await getRehearsalPoll(activePollId);
    return { data: fullPoll, error: null };
  } catch (error: any) {
    console.error('Failed to create/publish admin poll:', error);
    // Refused: nothing to tell. With no answer it may be published: it stays, and is checked at the next opening.
    if (keptId && !noSignal(error)) await dropPollNotice(keptId);
    return { data: null, error };
  }
};

/**
 * 4. Toggle member vote for a specific option.
 * Multi-option voting is supported.
 */
export const togglePollVote = async (
  pollId: string,
  optionId: string,
  userId: string
): Promise<{ voted: boolean; error: Error | null }> => {
  try {
    // Check if vote currently exists
    const { data: existingVote, error: checkError } = await supabase
      .from('rehearsal_poll_votes')
      .select('id')
      .eq('option_id', optionId)
      .eq('user_id', userId)
      .maybeSingle();

    if (checkError) throw checkError;

    if (existingVote) {
      // Remove vote
      const { error: deleteError } = await supabase
        .from('rehearsal_poll_votes')
        .delete()
        .eq('id', existingVote.id);

      if (deleteError) throw deleteError;
      return { voted: false, error: null };
    } else {
      // Add vote
      const { error: insertError } = await supabase
        .from('rehearsal_poll_votes')
        .insert({
          poll_id: pollId,
          option_id: optionId,
          user_id: userId,
        });

      if (insertError) throw insertError;
      // A date works after all: drop a "None of these work" answer (102).
      const { error: unavailableError } = await supabase
        .from(UNAVAILABLE_TABLE)
        .delete()
        .eq('poll_id', pollId)
        .eq('user_id', userId);
      if (unavailableError && !isMissingTable(unavailableError)) {
        console.warn('Failed to clear the "none work" answer:', unavailableError);
      }
      return { voted: true, error: null };
    }
  } catch (error: any) {
    console.error('Failed to toggle vote:', error);
    return { voted: false, error };
  }
};

/**
 * Sets the member's vote on one option to `voted` (not a toggle), so the same
 * write can be repeated safely: the optimistic vote pads (lib/pollVoteSync)
 * send the state last tapped, whatever the server had. Voting for a date also
 * drops a "None of these work" answer (102).
 */
export const setPollVote = async (
  pollId: string,
  optionId: string,
  userId: string,
  voted: boolean
): Promise<{ error: Error | null }> => {
  try {
    if (!voted) {
      const { error } = await supabase
        .from('rehearsal_poll_votes')
        .delete()
        .eq('option_id', optionId)
        .eq('user_id', userId);
      if (error) throw error;
      return { error: null };
    }
    // "None of these work" goes first: if that fails nothing is written, so
    // the two answers are never both left (no database rule keeps them apart).
    const { error: unavailableError, removed } = await clearPollUnavailable(pollId, userId);
    if (unavailableError) throw unavailableError;
    const { error } = await supabase
      .from('rehearsal_poll_votes')
      .insert({ poll_id: pollId, option_id: optionId, user_id: userId });
    // Already there (UNIQUE option_id, user_id): the vote stands.
    if (error && (error as { code?: string }).code !== '23505') {
      // The vote refused (the poll closed meanwhile, the signal lost): the
      // "None of these work" answer just dropped is put back (best effort).
      if (removed) {
        const { error: restoreError } = await supabase
          .from(UNAVAILABLE_TABLE)
          .upsert({ poll_id: pollId, user_id: userId }, { onConflict: 'poll_id,user_id', ignoreDuplicates: true });
        if (restoreError) console.warn('Failed to restore the "none work" answer:', restoreError);
      }
      throw error;
    }
    return { error: null };
  } catch (error: any) {
    console.error('Failed to set vote:', error);
    return { error };
  }
};

/** Drops the member's "None of these work" answer (102); a no-op before 102. */
export const clearPollUnavailable = async (
  pollId: string,
  userId: string
): Promise<{ error: Error | null; removed: boolean }> => {
  const { data, error } = await supabase
    .from(UNAVAILABLE_TABLE)
    .delete()
    .eq('poll_id', pollId)
    .eq('user_id', userId)
    .select('poll_id');
  if (error && !isMissingTable(error)) return { error: error as unknown as Error, removed: false };
  return { error: null, removed: Array.isArray(data) && data.length > 0 };
};

/**
 * Clear a user's votes on these dates of a poll ("None of these work" toggle).
 */
export const clearUserVotesForPoll = async (
  pollId: string,
  userId: string,
  optionIds: string[]
): Promise<{ error: Error | null }> => {
  if (optionIds.length === 0) return { error: null };
  try {
    const { error } = await supabase
      .from('rehearsal_poll_votes')
      .delete()
      .eq('poll_id', pollId)
      .eq('user_id', userId)
      .in('option_id', optionIds);

    if (error) throw error;
    return { error: null };
  } catch (error: any) {
    console.error('Failed to clear votes:', error);
    return { error };
  }
};

/**
 * "None of these work": clears the member's votes on `optionIds` (the dates
 * still to come: a vote on a passed one stays) and stores the answer, so
 * the admin sees it and it is still there next time (102). `stored` is false
 * on a database before 102, where only the votes are cleared.
 */
export const markPollUnavailable = async (
  pollId: string,
  userId: string,
  optionIds: string[]
): Promise<{ stored: boolean; error: Error | null }> => {
  // Case 274: the answer first, the votes after it. A failure on the way leaves the votes as
  // they were (the answer stored is taken back), never no votes and no answer.
  const { error } = await supabase
    .from(UNAVAILABLE_TABLE)
    .upsert({ poll_id: pollId, user_id: userId }, { onConflict: 'poll_id,user_id', ignoreDuplicates: true });
  const missing = !!error && isMissingTable(error);
  if (error && !missing) {
    console.error('Failed to store "none work":', error);
    return { stored: false, error };
  }
  const { error: clearError } = await clearUserVotesForPoll(pollId, userId, optionIds);
  if (clearError) {
    if (!missing) await clearPollUnavailable(pollId, userId);
    return { stored: false, error: clearError };
  }
  return { stored: !missing, error: null };
};

/**
 * English text of the "rehearsal locked in" notification, with a readable
 * date ("Tue, Nov 24") instead of the stored ISO one. The database rewrites it
 * in the reader's language (090) from the row's data.
 */
export const pollLockedInBody = (date: string, time: string | null | undefined, venue: string, repeat?: PollRepeat | null): string =>
  // The English clock ("at 8 PM", 309), the day alone without a time.
  `Rehearsal locked in for ${englishWhen(date, time)} (${venue}).${repeat ? repeatNoticeText(repeat) : ''}`;

/**
 * The rehearsal a poll becomes keeps the name somebody gave the poll. The ones the app wrote by itself
 * until 2.0.2 name the question, not the evening: they count as none.
 */
function rehearsalName(pollTitle?: string | null): string {
  const title = pollTitle?.trim() ?? '';
  const written = ['Upcoming Rehearsal Availability', t('Upcoming Rehearsal Availability'), 'Rehearsal Availability Poll', t('Rehearsal Availability Poll'), 'Rehearsal Proposal', t('Rehearsal proposal')];
  return title && !written.includes(title) ? title : t('Rehearsal');
}

/** Who is to be told that a poll became a rehearsal, kept on the device until they are (lockedInNotice.ts). */
export interface KeptLockedIn {
  pollId: string;
  bandId: string;
  /** Who locked it in: never told of their own action. */
  adminId: string;
  title?: string;
  /** Who voted, or was asked to, when it was locked in. */
  to: string[];
  /** The rehearsal repeats. */
  repeat?: PollRepeat | null;
  /** The rehearsal, once it is made. */
  eventId?: string;
  /** The id it is made with, chosen before: closed in between, it can be looked for. */
  newId?: string;
  /** Its lineup, saved right after it. */
  lineup?: LineupRow[];
  /** What the poll goes back to if it was never made. */
  was?: string;
}

/** One notice per person and lock-in, whoever sends it and however often. */
const lockedInRows = (p: KeptLockedIn & { eventId: string }, to: readonly string[], when: { date: string; time: string | null | undefined; venue: string }) =>
  to.map((userId) => ({
    id: inviteRowId(p.eventId, userId, `locked:${p.pollId}`),
    user_id: userId,
    band_id: p.bandId,
    type: 'rehearsal_poll_finalized' as const,
    title: 'Rehearsal Confirmed!',
    body: pollLockedInBody(when.date, when.time, when.venue, p.repeat),
    data: {
      event_id: p.eventId,
      poll_id: p.pollId,
      band_id: p.bandId,
      date: when.date,
      time: when.time,
      ...(p.repeat ? { repeat: p.repeat } : {}),
    },
  }));

/**
 * The band told of a rehearsal locked in earlier, when the app was closed (or lost its signal) before
 * they were. As it is now: its day today, only who is still on it, and nothing for one canceled,
 * deleted or gone by, nor when no rehearsal was made.
 */
export async function tellLockedInNow(p: KeptLockedIn): Promise<{ error: unknown }> {
  let eventId = p.eventId;
  if (!eventId) {
    const { data, error } = await supabase.from('rehearsal_polls').select('status, confirmed_event_id').eq('id', p.pollId).maybeSingle();
    if (error) return { error };
    const poll = data as { status?: string | null; confirmed_event_id?: string | null } | null;
    eventId = poll?.confirmed_event_id ?? undefined;
    if (!eventId && p.newId && poll?.status === 'confirmed') {
      const { data: made, error: readError } = await supabase.from('events').select('id').eq('id', p.newId).maybeSingle();
      if (readError) return { error: readError };
      const { error: fixError } = await supabase
        .from('rehearsal_polls')
        .update(made ? { confirmed_event_id: p.newId } : { status: p.was || 'polling' })
        .eq('id', p.pollId)
        .is('confirmed_event_id', null);
      if (fixError) return { error: fixError };
      if (made) eventId = p.newId;
      // Closed, and no rehearsal came of it: it was a dead end. Open again, to lock in.
      else showAppToast(t('Your rehearsal wasn’t created. Try again.'), 'error');
    }
    if (!eventId) return { error: null };
    if (p.lineup) {
      try {
        await saveQueuedLineup(eventId, p.lineup, p.adminId);
      } catch (e) {
        return { error: e };
      }
    }
  }
  const { data: row, error } = await supabase.from('events').select('title, band_id, event_date, start_time, end_time, venue_name, status, is_recurring').eq('id', eventId).maybeSingle();
  if (error) return { error };
  const ev = row as { title?: string | null; band_id?: string | null; event_date: string; start_time?: string | null; end_time?: string | null; venue_name?: string | null; status?: string | null; is_recurring?: boolean | null } | null;
  if (!ev || String(ev.status ?? '').toLowerCase() === 'cancelled') return { error: null };
  const { data: lineup, error: lineupError } = await supabase.from('event_members').select('user_id, status').eq('event_id', eventId);
  if (lineupError) return { error: lineupError };
  // Off it since, or already said no: nothing to tell them.
  const on = new Set(((lineup || []) as { user_id: string; status?: string | null }[]).filter((m) => m.status !== 'declined').map((m) => m.user_id));
  const to = p.to.filter((id) => id !== p.adminId && on.has(id));
  if (to.length === 0) return { error: null };
  if (!ev.is_recurring && isSurelyOver({ date: ev.event_date, start: ev.start_time, end: ev.end_time, band: ev.band_id ?? p.bandId })) {
    tellNobodyTold(ev.title);
    return { error: null };
  }
  const kept = { ...p, eventId, repeat: ev.is_recurring ? p.repeat : null };
  return createBulkNotifications(
    lockedInRows(kept, to, { date: ev.event_date, time: ev.start_time?.slice(0, 5) ?? null, venue: ev.venue_name || builtinText('TBD') }),
    { sendPush: true },
  );
}

/** The poll was locked in (or cancelled) meanwhile, e.g. by another admin. */
export const POLL_CLOSED = 'poll_closed';
const pollClosedError = () =>
  Object.assign(new Error(t('This poll was already locked in or closed.')), { code: POLL_CLOSED });

/**
 * 5. Admin finalizes poll into official rehearsal event.
 * Creates event in `public.events`, populates `public.event_members`,
 * updates poll status='confirmed', and notifies band.
 */
export const finalizePollIntoRehearsal = async ({
  pollId,
  winningOptionId,
  bandId,
  location,
  notes,
  adminId,
}: {
  pollId: string;
  winningOptionId: string;
  bandId: string;
  location?: string;
  notes?: string;
  adminId: string;
}): Promise<{ data: any | null; error: Error | null; unsent?: UnsentNotices; unsaved?: { songs: number; link: boolean; tasks?: number; subs?: boolean } }> => {
  // Whose lock-in it is: what it can't save waits for that account only.
  const account = deviceAccount();
  const epoch = accountEpoch();
  // Kept until the band is told: closed in between, the app tells them when it opens again.
  let kept = false;
  try {
    // 1. Fetch winning option
    const { data: option, error: optError } = await supabase
      .from('rehearsal_poll_options')
      .select('*')
      .eq('id', winningOptionId)
      .single();

    if (optError || !option) throw optError || new Error('Winning option not found');

    // 2. Fetch poll details
    const { data: poll, error: pollError } = await supabase
      .from('rehearsal_polls')
      .select(POLL_COLUMNS)
      .eq('id', pollId)
      .single();

    if (pollError || !poll) throw pollError || new Error('Poll not found');
    if (poll.status === 'confirmed' || poll.status === 'cancelled') throw pollClosedError();

    // 3. Fetch active band members to create rosters
    const { data: bandMembers, error: membersError } = await supabase
      .from('band_members')
      .select('band_id, user_id, role')
      .eq('band_id', bandId)
      .eq('is_active', true);

    if (membersError) throw membersError;

    // Deduplicate members by user_id; only the invited ones when the poll
    // has a list (098). The admin who locks it in is not put on the lineup
    // for that alone: only when invited (the publisher always is) or when
    // they voted. They manage the rehearsal either way.
    const invited = pollInvitees(poll);
    let adminVoted = false;
    if (invited && !invited.includes(adminId)) {
      const { data: votes } = await supabase
        .from('rehearsal_poll_votes')
        .select('id')
        .eq('poll_id', pollId)
        .eq('user_id', adminId)
        .limit(1);
      adminVoted = (votes || []).length > 0;
    }
    const seenUsers = new Set<string>();
    const uniqueBandMembers = ((bandMembers || []) as any[]).filter((bm: any) => {
      if (!bm.user_id || seenUsers.has(bm.user_id)) return false;
      if (invited && !invited.includes(bm.user_id) && !(bm.user_id === adminId && adminVoted)) return false;
      seenUsers.add(bm.user_id);
      return true;
    });

    // Who voted for the date picked is going already (b8 12-20 #286): they
    // said yes to it, so they are not asked again. The others answer as before.
    // A rehearsal that repeats (audit of #760): the vote was for that date
    // only, so they are asked too, once, for the series (below, `repeat`).
    const { data: winVotes } = await supabase
      .from('rehearsal_poll_votes')
      .select('user_id')
      .eq('poll_id', pollId)
      .eq('option_id', winningOptionId);
    const votedForIt = new Set(((winVotes || []) as Array<{ user_id: string | null }>).map((v) => v.user_id).filter(Boolean));

    // Dec 20 feedback 104: the to-dos and the repeat set in New rehearsal come
    // back now. Read before the claim: unreadable, nothing is made.
    const carried = await readPollCarry(pollId);
    const cadence = carried?.recurrence;
    const repeatRule = cadence
      ? (() => {
          const base = mergeRecurrenceRule(null, { frequency: cadence === 'biweekly' ? 'weekly' : cadence, interval: cadence === 'biweekly' ? 2 : 1 });
          if (!base) return null;
          if (!carried?.seriesEnd) return base;
          const ruled: Record<string, unknown> = withSeriesEnd(base, carried.seriesEnd, String(option.proposed_date).slice(0, 10));
          for (const k of ['until', 'count']) if (ruled[k] == null) delete ruled[k];
          return ruled;
        })()
      : null;
    const repeat = lockedInRepeat(carried, repeatRule, String(option.proposed_date));

    // Rehearsals have no member fee: the default gig fee is not copied (116).
    const roster = uniqueBandMembers.map((bm: any) => ({
      user_id: bm.user_id,
      role: bm.role || 'member',
      fee: 0,
      status: bm.user_id === adminId || (!repeat && votedForIt.has(bm.user_id)) ? 'confirmed' : 'pending',
    }));
    // 285: the gig it is for; its subs are asked to the rehearsal.
    const gigId = await readPollGig(pollId);

    // 4. Claim the poll before creating anything: two admins (or two devices)
    // locking it in at once must not create two rehearsals. Only one update
    // finds it still open.
    // Not the admin who locked it in: it is pushed now (b8 12-20 #286), and
    // nobody is told of their own action.
    const toTell = uniqueBandMembers.map((m: any) => m.user_id as string).filter((id: string) => id !== adminId);
    const newId = newUuid();
    const name = rehearsalName(poll.title);
    const notice: KeptLockedIn = { pollId, bandId, adminId, title: name, to: toTell, repeat, newId, lineup: roster, was: poll.status || undefined };
    if (toTell.length > 0) {
      kept = true;
      await keepLockedInNotice(notice);
    }
    const { data: claimed, error: claimError } = await supabase
      .from('rehearsal_polls')
      .update({ status: 'confirmed', updated_at: new Date().toISOString() })
      .eq('id', pollId)
      .not('status', 'in', '(confirmed,cancelled)')
      .select('id');
    if (claimError) throw claimError;
    if (!claimed || claimed.length === 0) throw pollClosedError();
    // Something below failed: open the poll again so it can be locked in.
    const releaseClaim = async () => {
      const { error } = await supabase
        .from('rehearsal_polls')
        .update({ status: poll.status || 'polling', updated_at: new Date().toISOString() })
        .eq('id', pollId)
        .is('confirmed_event_id', null);
      if (error) console.warn('Failed to reopen the poll:', error);
    };

    // 5. Create confirmed rehearsal event, with the place, room cost and
    // focus songs set in the poll (097).
    // Never a made-up place (UX review Dec 15): TBD, which the rehearsal page asks to fill.
    const venueName = location?.trim() || poll.location?.trim() || builtinText('TBD');
    // The room's total (admins only, 114): the caller locking it in is an admin.
    const roomCost = (await getPollCosts([poll])).get(poll.id)?.room_cost ?? 0;
    const focusIds: string[] = Array.isArray(poll.focus_song_ids) ? poll.focus_song_ids.filter(Boolean) : [];
    let setlistId: string | null = null;
    const setlistName = name !== t('Rehearsal') ? t('{title} setlist', { title: name }) : t('Rehearsal setlist');
    // 119: songs the server refused are said and kept for Try again, never "confirmed!" alone.
    let songsNotSaved = 0;
    if (focusIds.length > 0) {
      const { data: sl, error: slErr } = await createSetlist(
        { band_id: bandId, name: setlistName },
        focusIds.map((song_id, position) => ({ song_id, position, set_number: 1 }))
      );
      if (slErr || !sl?.id) {
        console.warn('Failed to create the poll setlist:', slErr);
        songsNotSaved = focusIds.length;
      }
      setlistId = sl?.id || null;
    }
    // No filler note: the rehearsal's notes are the band's own or none.
    const finalNotes = notes?.trim() || poll.notes?.trim() || undefined;

    const { data: newEvent, error: eventError } = await createEvent(
      {
        id: newId,
        band_id: bandId,
        title: name,
        event_type: 'rehearsal',
        status: 'confirmed',
        event_date: option.proposed_date,
        start_time: option.start_time,
        end_time: option.end_time || null,
        venue: venueName,
        venue_name: venueName,
        notes: finalNotes,
        ...(roomCost > 0 ? { fee: roomCost } : {}),
        ...(setlistId ? { setlist_id: setlistId } : {}),
        ...(gigId ? { for_event_id: gigId } : {}),
        ...(repeatRule ? { is_recurring: true, recurrence_rule: repeatRule } : {}),
      } as Parameters<typeof createEvent>[0],
      roster
    );

    if (eventError || !newEvent) {
      if (setlistId) await deleteSetlist(setlistId).catch(() => {});
      await releaseClaim();
      throw eventError || new Error('Failed to create rehearsal event');
    }

    // From here on there is something to tell, whatever fails.
    if (kept) await lockedInMade(pollId, newEvent.id);
    kept = false;

    if (songsNotSaved > 0) keepPollSongs(newEvent.id, { bandId, name: setlistName, songIds: focusIds }, account);

    const carriedTasks: EventTaskDraft[] = (carried?.tasks ?? [])
      .filter((x) => x && typeof x.title === 'string' && x.title.trim())
      .map((x) => ({
        title: x.title, dueOffset: x.dueOffset, dueDate: x.dueDate ?? null, assignedTo: x.assignedTo ?? null, notes: x.notes ?? null,
        ...(typeof x.required === 'boolean' ? { required: x.required } : {}),
        // Who left the band since is not given it; who was not asked for a date still is.
        ...(Array.isArray(x.assigneeIds) ? { assigneeIds: x.assigneeIds.filter((id) => ((bandMembers || []) as any[]).some((bm: any) => bm.user_id === id)) } : {}),
      }));
    let tasksNotSaved = 0;
    if (carriedTasks.length > 0) {
      // Ids chosen now: a try again never adds them twice.
      const drafts = withTaskClientIds(carriedTasks);
      const save = () => syncEventTasks(newEvent.id, drafts, option.proposed_date, []);
      const { error: taskErr } = await save();
      if (taskErr) {
        console.warn('Failed to put the poll\'s tasks on the rehearsal:', taskErr);
        tasksNotSaved = drafts.length;
        putUnsavedPart(newEvent.id, { key: 'tasks', count: drafts.length, titles: drafts.map((d) => d.title), retry: async () => !(await save()).error }, epoch);
      }
    }

    // 285: the gig's booked subs voted too, so they are asked to the date
    // picked (each once; a try again never asks twice).
    let subsNotAsked = false;
    if (gigId) {
      const askSubs = async (): Promise<boolean> => {
        const { data: booked, error: bookedErr } = await listGigSubsForRehearsal(gigId);
        if (bookedErr) return false;
        const { data: asked, error: askErr } = await inviteRehearsalSubs(newEvent.id, booked.map((s) => s.deputy_id));
        if (askErr) return throwIfRehearsalOff(askErr);
        void openRehearsalTell({ what: 'invite', bandId, gigId, whenLabel: rehearsalWhen(option.proposed_date, option.start_time), subs: asked.filter((s) => s.channel === 'link') });
        return true;
      };
      subsNotAsked = !(await askSubs().catch(() => false));
      if (subsNotAsked) putUnsavedPart(newEvent.id, { key: 'subs', retry: askSubs }, epoch);
    }

    // 6. Link the rehearsal to the (already confirmed) poll. 0 rows back = refused (119).
    const { data: linked, error: updatePollError } = await supabase
      .from('rehearsal_polls')
      .update({
        confirmed_event_id: newEvent.id,
        updated_at: new Date().toISOString(),
      })
      .eq('id', pollId)
      .select('id');
    const linkFailed = !!updatePollError || !Array.isArray(linked) || linked.length === 0;
    if (linkFailed) {
      console.warn('Failed to link the poll to its rehearsal:', updatePollError);
    }

    // 7. Notify band members. A notice that fails never undoes the
    // rehearsal; the screen says the band wasn't told (Dec 20 feedback 272).
    let unsent: UnsentNotices | null = null;
    try {
      if (toTell.length > 0) {
        const rows = lockedInRows({ ...notice, eventId: newEvent.id }, toTell, { date: option.proposed_date, time: option.start_time, venue: venueName });
        unsent = await sendNotices(rows);
        if (unsent) {
          const { retry } = unsent;
          unsent = {
            retry: async () => {
              const told = await retry();
              if (told) await dropLockedInNotice(pollId);
              return told;
            },
          };
          leaveLockedInNotice(pollId);
        } else await dropLockedInNotice(pollId);
      }
    } catch (notifErr) {
      console.warn('Failed to send finalization notifications:', notifErr);
    }

    return { data: newEvent, error: null, unsaved: { songs: songsNotSaved, link: linkFailed, ...(tasksNotSaved > 0 ? { tasks: tasksNotSaved } : {}), ...(subsNotAsked ? { subs: true } : {}) }, ...(unsent ? { unsent } : {}) };
  } catch (error: any) {
    console.error('Failed to finalize poll into rehearsal:', error);
    // Kept here, and no rehearsal was made: nothing to tell.
    if (kept) await dropLockedInNotice(pollId);
    return { data: null, error };
  }
};

/**
 * Dismiss or cancel a proposal/poll.
 */
export const dismissPoll = async (pollId: string): Promise<{ error: Error | null }> => {
  try {
    const { error } = await supabase
      .from('rehearsal_polls')
      .update({
        status: 'cancelled',
        updated_at: new Date().toISOString(),
      })
      .eq('id', pollId);

    if (error) throw error;
    return { error: null };
  } catch (error: any) {
    console.error('Failed to dismiss poll:', error);
    return { error };
  }
};

/**
 * An admin declines a member's proposal. Only while it is still a proposal:
 * false when it is gone or already a poll (withdrawn, or another admin acted).
 */
export const declineProposal = async (pollId: string): Promise<{ declined: boolean; error: Error | null }> => {
  try {
    const { data, error } = await supabase
      .from('rehearsal_polls')
      .update({ status: 'cancelled', updated_at: new Date().toISOString() })
      .eq('id', pollId)
      .eq('status', 'proposed')
      .select('id');
    if (error) throw error;
    return { declined: (data || []).length > 0, error: null };
  } catch (error: any) {
    console.error('Failed to decline proposal:', error);
    return { declined: false, error };
  }
};

/**
 * Permanently delete or cancel a rehearsal poll.
 *
 * Case 273 (Dec 20 feedback): one request, the poll row. Its dates and votes go with it in the
 * same statement (ON DELETE CASCADE, 038 / 102: all or nothing), so a failure leaves the poll
 * as it was, votes and dates included. It used to delete the votes, then the dates, then the
 * poll in three requests: the last one failing left a poll with nothing in it. A delete the
 * database refuses quietly (0 rows) is not a success: the poll is cancelled instead, and if that
 * is refused too the error comes back.
 * The votes are still there when the poll goes: the server tells who had voted (migration 301, #287).
 */
export const deletePoll = async (pollId: string): Promise<{ error: Error | null }> => {
  try {
    // Read before: the subs' votes go with the poll.
    const tellCalledOff = await readPollCalledOff(pollId);
    const { data, error } = await supabase.from('rehearsal_polls').delete().eq('id', pollId).select('id');
    // A failed request (offline, the server): nothing to fall back on, the poll is untouched.
    if (error) throw error;
    if (Array.isArray(data) && data.length > 0) {
      void tellCalledOff();
      return { error: null };
    }
    // Hard delete refused (RLS: 0 rows): soft delete by setting status = 'cancelled'
    const { data: cancelled, error: cancelErr } = await supabase
      .from('rehearsal_polls')
      .update({ status: 'cancelled', updated_at: new Date().toISOString() })
      .eq('id', pollId)
      .select('id');
    if (cancelErr) throw cancelErr;
    if (!Array.isArray(cancelled) || cancelled.length === 0) throw new Error('poll_not_deleted');
    void tellCalledOff();
    return { error: null };
  } catch (error: any) {
    console.error('Failed to delete poll:', error);
    return { error };
  }
};

/**
 * Helper to parse preferred days from notes string.
 */
export const extractPreferredDays = (notes?: string | null): string[] => {
  if (!notes) return [];
  const match = notes.match(/\[Preferred Days:\s*([^\]]+)\]/i);
  if (!match || !match[1]) return [];
  return match[1].split(',').map((d) => d.trim()).filter(Boolean);
};

/**
 * Clean user notes without the metadata tag.
 */
export const cleanNotesWithoutDays = (notes?: string | null): string => {
  if (!notes) return '';
  return notes.replace(/\[Preferred Days:\s*[^\]]+\]\s*/i, '').trim();
};

/**
 * Get all active polls and proposals for a band.
 */
export const getRehearsalPolls = async (
  bandId: string,
  userId?: string | null,
  /** The viewer is an admin of `bandId`. */
  viewerIsAdmin = false
): Promise<{ data: RehearsalPoll[] | null; error: Error | null }> => {
  try {
    // 1. Fetch polls
    const { data: allPolls, error: pollsError } = await supabase
      .from('rehearsal_polls')
      .select(POLL_COLUMNS)
      .eq('band_id', bandId)
      .in('status', ['proposed', 'polling', 'confirmed'])
      .order('created_at', { ascending: false });

    if (pollsError) throw pollsError;
    // A proposal no admin acted on is gone after its last day (proposalExpiry.ts).
    const polls = (allPolls || []).filter(
      (p) => canSeePoll(p, userId, viewerIsAdmin) && !isProposalExpired({ ...p, preferred_days: extractPreferredDays(p.notes) })
    );
    if (polls.length === 0) return { data: [], error: null };

    const pollIds = polls.map((p) => p.id);

    // 2. Fetch options
    const { data: options, error: optError } = await supabase
      .from('rehearsal_poll_options')
      .select('*')
      .in('poll_id', pollIds)
      .order('proposed_date', { ascending: true })
      .order('start_time', { ascending: true });

    if (optError) throw optError;

    // 3. Fetch votes
    const { data: allVotes, error: votesError } = await supabase
      .from('rehearsal_poll_votes')
      .select('*')
      .in('poll_id', pollIds);

    if (votesError) throw votesError;

    // 3b. "None of these work" answers (102); none before the migration.
    const { data: unavailableRows, error: unavailableError } = await supabase
      .from(UNAVAILABLE_TABLE)
      .select('poll_id, user_id')
      .in('poll_id', pollIds);
    if (unavailableError && !isMissingTable(unavailableError)) {
      console.warn('Failed to load "none work" answers:', unavailableError);
    }
    const allUnavailable: { poll_id: string; user_id: string }[] = unavailableError ? [] : unavailableRows || [];

    // Active members only, like bw_is_band_member (is_active null counts as active).
    const { data: activeRows, error: activeError } = await supabase
      .from('band_members')
      .select('user_id')
      .eq('band_id', bandId)
      .not('is_active', 'is', false);
    // Fourth walk U1: what someone no longer in the band answered counts in no number and is not shown. Unread:
    // all kept, as before.
    const active = activeError || !activeRows ? null : new Set((activeRows as { user_id: string | null }[]).map((r) => r.user_id));
    const stillIn = (id: string | null | undefined) => !active || active.has(id ?? null);
    const totalMembers = activeRows?.length || 1;

    const votes = (allVotes || []).filter((v) => stillIn(v.user_id));
    const unavailable = allUnavailable.filter((u) => stillIn(u.user_id));

    // 4. Fetch profiles for creators, voters and "none work" answers
    const creatorUserIds = polls.map((p) => p.created_by).filter(Boolean);
    const voterUserIds = (votes || []).map((v) => v.user_id).filter(Boolean);
    const unavailableUserIds = unavailable.map((u) => u.user_id).filter(Boolean);
    const allUserIds = Array.from(new Set([...creatorUserIds, ...voterUserIds, ...unavailableUserIds]));

    let profilesMap: Record<string, any> = {};
    if (allUserIds.length > 0) {
      const { data: profiles } = await supabase
        .from('profiles')
        .select('id, full_name, avatar_url, email')
        .in('id', allUserIds);

      if (profiles) {
        profiles.forEach((p) => {
          profilesMap[p.id] = p;
        });
      }
    }

    // 5b. Room cost: the share for everyone, the total for admins (114),
    // and when voting closes as the server enforces it (195).
    const [costs, deadlines, carries] = await Promise.all([getPollCosts(polls, totalMembers), getPollVoteDeadlines(pollIds), readPollCarries(pollIds)]);

    // 6. Map options and votes into polls
    const enrichedPolls: RehearsalPoll[] = polls.map((poll) => {
      const pollOptions = (options || []).filter((o) => o.poll_id === poll.id);

      const enrichedOptions: RehearsalPollOption[] = pollOptions.map((opt) => {
        const optVotes = (votes || [])
          .filter((v) => v.option_id === opt.id)
          .map((v) => ({
            ...v,
            profile: profilesMap[v.user_id] || null,
          }));

        const hasVoted = userId ? optVotes.some((v) => v.user_id === userId) : false;

        return {
          ...opt,
          votes: optVotes,
          vote_count: optVotes.length,
          has_voted: hasVoted,
        };
      });

      const pollUnavailable = unavailable
        .filter((u) => u.poll_id === poll.id)
        .map((u) => ({ user_id: u.user_id, profile: profilesMap[u.user_id] || null }));

      const cost = costs.get(poll.id);
      return {
        ...poll,
        room_cost: cost?.room_cost ?? null,
        room_cost_share: cost?.cost_share ?? null,
        ...(deadlines.has(poll.id) ? { vote_deadline: deadlines.get(poll.id) ?? null } : {}),
        carry: carries.get(poll.id) ?? null,
        options: enrichedOptions,
        unavailable: pollUnavailable,
        declined_all: !!userId && pollUnavailable.some((u) => u.user_id === userId),
        creator_profile: profilesMap[poll.created_by] || null,
        preferred_days: extractPreferredDays(poll.notes),
        total_members_count: pollInvitees(poll)?.filter(stillIn).length || totalMembers,
      };
    });

    return { data: enrichedPolls, error: null };
  } catch (error: any) {
    console.error('Failed to get rehearsal polls:', error);
    return { data: null, error };
  }
};

/**
 * Get a single poll by ID.
 */
export const getRehearsalPoll = async (
  pollId: string,
  userId?: string | null
): Promise<{ data: RehearsalPoll | null; error: Error | null }> => {
  try {
    const { data: poll, error: pollError } = await supabase
      .from('rehearsal_polls')
      .select('id, band_id')
      .eq('id', pollId)
      .single();

    if (pollError || !poll) throw pollError || new Error('Poll not found');

    // Admins of the band see every poll (see canSeePoll).
    let viewerIsAdmin = false;
    if (userId) {
      const { data: me, error: roleError } = await supabase
        .from('band_members')
        .select('role')
        .eq('band_id', poll.band_id)
        .eq('user_id', userId)
        .maybeSingle();
      if (roleError) throw roleError;
      viewerIsAdmin = (me as { role?: string } | null)?.role === 'admin';
    }
    const { data: polls, error: listError } = await getRehearsalPolls(poll.band_id, userId, viewerIsAdmin);
    // Not read is not "gone": its notification would be settled unanswered.
    if (listError) throw listError;
    const found = (polls || []).find((p) => p.id === pollId) || null;
    return { data: found, error: null };
  } catch (error: any) {
    console.error('Failed to get poll:', error);
    return { data: null, error };
  }
};

/**
 * Realtime subscription for rehearsal polls and votes.
 */
export const subscribeToRehearsalPolls = (
  bandId: string,
  onUpdate: () => void
): (() => void) => {
  const channel = supabase
    .channel(`rehearsal_polls_${bandId}_${Date.now()}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'rehearsal_polls',
        filter: `band_id=eq.${bandId}`,
      },
      () => onUpdate()
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'rehearsal_poll_options',
      },
      () => onUpdate()
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'rehearsal_poll_votes',
      },
      () => onUpdate()
    )
    .subscribe();
  // Own channel: before migration 102 the table is missing, and that must not
  // stop the poll and vote updates above.
  const unavailableChannel = supabase
    .channel(`rehearsal_poll_unavailable_${bandId}_${Date.now()}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: UNAVAILABLE_TABLE }, () => onUpdate())
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
    supabase.removeChannel(unavailableChannel);
  };
};
