// What is asked of the model for one page, and what is taken from its answer.
// No imports of the SDK here, so the tests can read it in Node.
import {
  parseReading,
  READING_PROMPTS,
  READING_SCHEMA,
  SCORE_PHOTO_MODEL,
  type PageReading,
  type ReadingPass,
} from "../_shared/score-photo.ts";

export interface PagePhoto {
  image: string;
  width: number;
  height: number;
}

/** Tokens one reading may use, thinking included: the ceiling of what a page can cost. */
export const MAX_TOKENS = 32_000;

export function pageRequest(pass: ReadingPass, photo: PagePhoto, model = SCORE_PHOTO_MODEL) {
  return {
    model,
    max_tokens: MAX_TOKENS,
    // A request the model's safety check declines by mistake is read by another model instead.
    betas: ["server-side-fallback-2026-07-01" as const],
    fallbacks: "default" as const,
    output_config: {
      effort: "medium" as const,
      format: { type: "json_schema" as const, schema: READING_SCHEMA as unknown as Record<string, unknown> },
    },
    system: READING_PROMPTS[pass],
    messages: [
      {
        role: "user" as const,
        content: [
          { type: "image" as const, source: { type: "base64" as const, media_type: "image/jpeg" as const, data: photo.image } },
          { type: "text" as const, text: `The picture is ${photo.width} x ${photo.height} pixels. Copy this page.` },
        ],
      },
    ],
  };
}

interface Answer {
  stop_reason: string | null;
  content: readonly { type: string; text?: string }[];
}

/** Only a finished answer counts: cut off, refused or out of shape is no reading. */
export function readAnswer(answer: Answer): PageReading | null {
  if (answer.stop_reason !== "end_turn") return null;
  const text = answer.content.filter((b) => b.type === "text").map((b) => b.text ?? "").join("");
  try {
    return parseReading(JSON.parse(text));
  } catch {
    return null;
  }
}
