type PageResult = PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>;

/** How many rows Supabase returns per request — the project's API caps a
 *  single response at 1000 rows and does it silently (no error, just a
 *  short list), so anything that needs "all of them" must page. */
const PAGE_SIZE = 1000;

/**
 * Reads every row of a query, a page at a time.
 *
 * `page(from, to)` must build a FRESH query each call and end with
 * `.range(from, to)`; give it a stable `.order(...)` (ending in a unique
 * column such as `id`) so rows can't shift between pages.
 *
 *   const rows = await fetchAllRows<Booking>((from, to) =>
 *     supabase.from('hub_bookings').select('*').order('created_at').order('id').range(from, to),
 *   );
 */
export async function fetchAllRows<T>(page: (from: number, to: number) => PageResult): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as T[];
    all.push(...rows);
    if (rows.length < PAGE_SIZE) break;
  }
  return all;
}
