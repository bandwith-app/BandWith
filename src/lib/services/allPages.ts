/**
 * Reads every row of a query, page by page (Dec 20 feedback, block 4, case 88).
 *
 * The server answers at most 1,000 rows a request (PostgREST max-rows),
 * whatever range is asked, and says nothing about the rest. A band with more
 * lineup rows (or events) than that lost its later ones: a member's gigs went
 * missing from the calendar, with no message. A page shorter than asked is
 * the last one; the query must be ordered on a unique column so pages don't
 * overlap.
 */
export const PAGE_ROWS = 1000;

type Page<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

export async function readAllPages<T>(
  page: (from: number, to: number) => Page<T>,
  size: number = PAGE_ROWS,
): Promise<{ data: T[]; error: unknown }> {
  const rows: T[] = [];
  const seen = new Set<unknown>();
  for (let from = 0; ; from += size) {
    const { data, error } = await page(from, from + size - 1);
    // A page that fails fails the whole read: part of the rows is never shown as all of them.
    if (error) return { data: [], error };
    const got = data ?? [];
    // Rows added or removed between two pages can shift one into the next page: keep each id once.
    for (const r of got) {
      const id = (r as { id?: unknown } | null)?.id;
      if (id === undefined || id === null) rows.push(r);
      else if (!seen.has(id)) {
        seen.add(id);
        rows.push(r);
      }
    }
    if (got.length < size) return { data: rows, error: null };
  }
}

/**
 * Reads a table-returning RPC for many ids, a chunk at a time, and joins the
 * answers. The server cuts such an answer at 1,000 rows with no error, so
 * an answer that fills the cap is read again in halves until each part is
 * whole (one id alone cannot be split).
 */
export async function readInChunks<T>(
  ids: string[],
  read: (chunk: string[]) => PromiseLike<{ data: T[] | null; error: unknown }>,
  chunkSize = 500,
): Promise<{ data: T[]; error: unknown }> {
  const out: T[] = [];
  const one = async (chunk: string[]): Promise<unknown> => {
    const { data, error } = await read(chunk);
    if (error) return error;
    const got = data ?? [];
    if (got.length >= PAGE_ROWS && chunk.length > 1) {
      const mid = Math.ceil(chunk.length / 2);
      return (await one(chunk.slice(0, mid))) ?? (await one(chunk.slice(mid)));
    }
    out.push(...got);
    return null;
  };
  for (let i = 0; i < ids.length; i += chunkSize) {
    const error = await one(ids.slice(i, i + chunkSize));
    if (error) return { data: [], error };
  }
  return { data: out, error: null };
}
