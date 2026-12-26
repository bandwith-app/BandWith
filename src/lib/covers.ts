/** A sub who plays a gig in the place of a member who can't: a name and a part, never the fee. */
export interface Cover {
  userId: string;
  name: string;
  role: string | null;
}

export interface CoveredBy {
  name: string;
  role: string | null;
}

export interface CoverableMember {
  userId?: string | null;
  status?: string | null;
  /** Who plays in their place; only counts while they can't. */
  coveredBy?: CoveredBy | null;
}

const isOut = (m: CoverableMember) => String(m.status || '').toLowerCase() === 'declined';

/** Who plays for this person, or null: their place is theirs, or empty. */
export const coverOf = (m: CoverableMember): CoveredBy | null => (isOut(m) && m.coveredBy) || null;

/** The place has somebody: the member said yes, or a sub plays for them. The one count of the whole app. */
export const placeTaken = (m: CoverableMember): boolean => String(m.status || '').toLowerCase() === 'confirmed' || !!coverOf(m);

/** The dates to come where somebody can't: the only ones to ask about subs (the Calendar's rows, Home). */
export const datesWithANo = (
  events: readonly { id: string; event_date?: string | null; date?: string | null }[],
  lineups: Readonly<Record<string, readonly CoverableMember[]>>,
  today: string,
): string[] => events.filter((e) => (e.event_date || e.date || '').slice(0, 10) >= today && !!lineups[e.id]?.some(isOut)).map((e) => String(e.id));

/** The lineup with who plays for whom, as just read: what it said before is replaced. */
export const withCovers = <M extends CoverableMember>(lineup: readonly M[], covers: readonly Cover[]): M[] =>
  lineup.map((m) => {
    const c = m.userId ? covers.find((x) => x.userId === m.userId) : undefined;
    const coveredBy = c ? { name: c.name, role: c.role } : null;
    if (!coveredBy && !m.coveredBy) return m;
    return { ...m, coveredBy };
  });
