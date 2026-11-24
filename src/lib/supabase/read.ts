/** Read ordered pages without silently truncating totals at the Data API row limit. */
export async function readRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const rows: T[] = [];
  const size = 500;
  for (let from = 0; ; from += size) {
    const { data, error } = await page(from, from + size - 1);
    if (error || !data) throw error ?? new Error("Missing database response");
    rows.push(...data);
    if (data.length < size) return rows;
  }
}
