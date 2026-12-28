import { personName } from '@/lib/personName';
import { getQuoteLinkState } from './quoteLinks';

type Member = { user_id?: string | null; profile?: unknown };

/** Who in the band recorded the client's yes (a phone call, say); null: the client's own, or it couldn't be read. */
export async function quoteMarkedBy(quoteId: string, members: readonly Member[]): Promise<string | null> {
  try {
    const { data } = await getQuoteLinkState(quoteId);
    const yes = (data?.activity ?? []).filter((a) => a.kind === 'accepted').slice(-1)[0];
    const m = yes?.actor_id ? members.find((x) => x.user_id === yes.actor_id) : undefined;
    return m ? personName(m.profile as Parameters<typeof personName>[0]) || null : null;
  } catch {
    return null;
  }
}
