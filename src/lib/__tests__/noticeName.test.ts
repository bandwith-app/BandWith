/**
 * Every notice of the inbox: what happened small, its name big, in the words
 * the server writes (migrations 089, 107, 108, 116, 133, 196, 246, 254, 301, 308,
 * 320) and the app (services/notifications, rehearsalPolls).
 */
import { describe, expect, it } from 'vitest';
import { bodyAfterName, noticeName } from '../noticeName';

const n = (type: string, title: string, data: Record<string, unknown> = {}) => ({ type, title, data });

describe('noticeName', () => {
  it.each([
    [n('song_suggestion', 'Lyrics correction · Paper Boats'), 'Lyrics correction', 'Paper Boats'],
    [n('song_suggestion', 'Correzione al testo · Paper Boats', { song_title: 'Paper Boats' }), 'Correzione al testo', 'Paper Boats'],
    [n('song_suggestion_reviewed', 'Suggestion accepted · Glass · Part 2', { song_title: 'Glass · Part 2' }), 'Suggestion accepted', 'Glass · Part 2'],
    [n('song_added', 'New song · Paper Boats', { song_title: 'Paper Boats' }), 'New song', 'Paper Boats'],
    [n('song_updated', 'Your part · Paper Boats', { song_title: 'Paper Boats' }), 'Your part', 'Paper Boats'],
    [n('setlist_updated', 'Setlist updated · Rooftop Session'), 'Setlist updated', 'Rooftop Session'],
    [n('setlist_updated', 'Setlist updated', { setlist_name: 'Friday set' }), 'Setlist updated', 'Friday set'],
    [n('rehearsal_notes_added', 'Rehearsal done · Weekly rehearsal'), 'Rehearsal done', 'Weekly rehearsal'],
    [n('event_update', 'Lineup changed: Rooftop Session', { event_title: 'Rooftop Session' }), 'Lineup changed', 'Rooftop Session'],
    [n('event_update', 'Note from Marta C. · Nov 30', { event_title: 'Rooftop Session' }), 'Note from Marta C. · Nov 30', 'Rooftop Session'],
    [n('event_cancelled', 'Gig canceled', { event_title: 'Rooftop Session' }), 'Gig canceled', 'Rooftop Session'],
    [n('event_created', 'Gig Created', { event_title: 'Rooftop Session' }), 'Gig Created', 'Rooftop Session'],
    [n('event_confirmed', 'Marta C. confirmed', { event_title: 'Rooftop Session' }), 'Marta C. confirmed', 'Rooftop Session'],
    [n('member_dropped_out', 'Marta C. dropped out', { event_title: 'Rooftop Session' }), 'Marta C. dropped out', 'Rooftop Session'],
    [n('quote_accepted', 'Emma Parker accepted the quote', { eventTitle: 'Hudson Valley Wedding' }), 'Emma Parker accepted the quote', 'Hudson Valley Wedding'],
    [n('task_assigned', 'New to-do', { task_title: 'Bring the mixer', count: 1, event_title: 'Weekly rehearsal' }), 'New to-do', 'Bring the mixer'],
    [n('task_assigned', '3 new to-dos', { task_title: 'Bring the mixer', count: 3, event_title: 'Weekly rehearsal' }), '3 new to-dos', 'Weekly rehearsal'],
    [n('rehearsal_poll_cancelled', 'Poll canceled: Extra rehearsal', { poll_title: 'Extra rehearsal' }), 'Poll canceled', 'Extra rehearsal'],
    [n('rehearsal_poll', 'Vote on "Extra rehearsal"'), '', 'Extra rehearsal'],
    [n('deputy_request', 'Velvet Static: can you play?', { event_title: 'Rooftop Session' }), 'Velvet Static: can you play?', 'Rooftop Session'],
  ])('%o', (notice, kind, name) => {
    expect(noticeName(notice)).toEqual({ kind, name });
  });

  it('a gig this phone has gives the name the notice does not carry', () => {
    expect(noticeName(n('fee_changed', 'Your fee changed', { event_id: 'e1' }), { event: 'Rooftop Session' })).toEqual({ kind: 'Your fee changed', name: 'Rooftop Session' });
    expect(noticeName(n('fee_changed', 'Jonah R. sent you $300', { event_id: 'e1' }), { event: 'Rooftop Session' })).toEqual({ kind: 'Jonah R. sent you $300', name: 'Rooftop Session' });
    expect(noticeName(n('fee_changed', 'Your fee changed', { event_id: 'e1' }))).toBeNull();
  });

  it.each([
    n('member_joined', 'Marta C. joined Velvet Static', { band_name: 'Velvet Static' }),
    n('band_files_added', '2 new band files', { band_name: 'Velvet Static' }),
    n('system', "You're now an admin of Velvet Static"),
    n('chat_message', 'Marta C.', { event_title: 'Rooftop Session' }),
    n('member_dropped_out', "Marta C. can't make Rooftop Session · Nov 30", { event_title: 'Rooftop Session' }),
    n('deputy_gig_changed', 'Rooftop Session has changed', { event_title: 'Rooftop Session' }),
    n('live_pack_ready', "Friday's setlist, ready without signal"),
  ])('a sentence stays whole: %o', (notice) => {
    expect(noticeName(notice)).toBeNull();
  });

  it('the text under the name does not open with it again', () => {
    expect(bodyAfterName('Rooftop Session · Sat, Dec 5 is on again.', 'Rooftop Session')).toBe('Sat, Dec 5 is on again.');
    expect(bodyAfterName('Rooftop Session: now $300.', 'Rooftop Session')).toBe('Now $300.');
    expect(bodyAfterName('Rooftop Session', 'Rooftop Session')).toBe('');
    expect(bodyAfterName('Rooftop Sessions are back.', 'Rooftop Session')).toBe('Rooftop Sessions are back.');
  });
});
