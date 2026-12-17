/**
 * The money tiles on Home (UX audit 12-15, A-1 · A-7 · D-2).
 *
 * Admin: CONFIRMED GIGS and REVENUE are the band's: gigs of this band only.
 * A personal gig (band_id null, logged by the admin for themselves) never
 * goes into them; its money is counted apart (`personalRevenue`), so Home
 * can show it on its own line.
 *
 * Member: PAY COMING UP (their own fee on confirmed gigs ahead) and
 * PLAYED · {year} (their own fee on gigs already played this year, paid or
 * not), the same number My money shows as "Gigs played · {year}". Only
 * gigs of this band (no band: the personal gigs of a solo account), only
 * their own fee from the line-up (event_members.fee), never the gig's fee.
 */

export interface MoneyEvent {
  id?: string | null;
  band_id?: string | null;
  status?: string | null;
  event_type?: string | null;
  event_date?: string | null;
  fee?: number | string | null;
  created_by?: string | null;
}

export interface LineupEntry {
  userId?: string | null;
  status?: string | null;
  fee?: number | null;
}

const day = (d?: string | null) => (!d ? '' : d.includes('T') ? d.split('T')[0] : d);
const isGig = (e: MoneyEvent) => (e.event_type || '').toLowerCase() !== 'rehearsal';
const isBooked = (e: MoneyEvent) => ['confirmed', 'completed'].includes((e.status || '').toLowerCase());
const cents = (n: unknown) => Math.round((Number(n) || 0) * 100);

export interface BandMoneyStats {
  /** Confirmed gigs of the band from today on. */
  confirmedGigs: number;
  /** This year's fees of the band's confirmed and completed gigs. */
  revenue: number;
  /** This year's fees of the viewer's own personal gigs (never in `revenue`). */
  personalRevenue: number;
  personalGigs: number;
}

export function bandMoneyStats(events: MoneyEvent[], opts: { bandId: string | null | undefined; userId?: string | null; today: string }): BandMoneyStats {
  const year = opts.today.slice(0, 4);
  let confirmedGigs = 0;
  let revenue = 0;
  let personal = 0;
  let personalGigs = 0;
  for (const e of events) {
    if (!isGig(e) || !isBooked(e)) continue;
    const d = day(e.event_date);
    const thisYear = d.slice(0, 4) === year;
    if (!e.band_id) {
      // A personal gig: the viewer's own, apart from the band.
      if (opts.userId && e.created_by && e.created_by !== opts.userId) continue;
      if (thisYear) {
        personal += cents(e.fee);
        personalGigs++;
      }
      continue;
    }
    if (opts.bandId && e.band_id !== opts.bandId) continue;
    if (d && d >= opts.today) confirmedGigs++;
    if (thisYear) revenue += cents(e.fee);
  }
  return { confirmedGigs, revenue: revenue / 100, personalRevenue: personal / 100, personalGigs };
}

export interface MemberPayStats {
  /** Own fee on confirmed gigs from today on. */
  comingUp: number;
  comingUpCount: number;
  /** Own fee on gigs played this year (paid or not): My money's "Gigs played". */
  played: number;
  /** Own fee on gigs still waiting for the member's yes. */
  pending: number;
  year: number;
}

export function memberPayStats(
  events: MoneyEvent[],
  lineups: Record<string, LineupEntry[] | undefined>,
  opts: { bandId: string | null | undefined; userId: string; today: string },
): MemberPayStats {
  const year = opts.today.slice(0, 4);
  let comingUp = 0;
  let comingUpCount = 0;
  let played = 0;
  let pending = 0;
  for (const e of events) {
    if (!isGig(e) || !isBooked(e)) continue;
    // This band's gigs; with no band (solo account) the personal ones.
    if (opts.bandId ? e.band_id !== opts.bandId : !!e.band_id) continue;
    const d = day(e.event_date);
    if (!d) continue;
    const me = (lineups[e.id || ''] || []).find((m) => m.userId === opts.userId);
    let fee = 0;
    let status = '';
    if (me) {
      fee = Number(me.fee) || 0;
      status = (me.status || '').toLowerCase();
    } else if (!e.band_id && e.created_by === opts.userId) {
      // A personal gig before its line-up row is loaded: the fee is theirs.
      fee = Number(e.fee) || 0;
      status = 'confirmed';
    }
    if (status === 'pending') {
      pending += cents(fee);
    } else if (status === 'confirmed') {
      if (d >= opts.today) {
        comingUp += cents(fee);
        comingUpCount++;
      } else if (d.slice(0, 4) === year) {
        played += cents(fee);
      }
    }
  }
  return { comingUp: comingUp / 100, comingUpCount, played: played / 100, pending: pending / 100, year: Number(year) };
}
