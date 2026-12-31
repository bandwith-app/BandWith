import { supabase, getSafeUser } from '@/lib/supabase';
import { shareFile, type FileShareResult } from '@/lib/nativeFiles';
import { todayLocal } from '@/lib/dates';
import { readAllPages } from '@/lib/services/allPages';
import { EVENT_MEMBER_COLUMNS, isMissingRpc, withMoney } from '@/lib/services/eventMemberMoney';
import { EVENT_PUBLIC_COLUMNS, attachEventPrivate } from '@/lib/services/eventPrivate';
import { getPayoutReceipts, isMissingTable } from '@/lib/services/payouts';
import { myJoinRequests } from '@/lib/services/bandLink';
import { t } from '@/lib/i18n';

/**
 * "Export my data": a JSON copy of what the signed-in user owns.
 * - profile: their own profiles row (incl. notification / privacy prefs)
 * - memberships: their band_members rows with the band name and role
 * - personalGigs: events with band_id NULL created by them
 * - eventMemberships: their own event_members rows (RSVP, fee) with the
 *   event title/date when they can still read it
 * - payoutPreference: how they want to be paid (method and handle, 221);
 *   null when never set, or on a database before 221
 * - payoutReceipts: their own closed payouts (221): the gig, when it was
 *   closed and by whom ("me" = their "Received", "admin" = closed by an admin
 *   after 30 days, null = paid before payouts were confirmed); empty on a
 *   database before 221
 * - mySongs, mySetlists: their own private songs and setlists (My songs, 325);
 *   empty when they have none, or on a database before 325
 * - rehearsalNights: the nights of repeating rehearsals kept as played when
 *   their answer or the rehearsal changed (339), and the day the count goes on
 *   from (null: it doesn't); empty on a database before 339
 * - oneNightAnswers: their answers for one date of a repeating rehearsal
 *   (355); empty on a database before 355
 * - plugIns: their own "How do you plug in?" answers (361), and who gave each
 *   (themselves or an admin); plugInAsks: the bands that asked them, and when
 *   (the table doesn't keep who). Both empty on a database before 361
 * - joinRequests: the bands they asked to join (256, 368), when, and what became of it;
 *   empty on a database before 368
 * - songsToPractice: every song in their own To practice (132, 370, 371): what they
 *   keep for themselves and what the band asked them, the day it came and the day
 *   they tapped Mark practiced. The words of a note only when they wrote them:
 *   what an admin wrote, and who asked, is somebody else's
 * - bandMarks: what they wrote or drew on a song "For the band" (365)
 * - pastBands: the bands they left, or were taken out of, and when (368, 372);
 *   empty on a database before 372
 * Any Supabase error aborts the export (no partial or made-up data).
 * Of a band they left: that they were in it (pastBands). Its songs and notes are the band's, and no longer theirs to read.
 */

export const DATA_EXPORT_FORMAT_VERSION = 1;

export interface MyDataExport {
  format: 'bandwith-user-export';
  version: number;
  exportedAt: string;
  account: { id: string; email: string | null };
  profile: Record<string, unknown> | null;
  memberships: Array<{
    band_id: string;
    band_name: string | null;
    role: string | null;
    instrument: string | null;
    stage_name: string | null;
    is_active: boolean | null;
    joined_at: string | null;
    left_at: string | null;
  }>;
  personalGigs: Record<string, unknown>[];
  eventMemberships: Record<string, unknown>[];
  payoutPreference: { method: string; handle: string | null; updated_at: string | null } | null;
  payoutReceipts: Array<{ event_id: string; received_at: string; closed_by: 'me' | 'admin' | null }>;
  mySongs: Record<string, unknown>[];
  mySetlists: Record<string, unknown>[];
  rehearsalNights: Array<{ event_id: string; nights: string[]; counts_from: string | null }>;
  oneNightAnswers: Array<{ event_id: string; night: string; answer: string; answered_at: string }>;
  plugIns: Array<{ band_id: string; instrument: string; picks: string[]; set_by: 'self' | 'admin'; updated_at: string }>;
  plugInAsks: Array<{ band_id: string; asked_at: string }>;
  joinRequests: Array<{ band_id: string; band_name: string; status: string; asked_at: string }>;
  songsToPractice: Array<{
    band_id: string;
    song_id: string | null;
    song: string | null;
    /** The rehearsal it is for; null: a song to practice on its own. */
    event_id: string | null;
    only_me: boolean;
    asked_at: string;
    practiced_at: string | null;
    /** My own words. */
    note?: string;
  }>;
  bandMarks: Array<{ song_id: string; mark: unknown; created_at: string }>;
  pastBands: Array<{ band_id: string; band_name: string; removed: boolean; left_at: string }>;
}

