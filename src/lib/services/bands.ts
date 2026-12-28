import { supabase } from '../supabase';
import { BAND_MEMBER_COLUMNS, attachMemberFees } from './bandMemberFees';
import { planRefusal } from '@/lib/userError';
import { requireWritten } from '@/lib/saveAction';
import { deleteBandRow } from './deleteRow';
import { t } from '@/lib/i18n';
import { BAND_PUBLIC_COLUMNS, attachBandPrivate } from './bandPrivate';
import { placeCurrency, type CurrencyCode } from '@/lib/currency';

// Types
export interface Band {
  id: string;
  name: string;
  slug?: string;
  logo_url?: string;
  description?: string;
  genre?: string;
  website?: string;
  created_by?: string;
  plan?: string;
  standard_lineup_size?: number;
  /** Free-form band settings (jsonb, readable by every member): `stage_units` (src/lib/stageUnits.ts). */
  settings?: Record<string, unknown> | null;
  /** IANA name (216): where the band is, when it has no country. */
  time_zone?: string | null;
  /** 'metric' | 'imperial' as the venue reads it (362, bw_my_stage_units). */
  stage_units_auto?: string | null;
  core_musician_fee?: number;
  additional_musician_fee?: number;
  ceremony_musician_fee?: number;
  cocktail_musician_fee?: number;
  dj_hourly_rate?: number;
  production_standard_fee?: number;
  production_pro_fee?: number;
  production_extra_location_fee?: number;
  travel_rate_per_km?: number;
  home_base_address?: string;
  home_base_latitude?: number;
  home_base_longitude?: number;
  pricing_currency?: string;
  pricing_rules?: {
    low_season_multiplier?: number;
    mid_season_multiplier?: number;
    peak_season_multiplier?: number;
    margin_divisor?: number;
    rounding_step?: number;
    default_vat_rate?: number;
    default_deposit_rate?: number;
    [key: string]: any;
  };
  extra_services?: any[];
  created_at: string;
  updated_at: string;
}

export interface BandMember {
  id: string;
  band_id: string;
  user_id: string;
  role: 'admin' | 'member';
  instrument?: string;
  stage_name?: string;
  /** From bw_band_member_fees (076): all rows for admins, own row for members. */
  default_fee?: number;
  fee_percentage?: number;
  is_active: boolean;
  joined_at: string;
  left_at?: string;
  // Joined data
  profile?: {
    id: string;
    email: string;
    full_name?: string;
    avatar_url?: string;
    sub_tier?: string | null;
    /** The person's own instrument (profile), shown when the band has none set. */
    instrument?: string | null;
    /** Their own words about themselves (profile), shown on their member page. */
    bio?: string | null;
  } | null;
}

export interface BandWithMembers extends Band {
  members: BandMember[];
  member_count: number;
  user_role: 'admin' | 'member';
}

export interface Invitation {
  id: string;
  band_id: string;
  email: string;
  role: 'admin' | 'member';
  status: 'pending' | 'accepted' | 'expired';
  token: string;
  created_at: string;
}

// ============================================
// BANDS CRUD
// ============================================

/** Feet or meters for each of my bands, by the database's one rule (362). Empty without it, or with no signal. */
const stageUnitsOfMine = async (): Promise<Map<string, string>> => {
  try {
    const { data, error } = await supabase.rpc('bw_my_stage_units');
    return new Map(error || !Array.isArray(data) ? [] : data.map((r: { band_id: string; units: string }) => [r.band_id, r.units] as const));
  } catch {
    return new Map();
  }
};

/**
 * Fetch all bands for the current user, including members and role.
 * Uses a single query to get band_members, then batches the member fetching
 * to avoid N+1 query problems.
 */
