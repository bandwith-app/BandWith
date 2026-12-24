// The rules of `score-photo`, without the network: who may call, what is
// answered, when the model runs. index.ts gives it the real caller check,
// database and model; the tests give it fakes.
import { parseScorePhotoRequest, type PageReading, type ReadingPass } from "../_shared/score-photo.ts";
import type { PagePhoto } from "./model.ts";

export interface Deps {
  /** The signed-in person's id. Throws (HttpError) for anybody else. */
  caller(req: Request): Promise<string>;
  /** One of the bw_score_photo_* functions; throws when the database can't answer. */
  rpc(fn: string, args: Record<string, unknown>): Promise<unknown>;
  /** One reading of one page, or null when the server has no key. */
  read: ((pass: ReadingPass, photo: PagePhoto) => Promise<PageReading | null>) | null;
  /** Keeps the worker alive until the work is done, after the answer has gone out. */
  background(work: Promise<unknown>): void;
  json(body: unknown, status?: number): Response;
  /** Only what kind of thing went wrong: never a photo, a note or a title. */
  warn(message: string): void;
}

/** What the database says no to → the HTTP answer. The app reads `code`. */
const REFUSED: Record<string, number> = { off: 403, member: 403, allowance: 429, gone: 404, busy: 409, tries: 429 };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object";

export async function handleScorePhoto(req: Request, deps: Deps): Promise<Response> {
  const { json } = deps;
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const user = await deps.caller(req);
  const parsed = parseScorePhotoRequest(await req.json().catch(() => null));
  if ("error" in parsed) return json({ error: parsed.error, code: "bad" }, 400);
  // Letting go of the readings works whatever else is switched off.
  if (parsed.op === "close") {
    await deps.rpc("bw_score_photo_close", { p_user: user, p_job: parsed.jobId });
    return json({ closed: true });
  }
  if (!deps.read) return json({ configured: false });

  const ask = async (fn: string, args: Record<string, unknown>) => {
    const r = await deps.rpc(fn, args);
    if (isObj(r) && typeof r.error === "string") {
      return { refused: json({ error: "Refused", code: r.error, left: r.left, why: r.why }, REFUSED[r.error] ?? 403), data: null };
    }
    return { refused: null, data: isObj(r) ? r : {} };
  };

  switch (parsed.op) {
    case "start": {
      const { refused, data } = await ask("bw_score_photo_start", { p_user: user, p_band: parsed.bandId, p_pages: parsed.pages });
      return refused ?? json({ jobId: data!.job, left: data!.left });
    }
    case "status": {
      const { refused, data } = await ask("bw_score_photo_status", { p_user: user, p_job: parsed.jobId });
      return refused ?? json(data);
    }
    case "read": {
      const { refused, data } = await ask("bw_score_photo_claim", { p_user: user, p_job: parsed.jobId, p_page: parsed.page });
      if (refused) return refused;
      deps.background(readPage(deps, String(data!.try), parsed));
      return json({ reading: true, left: data!.left }, 202);
    }
  }
}

/** Both readings at the same time, neither knowing of the other; what came back is saved, also when it is nothing. */
export async function readPage(deps: Deps, tryId: string, photo: PagePhoto): Promise<void> {
  const one = async (pass: ReadingPass): Promise<PageReading | null> => {
    try {
      return await deps.read!(pass, { image: photo.image, width: photo.width, height: photo.height });
    } catch (e) {
      const status = isObj(e) && typeof e.status === "number" ? e.status : "";
      deps.warn(`[score-photo] reading ${pass} failed: ${e instanceof Error ? e.name : "error"} ${status}`.trim());
      return null;
    }
  };
  const [first, second] = await Promise.all([one("a"), one("b")]);
  try {
    await deps.rpc("bw_score_photo_save", { p_try: tryId, p_first: first, p_second: second });
  } catch (e) {
    // The page is given up after seven minutes and can be tried again.
    deps.warn(`[score-photo] could not save: ${e instanceof Error ? e.name : "error"}`);
  }
}
