/** The viewer's answer on an event, as its lineup has it. */
export interface AnswerSeen {
  status?: string | null;
  respondedAt?: string | null;
}

/**
 * The answer given since this notice came. An answer older than the notice was
 * to something else (asked again, a new date): it still asks. With no time on
 * the answer, the answer stands.
 */
export function answeredAlready(noticeAt: string, mine?: AnswerSeen | null): 'yes' | 'no' | null {
  const answer = mine?.status === 'confirmed' ? 'yes' : mine?.status === 'declined' ? 'no' : null;
  if (!answer) return null;
  if (mine?.respondedAt && noticeAt && new Date(mine.respondedAt).getTime() < new Date(noticeAt).getTime()) return null;
  return answer;
}
