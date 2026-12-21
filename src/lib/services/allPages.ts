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
  for (let from = 0; ; from += size) {
    const { data, error } = await page(from, from + size - 1);
    // A page that fails fails the whole read: part of the rows is never shown as all of them.
    if (error) return { data: [], error };
    const got = data ?? [];
    rows.push(...got);
    if (got.length < size) return { data: rows, error: null };
  }
}
