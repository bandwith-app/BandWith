import { describe, it, expect, vi } from 'vitest';
import { isGone } from '@/lib/chatsGone';
import { goneNotice } from '@/lib/leftBandNotice';
import { withLeftMembers } from '@/lib/lineupLeft';
import de from '@/lib/i18n/locales/de';
import es from '@/lib/i18n/locales/es';
import fr from '@/lib/i18n/locales/fr';
import it_ from '@/lib/i18n/locales/it';
import pt from '@/lib/i18n/locales/pt';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase', () => ({ supabase: { rpc } }));

/** Second walk of journey H (2-H.md). */
describe('H2: the chats of a band that went', () => {
  const gone = { bandIds: ['b1'] };
  it('band, group and event chats go; a direct chat and another band stay', () => {
    expect(['band', 'group', 'event'].every((type) => isGone({ id: 'c', band_id: 'b1', type }, gone))).toBe(true);
    expect(isGone({ id: 'c', band_id: 'b1', type: 'direct' }, gone)).toBe(false);
    expect(isGone({ id: 'c', band_id: 'b2', type: 'band' }, gone)).toBe(false);
  });
});

describe('H3: a notice of a band I am no longer in', () => {
  const mine = [{ id: 'b2' }];
  it('a closed question names the band; my own leaving or removal is still read', () => {
    expect(goneNotice({ type: 'rehearsal_poll', band_id: 'b1', data: { band_left: 'Velvet Static' } }, mine)).toEqual({ own: false, band: 'Velvet Static' });
    expect(goneNotice({ type: 'member_left', band_id: 'b1', data: { removed: true } }, mine)).toEqual({ own: true });
    expect(goneNotice({ type: 'member_left', band_id: 'b1', data: { left_self: true } }, mine)).toEqual({ own: true });
  });
  it('not somebody else’s leaving, nor a band I am in', () => {
    expect(goneNotice({ type: 'member_left', band_id: 'b1', data: { removed: true, member_user_id: 'u' } }, mine)).toBeNull();
    expect(goneNotice({ type: 'member_left', band_id: 'b2', data: { removed: true } }, mine)).toBeNull();
  });
});

describe('H1: somebody on a lineup who left the band', () => {
  it('has their name and is marked as left; the others are untouched', () => {
    const lineups = { e1: [{ userId: 'u-marta', name: 'Member' }, { userId: 'me', name: 'Leo M.' }] };
    const out = withLeftMembers(lineups, [{ id: 'e1', band_id: 'b1' }], [{ id: 'b1', members: [{ user_id: 'me' }] }], new Map([['u-marta', 'Marta C.']]));
    expect(out.e1).toEqual([{ userId: 'u-marta', name: 'Marta C.', left: true }, { userId: 'me', name: 'Leo M.' }]);
  });
  it('a band whose roster is not here says nothing', () => {
    const lineups = { e1: [{ userId: 'x', name: 'Member' }] };
    expect(withLeftMembers(lineups, [{ id: 'e1', band_id: 'b9' }], [], new Map())).toBe(lineups);
  });
});

describe('H7: a band left that still owes', () => {
  it('says so when a played gig is unpaid', async () => {
    const { getFormerBandMoney } = await import('@/lib/services/formerMoney');
    const row = { band_id: 'b1', band_name: 'Velvet Static', currency: 'USD', event_id: 'e', event_date: '2020-01-01', paid_at: null, cancelled: false };
    rpc.mockResolvedValue({ data: [row, { ...row, band_id: 'b2', paid_at: '2020-02-01' }], error: null });
    expect((await getFormerBandMoney()).bands.map((b) => b.owed)).toEqual([true, false]);
  });
});

describe('H8: no he or she for a person', () => {
  const keys = [
    '{name} has no account: tell them yourself.',
    '{name} has no account and no phone or email: tell them yourself. The spots open again.',
    'No phone or email saved for {name}: tell them yourself.',
    '{name} has no account. Tell them the gig is off.',
    'We didn’t email {name}. Tell them the gig is off.',
    'Their spot is open on these gigs. Find a sub on each:',
    'Their spot opens on 1 gig: you find a sub there, and the other admins are told.',
    'Their spot opens on {count} gigs: you find a sub on each, and the other admins are told.',
    '{name} gets a notification and says if they’re in.',
    'They said yes to that spot. Cancel that request first to ask them for this one.',
    'They said yes',
    'They said no',
    'Their part',
    '{name}’s device is the stage manager. Take over? Their audio stops.',
    'Email not sent to {name}. Share the invite so they can join.',
    '{name} is still in the band. Not removed',
    'Saved. {name} was added meanwhile and stays on the lineup.',
    '{name} joined {band}',
    '{name} left',
  ];
  // Words that say he or she, or agree with one of the two, in each language's old sentences.
  const gendered: Record<string, RegExp> = {
    de: /(^|\s)(Er|er|Sein|sein|ihm|ihn) /,
    pt: /(dele|adicionado|removido)\b/i,
    fr: /(^|\s)(Il|il) |il ou elle|ajouté|sorti$|retiré$/,
    it: /(rimosso|aggiunto|entrato|uscito)\b/i,
    es: /(se quitó|se añadió mientras)/i,
  };
  it.each(Object.keys(gendered))('%s', (lang) => {
    const dict = ({ de, es, fr, it: it_, pt } as unknown as Record<string, Record<string, string>>)[lang];
    const bad = keys.map((k) => dict[k] ?? '').filter((v) => gendered[lang].test(v));
    expect(bad).toEqual([]);
  });
});
