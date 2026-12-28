// Supabase Edge Function for inviting members.
// Creates (or refreshes) a pending row in band_invitations. Existing users
// accept it in-app; new users get a link with the invitation token.
//
// SECURITY: the caller must be a signed-in, active ADMIN of `bandId`.
// Admin role can only be granted by an admin; invitees default to 'member'.

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import {
  adminClient,
  corsHeaders,
  errorResponse,
  HttpError,
  json,
  requireBandAdmin,
  requireCaller,
} from "../_shared/auth.ts";
import { callerDeletionRefusal } from "../_shared/deletion-gate.ts";
import { inviteEmail, isMaskedEmail, matchMaskedInvite, inviteLink } from "../_shared/invite-email.ts";

interface InviteRequest {
  email?: string;
  /** Existing user picked from member search (the client only sees a masked email). */
  userId?: string;
  /**
   * "Send again" for an invite already in the band's list (232: an account's
   * address is masked there): the server reads the address and role itself.
   */
  invitationId?: string;
  bandId: string;
  bandName?: string;
  role?: string;
  inviterName?: string;
  /** 220: the name and instrument the admin typed for the person (migration 293). */
  inviteeName?: string;
  inviteeInstrument?: string;
}

/** A short text the admin typed, trimmed and capped (293's column checks). */
const detail = (v: unknown, max: number): string | null => {
  if (typeof v !== "string") return null;
  const s = v.trim().slice(0, max);
  return s ? s : null;
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseAdmin = adminClient();
    const caller = await requireCaller(req, supabaseAdmin);
    // 180 round 8: nobody is invited in the name of an account being deleted.
    const deleting = await callerDeletionRefusal(supabaseAdmin, caller);
    if (deleting) return json(deleting.body, deleting.status);

    const body = (await req.json()) as InviteRequest;
    const { email, userId, invitationId } = body;
    let { bandId, role } = body;
    // A masked address ("ni•••@…", search or Invited list) is never one (232).
    let normalizedEmail = inviteEmail(email);
    if (!normalizedEmail && typeof invitationId === "string" && invitationId) {
      const { data: inv, error: invError } = await supabaseAdmin
        .from("band_invitations")
        .select("band_id, email, role")
        .eq("id", invitationId)
        .maybeSingle();
      if (invError) throw invError;
      if (!inv || (bandId && inv.band_id !== bandId)) throw new HttpError(404, "Invitation not found");
      bandId = inv.band_id;
      role = role ?? inv.role;
      normalizedEmail = inviteEmail(inv.email);
    }
    // Builds shipped before 232 send "Send again" with the masked address the
    // Invited list shows: once the caller is known to run the band, take the
    // band's one open invite behind that mask.
    if (!normalizedEmail && !invitationId && !userId && typeof email === "string" && isMaskedEmail(email) && bandId) {
      if (caller.kind === "user") {
        await requireBandAdmin(supabaseAdmin, caller.id, bandId);
      }
      const { data: open, error: openError } = await supabaseAdmin
        .from("band_invitations")
        .select("email, role")
        .eq("band_id", bandId)
        .in("status", ["pending", "expired", "declined"]);
      if (openError) throw openError;
      const hit = matchMaskedInvite(email, (open ?? []) as { email: string; role: string | null }[]);
      if (hit) {
        normalizedEmail = inviteEmail(hit.email);
        role = role ?? hit.role ?? undefined;
      }
    }
    if (!normalizedEmail && !invitationId && typeof userId === "string" && userId) {
      const { data: target, error: targetError } = await supabaseAdmin
        .from("profiles")
        .select("email")
        .eq("id", userId)
        .maybeSingle();
      if (targetError) throw targetError;
      normalizedEmail = inviteEmail(target?.email);
    }
    if (!normalizedEmail || !bandId) {
      throw new HttpError(400, "Missing or invalid email or bandId");
    }

    if (caller.kind === "user") {
      await requireBandAdmin(supabaseAdmin, caller.id, bandId);
    }

    const memberRole = role === "admin" ? "admin" : "member";

    // Use the band's real name from the DB, never the client-supplied one.
    const { data: band, error: bandError } = await supabaseAdmin
      .from("bands")
      .select("id, name")
      .eq("id", bandId)
      .maybeSingle();
    if (bandError) throw bandError;
    if (!band) throw new HttpError(404, "Band not found");

    // Look the user up by email in profiles (auth.admin.listUsers() only returns
    // the first page of 50 users, so existing users were missed beyond that).
    // ilike for case-insensitivity, with % and _ escaped so they match literally.
    const emailPattern = normalizedEmail.replace(/[\\%_]/g, (c) => `\\${c}`);
    const { data: profileMatches, error: profileError } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .ilike("email", emailPattern)
      .limit(1);
    if (profileError) throw profileError;
    const existingProfile = profileMatches?.[0] ?? null;

    if (existingProfile) {
      const { data: membership, error: membershipError } = await supabaseAdmin
        .from("band_members")
        .select("id, is_active")
        .eq("band_id", bandId)
        .eq("user_id", existingProfile.id)
        .maybeSingle();
      if (membershipError) throw membershipError;
      if (membership && membership.is_active !== false) {
        throw new HttpError(409, "Already a member of this band");
      }
    }

    const invitedBy = caller.kind === "user" ? caller.id : null;
    const upsertInvitation = async () => {
      const { data, error } = await supabaseAdmin
        .from("band_invitations")
        .upsert({
          band_id: bandId,
          email: normalizedEmail,
          role: memberRole,
          status: "pending",
          invited_by: invitedBy,
          accepted_at: null,
          accepted_by: null,
          expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          // A fresh invite gets its own reminder / expiry email (064).
          reminder_sent_at: null,
          expiry_notified_at: null,
        }, { onConflict: "band_id,email" })
        .select("token")
        .single();
      if (error) throw error;
      return data.token as string;
    };

    // 220: the name and instrument typed for the invite, in their own write so
    // the invite still goes out on a database without migration 293; the app
    // says when they did not save (detailsSaved false).
    const inviteeName = detail(body.inviteeName, 120);
    const inviteeInstrument = detail(body.inviteeInstrument, 80);
    const saveDetails = async (): Promise<boolean | undefined> => {
      if (!inviteeName && !inviteeInstrument) return undefined;
      const { error } = await supabaseAdmin
        .from("band_invitations")
        .update({ invitee_name: inviteeName, invitee_instrument: inviteeInstrument })
        .eq("band_id", bandId)
        .eq("email", normalizedEmail);
      if (error) console.warn("[invite-member] invitee details not saved:", error.message);
      return !error;
    };
    const appUrl = (Deno.env.get("APP_URL") ?? Deno.env.get("SITE_URL") ?? "").replace(/\/+$/, "");

    if (existingProfile) {
      // Existing account: record a pending invitation; the user accepts it
      // in-app (banner on launch). Previously they were added without consent.
      // Dec 20 feedback 201: they get the email too (the app sends it with
      // this token, send-email reads the address from the row), so someone
      // with notifications off still hears of it. The admin already sees this
      // token in the Invited list (bw_band_invitations).
      const existingToken = await upsertInvitation();
      const existingDetails = await saveDetails();
      // In-app notification (and push, via the notifications trigger).
      const { error: notifyError } = await supabaseAdmin.from("notifications").insert({
        user_id: existingProfile.id,
        band_id: bandId,
        type: "invite_received",
        title: `Invitation to join ${band.name}`,
        body: "Open BandWith to accept or decline.",
        data: { band_id: bandId, band_name: band.name, invited_by: invitedBy },
        priority: "high",
      });
      if (notifyError) console.warn("[invite-member] notification not created:", notifyError.message);
      return json({
        success: true,
        userExists: true,
        userId: existingProfile.id,
        token: existingToken,
        inviteUrl: appUrl ? inviteLink(appUrl, existingToken, Deno.env.get("INVITE_PATH")) : null,
        bandName: band.name,
        ...(existingDetails === undefined ? {} : { detailsSaved: existingDetails }),
      });
    }

    // New user: create the invitation and hand back its link. The app sends
    // the email (send-email "onboarding_invite") and the admin can also share
    // the link or code directly. The invitee signs up normally, then accepts
    // with bw_accept_invitation(token). (auth.admin.inviteUserByEmail is no
    // longer used: it pre-created the account and returned the session in the
    // URL fragment, which the PKCE-only app rejects.)
    const token = await upsertInvitation();
    const details = await saveDetails();
    const inviteUrl = appUrl ? inviteLink(appUrl, token, Deno.env.get("INVITE_PATH")) : null;

    return json({
      success: true,
      invited: true,
      token,
      inviteUrl,
      bandName: band.name,
      ...(details === undefined ? {} : { detailsSaved: details }),
    });
  } catch (error) {
    return errorResponse(error);
  }
});
