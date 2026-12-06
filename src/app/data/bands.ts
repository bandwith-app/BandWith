import { uuidToNumericId } from '@/lib/numericId';
import type { BandWithMembers } from '@/lib/services/bands';

// Bands data types
export interface Band {
  id: number;
  name: string;
  role: 'ADMIN' | 'MEMBER';
  initials: string;
  members: number;
  genre: string;
  plan: 'Free' | 'Pro';
  /** The band's logo, when it has one (`bands.logo_url`). */
  logoUrl?: string | null;
}

/** "Hudson Line" → "HL". */
export const bandInitials = (name: string): string =>
  name.split(' ').filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

/**
 * The band as the app shell lists it (header, identity hub, band switcher).
 * One mapping for all of them, so a field cannot be missing from one list.
 */
export const toUiBand = (
  b: Pick<BandWithMembers, 'id' | 'name' | 'user_role' | 'member_count' | 'genre' | 'plan' | 'logo_url'>,
): Band => ({
  id: uuidToNumericId(b.id),
  name: b.name,
  role: b.user_role === 'admin' ? 'ADMIN' : 'MEMBER',
  initials: bandInitials(b.name),
  members: b.member_count,
  genre: b.genre || '',
  plan: b.plan === 'pro' || b.plan === 'enterprise' ? 'Pro' : 'Free',
  logoUrl: b.logo_url || null,
});