export const getBands = async (): Promise<{ data: BandWithMembers[] | null; error: Error | null }> => {
  try {
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    
    if (authError) {
      console.error('Auth error in getBands:', authError.message);
      throw new Error(`Auth error: ${authError.message}`);
    }
    
    if (!user) {
      throw new Error('Not authenticated');
    }

    const { data, error } = await supabase
      .from('band_members')
      .select(`
        band_id,
        role,
        bands (
          ${BAND_PUBLIC_COLUMNS}
        )
      `)
      .eq('user_id', user.id)
      .eq('is_active', true);

    if (error) {
      console.error('Supabase error fetching band_members:', error.message, error.code);
      throw error;
    }

    // Handle case where user has no bands
    if (!data || data.length === 0) {
      return { data: [], error: null };
    }

    // Collect all band IDs
    const bandIds = data.map((item: any) => item.band_id).filter(Boolean);
    
    // Batch-fetch all members for all bands in one query
    const { data: allMembers, error: membersError } = await supabase
      .from('band_members')
      .select(`
        ${BAND_MEMBER_COLUMNS},
        profile:profiles (
          id,
          email,
          full_name,
          avatar_url,
          phone,
          instrument,
          sub_tier
        )
      `)
      .in('band_id', bandIds)
      .eq('is_active', true);

    if (membersError) {
      console.error('[getBands] Error batch-loading members:', membersError);
    }

    // Fees come from bw_band_member_fees (076), never from the table.
    const membersWithFees = allMembers ? await attachMemberFees(allMembers as any[]) : null;

    // Group members by band_id
    const membersByBandId: Record<string, any[]> = {};
    if (membersWithFees) {
      for (const member of membersWithFees) {
        const bid = member.band_id;
        if (!membersByBandId[bid]) membersByBandId[bid] = [];
        membersByBandId[bid].push(member);
      }
    }

    // Banking, tax and pricing come from bw_band_private (077), admins only.
    const bandRows = data.map((item: any) => item.bands).filter(Boolean);
    const [withPrivate, units] = await Promise.all([attachBandPrivate(bandRows), stageUnitsOfMine()]);
    const bandsWithPrivate = new Map(withPrivate.map((b: any) => [b.id, b]));

    // Transform data
    const bands = data
      .map((item: any) => {
        const band = item.bands ? bandsWithPrivate.get(item.bands.id) : null;
        if (!band) return null;
        
        const members = membersByBandId[band.id] || [];
        
        return {
          ...band,
          ...(units.has(band.id) ? { stage_units_auto: units.get(band.id) } : {}),
          user_role: item.role,
          member_count: members.length || 0,
          members: members || [],
        } as BandWithMembers;
      })
      .filter(b => b !== null) as BandWithMembers[];

    return { data: bands, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

/**
 * Fetch a single band by ID with its members.
 */
export const getBand = async (bandId: string): Promise<{ data: BandWithMembers | null; error: Error | null }> => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { data: publicBand, error: bandError } = await supabase
      .from('bands')
      .select(BAND_PUBLIC_COLUMNS)
      .eq('id', bandId)
      .single();

    if (bandError) throw bandError;
    const [band] = await attachBandPrivate([publicBand as any]);

    // Get members with profiles
    const { data: rawMembers, error: membersError } = await supabase
      .from('band_members')
      .select(`
        ${BAND_MEMBER_COLUMNS},
        profile:profiles (
          id,
          email,
          full_name,
          avatar_url,
          instrument,
          sub_tier
        )
      `)
      .eq('band_id', bandId)
      .eq('is_active', true);

    if (membersError) throw membersError;
    const members = await attachMemberFees((rawMembers || []) as any[]);

    // Get user's role in this band
    const userMember = members.find(m => m.user_id === user.id);

    return {
      data: {
        ...band,
        members,
        member_count: members.length,
        user_role: userMember?.role || 'member',
      },
      error: null,
    };
  } catch (error: any) {
    return { data: null, error };
  }
};

/** The device's IANA time zone, or null when the runtime does not say. */
function deviceTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

/**
 * Create a new band. The DB trigger `handle_new_band` will automatically
 * add the creator as an 'admin' member in band_members.
 */
export const createBand = async (bandData: {
  name: string;
  description?: string;
  logo_url?: string;
  genre?: string;
  website?: string;
  home_base_address?: string;
  /** What its fees and quotes are in; without it, the currency of where the device is. */
  currency?: CurrencyCode;
  /** What its creator plays in it (their own row in the band, made by the server). */
  instrument?: string;
}): Promise<{ data: Band | null; error: Error | null }> => {
  try {
    if (!bandData.name?.trim()) throw new Error('Band name is required');
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    // Generate a unique slug
    const slugBase = bandData.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const slug = `${slugBase}-${Date.now().toString(36)}`;

    const row = {
      name: bandData.name,
      description: bandData.description || null,
      logo_url: bandData.logo_url || null,
      genre: bandData.genre?.trim() || null,
      website: bandData.website?.trim() || null,
      home_base_address: bandData.home_base_address?.trim() || null,
      slug,
      created_by: user.id,
      // Never the column's default, which is euros (Dec 22). Only the currency: a band
      // with nothing else here has no price list yet (isNeverSavedPricing). 077's
      // trigger copies it to pricing_currency, which every member reads.
      pricing_settings: { currency: bandData.currency ?? placeCurrency() },
    };
    // The band's own time zone sets its month for the plan counts (216).
    // A server without the column yet (42703) still creates the band.
    const timeZone = deviceTimeZone();
    const insertBand = (values: typeof row & { time_zone?: string }) =>
      supabase.from('bands').insert(values).select(BAND_PUBLIC_COLUMNS).single();
    let { data, error } = await insertBand(timeZone ? { ...row, time_zone: timeZone } : row);
    if (error && timeZone && (error as { code?: string }).code === '42703') {
      ({ data, error } = await insertBand(row));
    }

    if (error) throw error;

    if (bandData.instrument && data) {
      const { error: memberError } = await supabase
        .from('band_members')
        .upsert({ band_id: data.id, user_id: user.id, role: 'admin', instrument: bandData.instrument }, { onConflict: 'band_id,user_id' });
      // The band is made: what they play can still be set on their own page.
      if (memberError) console.warn('[Bands] Saving what the creator plays failed:', memberError);
    }

    return { data, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

/** The band's logo and home base as saved now (a light read, for the Pricing sheet's Save). */
export const getBandBrandingDetails = async (
  bandId: string,
): Promise<{ data: { logo_url: string | null; home_base_address: string | null } | null; error: Error | null }> => {
  try {
    const { data, error } = await supabase.from('bands').select('logo_url, home_base_address').eq('id', bandId).single();
    if (error) throw error;
    return { data: data as { logo_url: string | null; home_base_address: string | null }, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

export const updateBand = async (
  bandId: string,
  // logo_url: null takes the logo away (leaving the key out keeps it).
  updates: Partial<Omit<Band, 'logo_url'>> & { logo_url?: string | null }
): Promise<{ data: Band | null; error: Error | null }> => {
  try {
    const { data, error } = await supabase
      .from('bands')
      .update(updates)
      .eq('id', bandId)
      .select(BAND_PUBLIC_COLUMNS)
      .single();

    if (error) throw error;
    const [band] = await attachBandPrivate([data as any]);

    // If band name was updated, keep chats of type 'band' in sync
    if (updates.name) {
      await supabase
        .from('chats')
        .update({ name: updates.name, updated_at: new Date().toISOString() })
        .eq('band_id', bandId)
        .eq('type', 'band');
    }

    return { data: band, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

/**
 * Update pricing and logistics formulas strictly scoped to the bandId.
 */
export const updateBandPricing = async (
  bandId: string,
  pricing: Partial<Band>
): Promise<{ data: Band | null; error: Error | null }> => {
  return updateBand(bandId, pricing);
};

export const deleteBand = async (bandId: string): Promise<{ error: Error | null }> => {
  try {
    const { data, error } = await supabase
      .from('bands')
      .delete()
      .eq('id', bandId)
      .select('id');

    if (error) throw error;
    // A delete the database refused quietly (not an admin any more) removes
    // no row: that is not "deleted" (Dec 20 feedback 216).
    if (Array.isArray(data) && data.length === 0) throw new Error('Band not deleted');

    return { error: null };
  } catch (error: any) {
    return { error };
  }
};

// ============================================
// BAND MEMBERS
// ============================================

/**
 * Who is in a band, names only: for a band that is not the selected one
 * (an admin publishing that band's proposal, Codex #297 B4). No fees.
 */
export const getBandRoster = async (
  bandId: string,
): Promise<{ data: { user_id: string | null; profile: { id?: string; full_name?: string | null; email?: string | null; avatar_url?: string | null } | null }[] | null; error: Error | null }> => {
  const { data, error } = await supabase
    .from('band_members')
    .select('user_id, profile:profiles (id, full_name, email, avatar_url)')
    .eq('band_id', bandId)
    .eq('is_active', true)
    .order('joined_at', { ascending: true });
  if (error) return { data: null, error: error as unknown as Error };
  return { data: ((data || []) as any[]).map((m) => ({ user_id: m.user_id ?? null, profile: m.profile || null })), error: null };
};

export const getBandMembers = async (bandId: string): Promise<{ data: BandMember[] | null; error: Error | null }> => {
  try {
    const { data, error } = await supabase
      .from('band_members')
      .select(`
        ${BAND_MEMBER_COLUMNS},
        profile:profiles (
          id,
          email,
          full_name,
          avatar_url,
          phone,
          instrument,
          bio,
          sub_tier
        )
      `)
      .eq('band_id', bandId)
      .eq('is_active', true)
      .order('joined_at', { ascending: true });

    if (error) throw error;

    // Ensure profiles with null joins don't crash the UI
    const safeData = (await attachMemberFees((data || []) as any[])).map((m: any) => ({
      ...m,
      profile: m.profile || null,
    })) as BandMember[];

    return { data: safeData, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

export const addBandMember = async (
  bandId: string,
  userId: string,
  role: 'admin' | 'member' = 'member',
  instrument?: string
): Promise<{ data: BandMember | null; error: Error | null }> => {
  try {
    const { data, error } = await supabase
      .from('band_members')
      .insert({
        band_id: bandId,
        user_id: userId,
        role,
        instrument: instrument || null,
      })
      .select(BAND_MEMBER_COLUMNS)
      .single();

    if (error) throw error;

    return { data, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

export const updateBandMember = async (
  memberId: string,
  updates: Partial<BandMember>
): Promise<{ data: BandMember | null; error: Error | null }> => {
  try {
    const { data, error } = await supabase
      .from('band_members')
      .update(updates)
      .eq('id', memberId)
      .select(BAND_MEMBER_COLUMNS)
      .single();

    if (error) throw error;

    return { data, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

/**
 * Dec 20 feedback 219: a write the server quietly refused (row-level
 * security: the caller is no longer an admin) changes 0 rows and answers no
 * error. Member writes ask for the rows back, so 0 rows fails with this.
 */
export const notAdminAnyMore = () => t('Not saved: you’re not an admin anymore.');

export const removeBandMember = async (memberId: string, bandId?: string): Promise<{ error: Error | null }> => {
  try {
    // Hard delete from band_members; the row back proves it went (219), and
    // a lost reply tried again is recognised (with the band's id).
    await deleteBandRow({ table: 'band_members', id: memberId, bandId, refused: notAdminAnyMore(), couldNotCheck: t('Couldn’t check if they were removed.') });
    return { error: null };
  } catch (error: any) {
    return { error };
  }
};

// ============================================
// INVITATIONS
// ============================================

/**
 * @deprecated Use `inviteToBand` from `./invitations`. Kept for old imports:
 * everyone now joins by accepting an invitation (band_invitations).
 */
export const inviteMember = async (
  bandId: string,
  email: string,
  role: 'admin' | 'member' = 'member'
): Promise<{ data: { userId?: string; invited: boolean } | null; error: Error | null }> => {
  try {
    const { inviteToBand } = await import('./invitations');
    const result = await inviteToBand({ bandId, email: email.toLowerCase().trim(), role });
    return { data: { invited: result.kind === 'invited' }, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

/**
 * Add an existing user directly to a band as a member.
 */
export const addExistingUserToBand = async (
  bandId: string,
  userId: string,
  role: 'admin' | 'member' = 'member',
  instrument?: string
): Promise<{ error: Error | null }> => {
  try {
    // Check if user is already an active member
    const { data: existingMember } = await supabase
      .from('band_members')
      .select('id, is_active')
      .eq('band_id', bandId)
      .eq('user_id', userId)
      .maybeSingle();

    if (existingMember) {
      if (existingMember.is_active) {
        throw new Error('This user is already a member of this band');
      }
      // Reactivate the member
      const { error } = await supabase
        .from('band_members')
        .update({ is_active: true, role, left_at: null })
        .eq('id', existingMember.id);
      if (error) throw error;
    } else {
      // Add new member
      const { error } = await supabase
        .from('band_members')
        .insert({
          band_id: bandId,
          user_id: userId,
          role,
          instrument: instrument || null,
          is_active: true,
        });
      if (error) throw error;
    }

    return { error: null };
  } catch (error: any) {
    return { error };
  }
};

// ============================================
// UTILITY FUNCTIONS
// ============================================

export const checkBandAccess = async (
  bandId: string,
  requiredRole?: 'admin' | 'member'
): Promise<{ hasAccess: boolean; role: string | null; error: Error | null }> => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { hasAccess: false, role: null, error: new Error('Not authenticated') };

    const { data, error } = await supabase
      .from('band_members')
      .select('role')
      .eq('band_id', bandId)
      .eq('user_id', user.id)
      .eq('is_active', true)
      .single();

    if (error) return { hasAccess: false, role: null, error };

    const hasAccess = requiredRole ? data.role === requiredRole || data.role === 'admin' : true;

    return { hasAccess, role: data.role, error: null };
  } catch (error: any) {
    return { hasAccess: false, role: null, error };
  }
};

// Alias for removeBandMember
export const removeMember = removeBandMember;

/**
 * Admin: a member's instrument in this band and their default gig fee.
 * Only admins may change fees (071 trigger, 073 update policy); the fee is
 * never read back from the table (079), so the caller keeps what it sent.
 */
export const updateMemberBandDetails = async (
  memberId: string,
  details: { instrument: string | null; default_fee: number | null }
): Promise<{ error: Error | null }> => {
  try {
    // Only the id comes back (the fee is never read back, 079); 0 rows = refused (219).
    requireWritten(
      await supabase
        .from('band_members')
        .update({ instrument: details.instrument, default_fee: details.default_fee })
        .eq('id', memberId)
        .select('id'),
      notAdminAnyMore(),
    );
    return { error: null };
  } catch (error: any) {
    return { error };
  }
};

// Update member role
export const updateMemberRole = async (
  memberId: string,
  role: 'admin' | 'member'
): Promise<{ error: Error | null }> => {
  try {
    // 0 rows back = refused, and the role did not change (219).
    requireWritten(await supabase.from('band_members').update({ role }).eq('id', memberId).select('id'), notAdminAnyMore());
    return { error: null };
  } catch (error: any) {
    // 161: no room for another admin on the band's plan (the prompt opens too).
    return { error: planRefusal(error) ?? error };
  }
};

// Search for people to invite (band admins only). Runs server-side in
// bw_search_invitable_users: 3+ characters, 8 results, emails masked unless
// the exact address is typed, current members excluded.
export const searchUsers = async (
  query: string,
  bandId: string
): Promise<{
  data: { id: string; email: string; email_exact: boolean; full_name?: string; avatar_url?: string }[] | null;
  error: Error | null;
}> => {
  try {
    if (!query || query.trim().length < 3 || !bandId) {
      return { data: [], error: null };
    }
    const { data, error } = await supabase.rpc('bw_search_invitable_users', {
      p_band_id: bandId,
      p_query: query.trim(),
    });
    if (error) throw error;
    const rows = (data || []) as {
      id: string; full_name: string | null; avatar_url: string | null; email_hint: string; email_exact: boolean;
    }[];
    return {
      data: rows.map((r) => ({
        id: r.id,
        email: r.email_hint,
        email_exact: r.email_exact,
        full_name: r.full_name ?? undefined,
        avatar_url: r.avatar_url ?? undefined,
      })),
      error: null,
    };
  } catch (error: any) {
    return { data: null, error };
  }
};

// Get band members for chat - includes members of the current band
export const getBandMembersForChat = async (
  bandId: string
): Promise<{ data: { id: string; email: string; full_name?: string; avatar_url?: string; role?: string; instrument?: string }[] | null; error: Error | null }> => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { data: [], error: null };

    const { data: members, error } = await supabase
      .from('band_members')
      .select(`
        user_id,
        role,
        instrument,
        profiles:user_id (
          id,
          email,
          full_name,
          avatar_url
        )
      `)
      .eq('band_id', bandId)
      .eq('is_active', true)
      .neq('user_id', user.id);

    if (error) throw error;

    const result = (members || [])
      .filter((m: any) => m.profiles)
      .map((m: any) => ({
        id: m.profiles.id,
        email: m.profiles.email,
        full_name: m.profiles.full_name,
        avatar_url: m.profiles.avatar_url,
        role: m.role,
        instrument: m.instrument,
      }));

    return { data: result, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