const fail = (what: string, error: { message?: string } | null | undefined): never => {
  throw new Error(`Couldn’t export ${what}: ${error?.message || 'unknown error'}`);
};

/** My songs: everything in the person's own place, never a band's. */
const readMySongs = async (): Promise<{ songs: Record<string, unknown>[]; setlists: Record<string, unknown>[] }> => {
  const { data: place, error } = await supabase.rpc('bw_my_space', { p_create: false });
  if (error && !isMissingRpc(error)) fail('your songs', error);
  if (error || !place) return { songs: [], setlists: [] };
  const all = (table: string, columns: string) =>
    readAllPages<Record<string, unknown>>((from, to) => supabase.from(table).select(columns).eq('band_id', place).order('id').range(from, to) as any);
  const [songs, setlists] = await Promise.all([all('songs', '*'), all('setlists', '*, setlist_songs(*)')]);
  if (songs.error) fail('your songs', songs.error as { message?: string });
  if (setlists.error) fail('your setlists', setlists.error as { message?: string });
  return { songs: songs.data ?? [], setlists: setlists.data ?? [] };
};

/** What is in my To practice, and what I practiced: my own rows. A song kept with another person's words comes without them. */
const readSongsToPractice = async (me: string): Promise<MyDataExport['songsToPractice']> => {
  const { data, error } = await readAllPages<any>((from, to) =>
    supabase
      .from('rehearsal_note_assignees')
      .select('note_id, practised_at, rehearsal_notes(band_id, song_id, song_title, event_id, only_me, body, created_by, created_at)')
      .eq('user_id', me)
      .order('note_id')
      .range(from, to) as any);
  if (error && !isMissingTable(error as { message?: string })) fail('your songs to practice', error as { message?: string });
  return data.flatMap((row) => {
    const n = Array.isArray(row.rehearsal_notes) ? row.rehearsal_notes[0] : row.rehearsal_notes;
    if (!n) return [];
    return [{
      band_id: n.band_id,
      song_id: n.song_id ?? null,
      song: n.song_title ?? null,
      event_id: n.event_id ?? null,
      only_me: n.only_me === true,
      asked_at: n.created_at,
      practiced_at: row.practised_at ?? null,
      ...(n.created_by === me && n.body ? { note: n.body } : {}),
    }];
  });
};

const readBandMarks = async (me: string): Promise<MyDataExport['bandMarks']> => {
  const { data, error } = await readAllPages<any>((from, to) =>
    // Everybody in the band reads the marks: the filter keeps it to the ones they made.
    supabase.from('song_band_pencil_marks').select('id, song_id, mark, created_at').eq('written_by', me).order('id').range(from, to) as any);
  if (error && !isMissingTable(error as { message?: string })) fail('your marks for the band', error as { message?: string });
  return data.map(({ song_id, mark, created_at }) => ({ song_id, mark, created_at }));
};

