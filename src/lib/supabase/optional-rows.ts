// Until PR #310 (list_month_reports) and PR #274 (document_requests) are on main, a missing function or table reads as no rows.
// Remove this fallback once both are merged: these codes can also hide a real bug.
export function optionalRows<T>({ data, error }: { data: T[] | null; error: { code: string } | null }): T[] {
  if (error && !["PGRST202", "PGRST205", "42P01", "42883"].includes(error.code)) throw error;
  return error ? [] : data ?? [];
}
