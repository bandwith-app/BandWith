// Photo of a page of music → notes, for the app's photo-to-notes screen.
//
// POST /functions/v1/score-photo   (signed-in members only)
//   { op: 'start', bandId, pages, rights: true }        → { jobId, left }
//   { op: 'read', jobId, page, width, height, image }   → 202 { reading: true, left }
//   { op: 'status', jobId }                             → { left, pages: [{ page, state, canRetry, first, second }] }
//   { op: 'close', jobId, accepted }                    → { closed: true }
//
// `image` is one page as base64 JPEG. It goes to the model and is never
// stored or logged; the two readings wait in the database (322) until the
// person closes the job, 48 hours at most. Reading takes a minute or more, so
// it goes on after the answer and the app asks for the status.
//
// The key is the server secret ANTHROPIC_API_KEY and never reaches the app.
// Without it the function answers { configured: false }. It also refuses
// every band that is not on the list (322, docs/flags.md: nobody is, until the
// owner says so). SCORE_PHOTO_MODEL (optional) names another model.
//
// Deploy with: supabase functions deploy score-photo --no-verify-jwt
// (the caller is checked in code, see _shared/auth.ts).

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import Anthropic from "npm:@anthropic-ai/sdk@1.25.0";
import { adminClient, corsHeaders, errorResponse, HttpError, json, requireCaller } from "../_shared/auth.ts";
import { READ_TIMEOUT_MS, SCORE_PHOTO_MODEL, type ReadingPass } from "../_shared/score-photo.ts";
import { handleScorePhoto } from "./handler.ts";
import { pageRequest, readAnswer, type PagePhoto } from "./model.ts";

declare const EdgeRuntime: { waitUntil(work: Promise<unknown>): void };

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const admin = adminClient();
    const key = (Deno.env.get("ANTHROPIC_API_KEY") ?? "").trim();
    const model = (Deno.env.get("SCORE_PHOTO_MODEL") ?? "").trim() || SCORE_PHOTO_MODEL;
    const client = key ? new Anthropic({ apiKey: key, maxRetries: 1, timeout: READ_TIMEOUT_MS }) : null;
    return await handleScorePhoto(req, {
      caller: async (r) => {
        const caller = await requireCaller(r, admin);
        if (caller.kind !== "user") throw new HttpError(403, "Only for a signed-in person");
        return caller.id;
      },
      rpc: async (fn, args) => {
        const { data, error } = await admin.rpc(fn, args);
        if (error) {
          console.error(`[score-photo] ${fn} failed: ${error.code ?? ""}`);
          throw new HttpError(503, "Not available right now");
        }
        return data;
      },
      read: client && (async (pass: ReadingPass, photo: PagePhoto) => {
        // The retry of a failed call must also end inside the worker's life.
        const signal = AbortSignal.timeout(READ_TIMEOUT_MS);
        return readAnswer(await client.beta.messages.stream(pageRequest(pass, photo, model), { signal }).finalMessage());
      }),
      background: (work) => EdgeRuntime.waitUntil(work),
      json,
      warn: (m) => console.warn(m),
    });
  } catch (e) {
    return errorResponse(e);
  }
});