export const buildMyDataExport = async (): Promise<MyDataExport> => {
  const { data: { user }, error: authError } = await getSafeUser();
  if (authError) fail('your account', authError);
  if (!user) throw new Error('You need to be signed in to export your data.');

  const [profileRes, membershipsRes, gigsRes, eventMembersRes, payoutPrefRes, receiptsRes, mine, nightsRes, oneNightRes, plugInsRes, plugAsksRes, asked, songsToPractice, bandMarks, pastRes] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
    supabase
      .from('band_members')
      .select('band_id, role, instrument, stage_name, is_active, joined_at, left_at, bands(name)')
      .eq('user_id', user.id),
    supabase
      .from('events')
      .select(EVENT_PUBLIC_COLUMNS)
      .is('band_id', null)
      .eq('created_by', user.id)
      .order('event_date', { ascending: true }),
    supabase
      .from('event_members')
      .select(`${EVENT_MEMBER_COLUMNS}, events(title, event_date, band_id)`)
      .eq('user_id', user.id),
    // RLS gives a person their own row only; the filter keeps it to one anyway.
    supabase.from('member_payout_prefs').select('method, handle, updated_at').eq('user_id', user.id).maybeSingle(),
    // null = all of the caller's own receipts (the table itself is not readable).
    getPayoutReceipts(null),
    readMySongs(),
    // Answers with the caller's own rows only (the table itself is not readable).
    supabase.rpc('bw_my_kept_nights'),
    supabase.from('event_night_answers').select('event_id, night, answer, answered_at').eq('user_id', user.id).order('night'),
    // Members can read the whole band's: the filter keeps it to their own.
    supabase.from('band_plug_ins').select('band_id, instrument, picks, set_by, updated_at').eq('user_id', user.id).order('band_id'),
    supabase.from('band_plug_asks').select('band_id, asked_at').eq('user_id', user.id).order('band_id'),
    myJoinRequests().catch((e) => fail('your requests to join', e as Error)),
    readSongsToPractice(user.id),
    readBandMarks(user.id),
    // Answers with the caller's own rows only (the table itself is not readable).
    supabase.rpc('bw_my_past_bands'),
  ]);

  if (profileRes.error) fail('your profile', profileRes.error);
  if (membershipsRes.error) fail('your band memberships', membershipsRes.error);
  if (gigsRes.error) fail('your personal gigs', gigsRes.error);
  if (eventMembersRes.error) fail('your gig responses', eventMembersRes.error);
  // A database before 221 has no such table: nothing to export, not a failure.
  if (payoutPrefRes.error && !isMissingTable(payoutPrefRes.error)) fail('your payout preference', payoutPrefRes.error);
  // Before 221 the function is missing: `data` is empty and `error` null.
  if (receiptsRes.error) fail('your payout receipts', receiptsRes.error);
  if (nightsRes.error && !isMissingRpc(nightsRes.error)) fail('your rehearsal nights', nightsRes.error);
  if (oneNightRes.error && !isMissingTable(oneNightRes.error)) fail('your answers for one date', oneNightRes.error);
  if (plugInsRes.error && !isMissingTable(plugInsRes.error)) fail('how you plug in', plugInsRes.error);
  if (plugAsksRes.error && !isMissingTable(plugAsksRes.error)) fail('who asked how you plug in', plugAsksRes.error);
  if (pastRes.error && !isMissingRpc(pastRes.error)) fail('the bands you left', pastRes.error);
  const pref = payoutPrefRes.error ? null : (payoutPrefRes.data as { method?: string; handle?: string | null; updated_at?: string | null } | null);

  const memberships = ((membershipsRes.data || []) as any[]).map((m) => {
    const band = Array.isArray(m.bands) ? m.bands[0] : m.bands;
    return {
      band_id: m.band_id,
      band_name: band?.name ?? null,
      role: m.role ?? null,
      instrument: m.instrument ?? null,
      stage_name: m.stage_name ?? null,
      is_active: m.is_active ?? null,
      joined_at: m.joined_at ?? null,
      left_at: m.left_at ?? null,
    };
  });

  return {
    format: 'bandwith-user-export',
    version: DATA_EXPORT_FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    account: { id: user.id, email: user.email ?? null },
    profile: (profileRes.data as Record<string, unknown> | null) ?? null,
    memberships,
    // Personal gigs are the user's own: their price and client come from 078.
    personalGigs: (await attachEventPrivate((gigsRes.data || []) as any[])) as Record<string, unknown>[],
    eventMemberships: (await withMoney((eventMembersRes.data || []) as any[])) as Record<string, unknown>[],
    payoutPreference: pref?.method ? { method: pref.method, handle: pref.handle ?? null, updated_at: pref.updated_at ?? null } : null,
    payoutReceipts: receiptsRes.data
      .filter((r) => r.user_id === user.id)
      .map((r) => ({ event_id: r.event_id, received_at: r.received_at, closed_by: r.by_member ? ('me' as const) : r.by_admin ? ('admin' as const) : null })),
    mySongs: mine.songs,
    mySetlists: mine.setlists,
    oneNightAnswers: oneNightRes.error ? [] : ((oneNightRes.data ?? []) as MyDataExport['oneNightAnswers']),
    rehearsalNights: nightsRes.error ? [] : ((nightsRes.data ?? []) as MyDataExport['rehearsalNights']),
    plugIns: plugInsRes.error ? [] : ((plugInsRes.data ?? []) as MyDataExport['plugIns']),
    plugInAsks: plugAsksRes.error ? [] : ((plugAsksRes.data ?? []) as MyDataExport['plugInAsks']),
    joinRequests: asked.map((r) => ({ band_id: r.bandId, band_name: r.bandName, status: r.status, asked_at: r.createdAt })),
    songsToPractice,
    bandMarks,
    pastBands: pastRes.error ? [] : ((pastRes.data ?? []) as MyDataExport['pastBands']),
  };
};

export const dataExportFileName = () => `bandwith-export-${todayLocal()}.json`;

/** Builds the export and hands it to the share sheet / download. */
export const exportMyData = async (): Promise<FileShareResult> => {
  const data = await buildMyDataExport();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  return shareFile(blob, dataExportFileName(), { title: t('BandWith data export') });
};
